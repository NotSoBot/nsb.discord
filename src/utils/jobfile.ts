import { fetchJobFile, RequestContext } from '../api/raw';
import type { RestResponsesRaw } from '../api/types';
import { checkDownloadDeadline, getDownloadSignal } from './downloaddeadline';

// Keep a replayable reference until the file size determines how to send this attachment.
export class JobFile {
  constructor(readonly jobId: string, readonly index: number, readonly size: number) {
    if (!Number.isSafeInteger(size) || size <= 0) throw new Error('Invalid job file size');
  }

  private async open(context: RequestContext, runSignal?: AbortSignal) {
    checkDownloadDeadline();
    const signals = [AbortSignal.timeout(120_000)];
    const deadline = getDownloadSignal();
    if (deadline) signals.push(deadline);
    if (runSignal) signals.push(runSignal);
    const signal = AbortSignal.any(signals);
    signal.throwIfAborted();
    const source = await fetchJobFile(context, this.jobId, this.index, signal);
    const stream = source.body;
    if (!stream || source.status !== 200 || source.headers.get('content-length') !== String(this.size) ||
        source.headers.get('content-type')?.split(';')[0] !== 'application/octet-stream') {
      await stream?.cancel().catch(() => {});
      throw new Error('Unexpected job file response');
    }

    let remaining = this.size;
    const reader = stream.getReader();
    return {
      signal,
      get remaining() { return remaining; },
      async read(): Promise<Uint8Array | null> {
        const {done, value} = await reader.read();
        signal.throwIfAborted();
        if (done) {
          if (remaining) throw new Error('Truncated job file');
          return null;
        }
        remaining -= value.byteLength;
        if (remaining < 0) throw new Error('Oversized job file');
        return value;
      },
      cancel: (reason?: unknown) => reader.cancel(reason),
    };
  }

  // Detritus can replay the multipart body from this buffer on a retry without downloading the job again.
  async buffer(context: RequestContext, runSignal?: AbortSignal): Promise<Buffer> {
    const source = await this.open(context, runSignal);
    try {
      const buffer = Buffer.allocUnsafe(this.size);
      let offset = 0;
      for (let chunk; (chunk = await source.read()) !== null;) {
        buffer.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return buffer;
    } finally {
      await source.cancel().catch(() => {});
    }
  }

  async upload(context: RequestContext, uploadUrl: string, runSignal?: AbortSignal): Promise<void> {
    // Discord's signed PUT has its own credentials. Never send the API headers along or replay a consumed stream.
    const source = await this.open(context, runSignal);
    const {signal} = source;
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        const chunk = await source.read();
        if (chunk === null) controller.close();
        else controller.enqueue(chunk);
      },
      cancel: source.cancel,
    });
    try {
      const options = {
        method: 'PUT', body, signal, duplex: 'half', redirect: 'error' as const,
        headers: {'Content-Type': 'application/octet-stream', 'Content-Length': String(this.size)},
      };
      const result = await fetch(uploadUrl, options);
      await result.body?.cancel();
      if (!result.ok || source.remaining) throw new Error(`Discord attachment upload failed (${result.status})`);
      signal.throwIfAborted();
    } finally {
      await source.cancel().catch(() => {});
    }
  }
}

export function mediaFileValue(file: RestResponsesRaw.FileResponseItem['file']): Buffer | JobFile {
  if (file.binary) return new JobFile(file.binary.job_id, file.binary.index, file.metadata.size);
  return file.value ? Buffer.from(file.value, 'base64') : Buffer.alloc(0);
}
