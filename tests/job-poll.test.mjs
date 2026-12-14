import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { setImmediate as flush } from 'node:timers/promises';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { Command } = require('detritus-client');
const api = require('../lib/api');
const { JobPoll } = require('../lib/utils/jobpoll');
const { cancelCommandRun, jobWaitForResult, trackCommandRun } = require('../lib/utils/tools');
const processing = {id: 'sample', status: 'started', stage: 'processing', result: {}};
const done = {...processing, status: 'finished', result: {response: {items: []}}};

test('the real API request sends seconds on the job GET and preserves the abort signal', async () => {
  const controller = new AbortController();
  const client = {rest: {raw: new EventEmitter(), request: async options => options}};
  const request = await api.fetchJob({client}, 'sample', controller.signal, 2.75);
  assert.equal(request.route.method, 'GET');
  assert.equal(request.route.params.jobId, 'sample');
  assert.deepEqual(request.query, {wait: 2.75});
  assert.equal(request.signal, controller.signal);
  assert.equal((await api.fetchJob({client}, 'sample')).query, undefined);
});

test('long polls resume when answered, bound the wait by phase and reset it as work advances', async t => {
  t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: 1000});
  const queued = {...processing, status: 'queued', stage: undefined};
  const download = {...processing, stage: 'downloading'};
  const results = [queued, queued, queued, download, download, processing, processing, processing, processing, done];
  const waits = [1, 2, 3, 3, 1, 2, 1, 2, 4, 8];
  let pending;
  const fetch = t.mock.method(api, 'fetchJob', (_ctx, id, signal, seconds) => {
    assert.equal(id, 'sample');
    assert.equal(signal.aborted, false);
    pending = Promise.withResolvers();
    return pending.promise;
  });
  const waiting = jobWaitForResult({}, queued);
  t.mock.timers.tick(500);
  for (const [index, result] of results.entries()) {
    assert.equal(fetch.mock.callCount(), index + 1);
    assert.equal(fetch.mock.calls[index].arguments[3], waits[index]);
    t.mock.timers.tick(result === done ? 10 : waits[index] * 1000);
    assert.equal(fetch.mock.callCount(), index + 1, 'requests cannot overlap');
    pending.resolve(result);
    await flush();
    t.mock.timers.tick(1);
  }
  assert.equal(await waiting, done);
  assert.equal(fetch.mock.callCount(), results.length);
});

test('a server ignoring wait cannot cause a busy loop and a final wait cannot exceed the budget', async t => {
  t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: 1000});
  const times = [];
  t.mock.method(api, 'fetchJob', async () => {
    times.push(Date.now());
    return times.length === 4 ? done : processing;
  });
  const waiting = jobWaitForResult({}, processing);
  for (const delay of [500, 1000, 2000, 2000]) {
    t.mock.timers.tick(delay);
    await flush();
  }
  assert.equal(await waiting, done);
  assert.deepEqual(times, [1500, 2500, 4500, 6500]);
  const poll = new JobPoll();
  assert.equal(poll.delay(Date.now() + 50), 50);
  assert.equal(poll.start(Date.now() + 600), 0.35);
  assert.equal(poll.start(Date.now() + 100), 0);
});

test('editing the trigger aborts an in-flight poll, cancels once and discards its late success', async t => {
  t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: 1000});
  const context = Object.create(Command.Context.prototype, {
    metadata: {value: {}, writable: true},
    messageId: {value: 'trigger'},
  });
  const pending = Promise.withResolvers();
  const fetch = t.mock.method(api, 'fetchJob', () => pending.promise);
  const cancel = t.mock.method(api, 'deleteJob', async () => {});
  trackCommandRun(context);
  const waiting = jobWaitForResult(context, processing);
  t.mock.timers.tick(500);
  cancelCommandRun('trigger');
  assert.equal(fetch.mock.calls[0].arguments[2].aborted, true);
  await assert.rejects(waiting, {name: 'CommandRunCancelledError'});
  pending.resolve(done);
  await flush();
  assert.equal(cancel.mock.callCount(), 1);
});
