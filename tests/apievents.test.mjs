import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import test from 'node:test';
import { WebSocketServer } from 'ws';

process.env.NOTSOBOT_LOG_LEVEL = 'error';
delete process.env.NOTSOBOT_API_TOKEN;
const require = createRequire(import.meta.url);
const { ApiEventsSpewer } = require('../lib/apievents');

const shards = {clusterCount: 1, clusterId: 0, shardCount: 1280, shardStart: 16, shardEnd: 23};

test('160 clusters stay under the shared gateway limits through repeated outages', (t) => {
  let seed = 37;
  t.mock.method(Math, 'random', () => (seed = seed * 16807 % 2147483647) / 2147483647);
  let now;
  t.mock.method(Date, 'now', () => now);
  const opens = [];
  for (let clusterId = 0; clusterId < 160; clusterId++) {
    now = 123456;
    const client = new ApiEventsSpewer('unused');
    client.shards = {...shards, clusterCount: 160, clusterId, shardStart: clusterId * 8, shardEnd: clusterId * 8 + 7};
    let wait;
    client.reconnectTimeout.start = (ms) => { wait = ms; };
    for (let attempt = 0; attempt < 20; attempt++) {
      client.socket = {};
      if (attempt % 3 === 2) {
        client.phase = 'connecting';
      } else {
        client.onDispatch(attempt ? 'RESUMED' : 'READY', '1-0', {});
      }
      client.onClose(client.socket, 1006, '', null);
      const min = [2000, 10000, 30000][attempt] ?? 60000;
      assert.ok(min <= wait && wait < min + 64080);
      now += wait;
      opens.push(now);
      now += Math.floor(Math.random() * 6000);
    }
    client.end();
  }
  opens.sort((a, b) => a - b);
  let until = 0, count = 0, peak = 0;
  for (const [i, time] of opens.entries()) {
    if (time >= until) {
      until = time + 10000;
      count = 0;
    }
    peak = Math.max(peak, ++count);
    assert.ok(count <= 30);
    if (i >= 26) assert.ok(time - opens[i - 26] >= 10000);
    // Model a three-second token check, including calls lasting across window boundaries.
    if (i >= 8) assert.ok(time - opens[i - 8] >= 3000);
  }
  t.diagnostic('peak per fixed 10s window: ' + peak + ', first minute: ' + opens.filter(ms => ms < 183456).length);
});

test('stable sessions reset backoff', () => {
  const client = new ApiEventsSpewer('unused');
  client.shards = shards;
  client.reconnectAttempts = 10;
  client.socket = {};
  client.onSessionReady();
  client.readySince -= 60000;
  client.reconnectTimeout.start = (ms) => assert.ok(2000 <= ms && ms < 2480);
  client.onClose(client.socket, 1006, '', null);
  assert.equal(client.reconnectAttempts, 1);
  client.end();
});

test('a pre-open failure schedules only one retry and end cancels it', (t) => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const client = new ApiEventsSpewer('invalid');
  client.shards = shards;
  client.phase = 'connecting';
  const socket = client.socket = {};
  client.onClose(socket, 1006, '', null);
  const timer = client.reconnectTimeout.reference;
  assert.ok(timer);
  client.onClose(socket, 1006, '', null);
  client.connect();
  assert.equal(client.reconnectAttempts, 1);
  assert.equal(client.reconnectTimeout.reference, timer);
  client.end();
  t.mock.timers.tick(90000);
  assert.equal(client.phase, 'ended');
  assert.equal(client.reconnectTimeout.hasStarted, false);
});

test('one active socket resumes its shard range and cursor after a real disconnect', {timeout: 10000}, async (t) => {
  t.mock.method(Math, 'random', () => 0);
  const server = new WebSocketServer({host: '127.0.0.1', port: 0});
  await once(server, 'listening');
  const client = new ApiEventsSpewer(`ws://127.0.0.1:${server.address().port}`);
  t.after(() => {
    client.end();
    for (const peer of server.clients) peer.terminate();
    server.close();
  });
  const first = once(server, 'connection');
  client.start(shards);
  const socket = client.socket;
  client.connect();
  assert.equal(client.socket, socket);
  const [peer] = await first;
  async function hello(ws) {
    ws.send(JSON.stringify({op: 10, d: {heartbeat_interval: 15000}}));
    const [payload] = await once(ws, 'message');
    return JSON.parse(payload.toString());
  }
  const range = {shard_count: 1280, shards: [16, 23]};
  assert.deepEqual(await hello(peer), {op: 2, d: range});
  const second = once(server, 'connection');
  peer.send(JSON.stringify({op: 0, t: 'READY', s: '42-0'}));
  peer.close();
  await once(socket, 'close');
  client.connect();
  assert.equal(client.phase, 'backoff');
  const [replacement] = await second;
  assert.deepEqual(await hello(replacement), {op: 6, d: {...range, seq: '42-0'}});
  const replay = once(client, 'TEST_REPLAY');
  replacement.send(JSON.stringify({op: 0, t: 'RESUMED', s: '42-0'}));
  replacement.send(JSON.stringify({op: 0, t: 'TEST_REPLAY', s: '43-0', d: 123}));
  assert.deepEqual(await replay, [123]);
  assert.equal(client.lastId, '43-0');
  assert.equal(client.phase, 'ready');
  assert.equal(server.clients.size, 1);
});
