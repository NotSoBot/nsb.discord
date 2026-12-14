import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { Client } = require('detritus-client-rest');
const api = require('../lib/api');
const { JobFile, mediaFileValue } = require('../lib/utils/jobfile');
const { prepareFiles } = require('../lib/utils/tools');
const { withDownloadDeadline } = require('../lib/utils/downloaddeadline');
const size = 25 * 1024 * 1024 + 1;
const descriptor = {binary: {job_id: 'job-42', index: 0}, metadata: {size}, value: null};

async function fixture(t, handler) {
  const server = createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  const raw = new Client();
  const requests = [];
  const rest = {
    raw,
    request(options) {
      requests.push(options);
      assert.equal(options.url, 'https://notsostudio.com/api');
      // Run the actual Detritus transport against the local server.
      return raw.request({...options, url: base + '/api'});
    },
    async createChannelAttachments(id, {files}) {
      assert.equal(id, 'dest');
      assert.deepEqual(files, [{id: 0, filename: 'SPOILER_test.bin', fileSize: size}]);
      const slot = {id: '0', uploadUrl: base + '/slot', uploadFilename: 'signed/test.bin'};
      return {attachments: new Map([['0', slot]])};
    },
  };
  return {
    context: {client: {rest}, rest, channelId: 'dest', inDm: true, interaction: {isBotPresent: true}, maxAttachmentSize: size * 5},
    options: {file: {value: mediaFileValue(descriptor), filename: 'test.bin', hasSpoiler: true, description: 'alt'}},
    requests, base,
  };
}

function headers(res, length = size) {
  res.writeHead(200, {'Content-Length': length, 'Content-Type': 'application/octet-stream'});
}

test('binary delivery is opt-in for polls and downloads, and old responses still decode', async () => {
  const client = {rest: {raw: new Client(), request: async options => options}};
  const supplied = await api.fetchJob({client}, 'job-42', undefined, 4, true);
  assert.equal(supplied.headers.get('x-job-delivery'), 'binary');
  assert.deepEqual(supplied.query, {wait: 4});
  assert.equal((await api.fetchJob({client}, 'job-42')).headers.has('x-job-delivery'), false);
  const initial = await api.utilitiesFetchMedia({client}, {url: 'example', binary: true});
  assert.equal(initial.headers.get('x-job-delivery'), 'binary');
  assert.equal((await api.utilitiesFetchMedia({client}, {url: 'example'})).headers.has('x-job-delivery'), false);
  assert.deepEqual(mediaFileValue({value: 'YWJj'}), Buffer.from('abc'));
  assert.throws(() => new JobFile('x', 0, NaN), /size/);
  await assert.rejects(api.raw.fetchJobFile({client}, '../unexpected', 0, new AbortController().signal), /reference/);
});

test('a 25 MiB binary job stays multipart and reuses its bytes even after another preparation', {timeout: 5000}, async t => {
  const length = size - 1;
  const {context, options, requests} = await fixture(t, (req, res) => {
    assert.equal(req.method, 'GET');
    headers(res, length);
    res.write(Buffer.alloc(37, 65));
    res.end(Buffer.alloc(length - 37, 66));
  });
  context.rest.createChannelAttachments = () => assert.fail('unexpected slot request');
  options.file.value = new JobFile('job-42', 0, length);
  await prepareFiles(context, options);
  const data = options.files[0].value;
  assert.equal(data.length, length);
  assert.equal(data[36], 65);
  assert.equal(data[37], 66);
  assert.equal(data.at(-1), 66);
  await prepareFiles(context, options);
  assert.equal(options.files[0].value, data);
  assert.equal(requests.length, 1);
});

