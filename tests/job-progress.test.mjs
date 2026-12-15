import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import test from 'node:test';
import { setImmediate as flush } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const { Command } = require('detritus-client');
const { Client, HTTPError, RequestRefusedError } = require('detritus-client-rest');
const { RefusalReasons } = require('detritus-client-rest/lib/constants');
const api = require('../lib/api');
const users = require('../lib/stores/usersettings').default;
const i18n = require('../lib/utils/i18n');
const { UserSettingsResponseDisplayTypes } = require('../lib/constants');
const { bindJobProgressEdit, JobProgress } = require('../lib/utils/jobprogress');
const { jobReply } = require('../lib/utils/tools');

const queued = position => ({id: 'job', status: 'queued', queue: 'free', position, result: {}});
const running = {...queued(), status: 'started', stage: 'downloading', time_limit: 30};
const done = {...running, status: 'finished', result: {response: {items: []}}};

async function start(t, initial = queued(100)) {
  t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: 1000000});
  const translate = (key, values) => values?.position ? `rank ${values.position}` : key;
  t.mock.method(i18n, 'getTranslator', async () => ({translate}));
  t.mock.method(users, 'getOrFetchByDiscordId', async () => ({response_display: UserSettingsResponseDisplayTypes.NO_EMBED}));
  const raw = {globalBucket: {unlockIn: 0, isPacing: false}, edgeRatelimitedUntil: 0};
  const trigger = {id: 'trigger', author: {id: 'user'}, client: {rest: {raw}}};
  const context = new Command.Context(trigger, false, {replies: new Map()});
  context.metadata = {skipPrefixSlashTip: true};
  const reply = {canEdit: true, editedAtUnix: 0};
  const edits = [];
  context.editOrReply = async ({content}) => {
    edits.push(content);
    reply.editedAtUnix = Date.now();
    return reply;
  };
  let next;
  const fetch = t.mock.method(api, 'fetchJob', async () => next);
  const cancel = t.mock.method(api, 'deleteJob', async () => {});
  const send = t.mock.fn(async () => {});
  await jobReply(context, initial, {send}, 3000);
  const poll = async job => {
    next = job;
    t.mock.timers.tick(3000);
    await flush();
  };
  return {context, edits, raw, poll, fetch, cancel, send};
}

test('a constantly moving queue edits at most seven times in four minutes and delivers on the finishing poll', async t => {
  const {context, edits, poll, fetch, cancel, send} = await start(t);
  for (let i = 1; i <= 78; i++) await poll(queued(100 - i));
  assert.equal(fetch.mock.callCount(), 78);
  assert.deepEqual(edits.map(text => text.match(/rank (\d+)/)?.[1]), ['101', '91', '81', '71', '61', '51', '41', '31']);
  await poll(done);
  assert.equal(send.mock.callCount(), 1);
  assert.equal(cancel.mock.callCount(), 0);
  assert.equal(context.metadata.jobState, 'succeeded');
});

test('queue throttling does not delay a running job, a stage change or a result', async t => {
  const {edits, poll, send} = await start(t);
  await poll(queued(95));
  assert.equal(edits.length, 1);
  await poll(running);
  assert.match(edits[1], /media.job_stage.downloading/);
  await poll({...running, stage: 'processing'});
  assert.equal(edits.length, 3);
  assert.doesNotMatch(edits[2], /media.job_stage.downloading/);
  await poll(done);
  assert.equal(send.mock.callCount(), 1);
});

test('the timeout reports the most recent poll even when that position was never shown', async t => {
  const errors = require('../lib/commands/errors');
  const reply = t.mock.method(errors, 'replyError', async () => {});
  const premium = position => ({...queued(position), queue: 'premium'});
  const {context, edits, poll, cancel} = await start(t, premium(100));
  for (let i = 1; i <= 80; i++) await poll(premium(100 - i));
  assert.match(edits.at(-1), /rank 31/);
  assert.equal(context.metadata.jobState, 'timed_out');
  assert.equal(cancel.mock.callCount(), 1);
  assert.equal(reply.mock.callCount(), 1);
  assert.match(reply.mock.calls[0].arguments[1].description, /rank 22/);
});

test('optional edits yield to Discord backoff and use the latest position when it clears', async t => {
  const {raw, edits, poll, send} = await start(t);
  raw.globalBucket.unlockIn = 500;
  for (let i = 0; i < 10; i++) await poll(queued(50));
  raw.globalBucket.unlockIn = 0;
  raw.globalBucket.isPacing = true;
  await poll(queued(40));
  raw.globalBucket.isPacing = false;
  raw.edgeRatelimitedUntil = Date.now() + 5000;
  await poll(queued(30));
  assert.equal(edits.length, 1);
  await poll(queued(20));
  assert.match(edits[1], /rank 21/);
  raw.globalBucket.unlockIn = 500;
  await poll(done);
  assert.equal(send.mock.callCount(), 1);
});

test('a 429 on an optional edit does not cancel the job or trigger another progress reply', async t => {
  const {context, poll, cancel, send} = await start(t);
  context.editOrReply = t.mock.fn(async () => {
    throw new HTTPError({statusCode: 429, headers: new Headers()});
  });
  await poll(running);
  await poll({...running, stage: 'processing'});
  await poll(done);
  assert.equal(context.editOrReply.mock.callCount(), 1);
  assert.equal(cancel.mock.callCount(), 0);
  assert.equal(send.mock.callCount(), 1);
});

test('the real REST client backs off after one progress PATCH but still retries the final edit', {timeout: 5000}, async t => {
  const requests = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const {content} = JSON.parse(body);
    const first = !requests.includes(content);
    requests.push(content);
    res.writeHead(first ? 429 : 200, {'Content-Type': 'application/json', Via: 'test'});
    res.end(first ? JSON.stringify({message: 'rate limited', global: true, retry_after: 0.05}) : '{}');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  const raw = new Client('test', {baseUrl: `http://127.0.0.1:${server.address().port}`});
  raw.on('request', ({restRequest}) => bindJobProgressEdit(restRequest));
  const progress = new JobProgress(null);
  const edit = content => raw.editMessage('123', '456', {content});
  await progress.update({rest: {raw}}, 'queued', 'progress', () => edit('progress'));
  assert.deepEqual(requests, ['progress']);
  assert.ok(raw.globalBucket.lockedUntil > 0);
  await edit('finished');
  assert.deepEqual(requests, ['progress', 'finished', 'finished']);
});

test('an edge refusal stops progress only, while token and permission failures still propagate', async () => {
  const client = {rest: {raw: {globalBucket: {}}}};
  const progress = new JobProgress(null);
  await progress.update(client, 'queued', 'first', async () => {
    throw new RequestRefusedError(RefusalReasons.EDGE_RATELIMITED, 'blocked', 1000);
  });
  await progress.update(client, 'started', 'second', () => assert.fail('progress already stopped'));
  for (const error of [
    new RequestRefusedError(RefusalReasons.TOKEN_UNAUTHORIZED, 'unauthorized'),
    new HTTPError({statusCode: 403, headers: new Headers()}),
  ]) {
    await assert.rejects(new JobProgress(null).update(client, 'started', 'first', async () => { throw error; }), error);
  }
});
