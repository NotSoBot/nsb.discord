import type { RestResponsesRaw } from '../api/types';

// GET /jobs/:id returns as soon as the worker finishes, even with time left on its wait.
// Queued jobs and downloads still need regular status updates. A phase change resets the wait.
export class JobPoll {
  private waitMs = 1000;
  private nextAt: number;

  constructor(private readonly interval?: number) {
    this.nextAt = Date.now() + (interval ?? 500);
  }

  delay(deadline: number): number {
    return Math.max(0, Math.min(this.nextAt, deadline) - Date.now());
  }

  start(deadline: number): number {
    const now = Date.now();
    // Sensible spacing even on an older API that ignores wait or returns immediately.
    this.nextAt = now + (this.interval ?? Math.min(this.waitMs, 2000));
    // Leave time for the last response to travel back before the hard client deadline.
    return this.interval === undefined ? Math.max(0, Math.min(this.waitMs, deadline - now - 250)) / 1000 : 0;
  }

  update(previous: RestResponsesRaw.JobResponse, current: RestResponsesRaw.JobResponse): void {
    if (this.interval !== undefined) {
      this.nextAt = Date.now() + this.interval;
    } else if (previous.status !== current.status || previous.stage !== current.stage) {
      this.waitMs = 1000;
      this.nextAt = Math.min(this.nextAt, Date.now() + 500);
    } else {
      const cap = current.status === 'queued' || current.stage === 'downloading' ? 3000 : 8000;
      this.waitMs = Math.min(this.waitMs * 2, cap);
    }
  }
}