test('incorrect inline byte counts fail before slot allocation and leave all original files retryable', async t => {
  const options = {files: [
    {filename: 'big', value: new JobFile('job-42', 0, size)},
    {filename: 'small', value: new JobFile('job-42', 1, 5)},
  ]};
  const slots = t.mock.fn();
  const context = {maxAttachmentSize: size, rest: {createChannelAttachments: slots}};
  for (const length of [4, 6]) {
    const fetchFile = t.mock.method(api.raw, 'fetchJobFile', async () => new Response(Buffer.alloc(length), {
      headers: {'content-length': '5', 'content-type': 'application/octet-stream'},
    }));
    await assert.rejects(prepareFiles(context, options), length === 4 ? /Truncated/ : /Oversized/);
    assert.equal(slots.mock.callCount(), 0);
    assert.ok(options.files.every(file => file.value instanceof JobFile));
    fetchFile.mock.restore();
  }
});

test('25 MiB plus one byte streams into the signed PUT before the API finishes, with no auth forwarded', {timeout: 5000}, async t => {
  let source;
  let received = 0;
  const {context, options, requests} = await fixture(t, (req, res) => {
    if (req.method === 'GET') {
      assert.equal(req.url, '/api/jobs/job-42/files/0');
      assert.equal(req.headers['x-channel-id'], 'dest');
      source = res;
      headers(res);
      res.write(Buffer.alloc(65536, 65));
      return;
    }
    assert.equal(req.method, 'PUT');
    assert.equal(req.url, '/slot');
    assert.equal(req.headers.authorization, undefined);
    assert.equal(req.headers['x-channel-id'], undefined);
    assert.equal(req.headers['content-length'], String(size));
    req.once('data', () => source.end(Buffer.alloc(size - 65536, 66)));
    req.on('data', chunk => {
      const prefix = Math.max(0, Math.min(chunk.length, 65536 - received));
      assert.ok(chunk.subarray(0, prefix).every(byte => byte === 65));
      assert.ok(chunk.subarray(prefix).every(byte => byte === 66));
      received += chunk.length;
    });
    req.on('end', () => res.writeHead(200).end());
  });
  await prepareFiles(context, options);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].dataOnly, false);
  assert.equal(requests[0].redirect, 'error');
  assert.equal(received, size);
  assert.equal(options.attachments[0].uploadedFilename, 'signed/test.bin');
  assert.equal(options.attachments[0].description, 'alt');
  assert.equal(options.attachments[0].filename, 'SPOILER_test.bin');
  assert.equal(options.file, undefined);
});

test('size mismatch and failed PUT preserve the descriptor and retry opens a fresh source', {timeout: 5000}, async t => {
  let gets = 0, puts = 0;
  const {context, options} = await fixture(t, (req, res) => {
    if (req.method === 'GET') {
      const amount = ++gets === 1 ? size - 1 : size;
      headers(res, amount);
      res.end(Buffer.alloc(amount));
    } else {
      req.resume();
      req.on('end', () => res.writeHead(++puts === 1 ? 503 : 200).end());
    }
  });
  await assert.rejects(prepareFiles({...context, maxAttachmentSize: size - 1}, options));
  assert.equal(gets, 0);
  await assert.rejects(prepareFiles(context, options), /Unexpected job file/);
  assert.equal(puts, 0);
  await assert.rejects(prepareFiles(context, options), /upload failed/);
  assert.ok(options.file.value instanceof JobFile);
  assert.equal(options.attachments, undefined);
  await prepareFiles(context, options);
  assert.equal(gets, 3);
  assert.equal(puts, 2);
});

test('download deadline aborts the API stream and the unfinished Discord PUT', {timeout: 5000}, async t => {
  const sourceClosed = Promise.withResolvers();
  const slotClosed = Promise.withResolvers();
  const {context, options} = await fixture(t, (req, res) => {
    if (req.method === 'GET') {
      res.once('close', sourceClosed.resolve);
      headers(res);
      res.write(Buffer.alloc(65536));
    } else {
      res.once('close', slotClosed.resolve);
      req.resume();
    }
  });
  await assert.rejects(withDownloadDeadline(Date.now() + 800, () => prepareFiles(context, options)), /timed out/);
  await Promise.all([sourceClosed.promise, slotClosed.promise]);
  assert.equal(options.attachments, undefined);
});
