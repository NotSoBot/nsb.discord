import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import test from 'node:test';
import {WebSocketServer} from 'ws';
import {ClusterClient, ClusterManager} from 'detritus-client';
import {BaseCollection} from 'detritus-utils';

const require = createRequire(import.meta.url);
const {ClusterCalls, registerClusterCalls} = require('../lib/clustercalls');

test('two managed workers answer shard and memory commands with eval disabled', {timeout: 20000}, async t => {
  const server = new WebSocketServer({host: '127.0.0.1', port: 0});
  await once(server, 'listening');
  const url = 'ws://127.0.0.1:' + server.address().port;
  server.on('connection', socket => {
    socket.send(JSON.stringify({op: 10, d: {heartbeat_interval: 10000}}));
    socket.on('message', raw => {
      const {op, d} = JSON.parse(raw);
      if (op === 1) socket.send(JSON.stringify({op: 11, d: null}));
      if (op !== 2) return;
      socket.send(JSON.stringify({op: 0, t: 'READY', s: 1, d: {
        v: 10, guilds: [], shard: d.shard, session_id: 'session-' + d.shard[0], resume_gateway_url: url,
        user: {id: '123456', username: 'bot', discriminator: '0', avatar: null, bot: true},
        application: {id: '123456', flags: 0},
      }}));
    });
  });
  // ClusterManager sets these in the parent as well as the forked workers.
  for (const key of ['CLUSTER_MANAGER', 'CLUSTER_TOKEN']) {
    const previous = process.env[key];
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  const manager = new ClusterManager(require.resolve('./fixtures/cluster-worker.cjs'), 'offline', {
    isAbsolute: true, maxConcurrency: 2, respawn: false, shardCount: 2, shardsPerCluster: 1,
  });
  t.after(async () => {
    await manager.close();
    for (const socket of server.clients) socket.terminate();
    await new Promise(resolve => server.close(resolve));
  });
  await manager.run({url, delay: 10});
  assert.equal(manager.allowEval, false);
  const result = await manager.callShard(0, 'test.reports', {timeout: 10000});
  assert.equal(result.evalEnabled, false);
  for (const report of [result.memory, result.shards]) {
    assert.match(report, /^\s*0\s*\|\s*\d+/m);
    assert.match(report, /^\s*1\s*\|\s*\d+/m);
    assert.doesNotMatch(report, /\?/);
  }
  const skipped = await manager.broadcastCall(ClusterCalls.REFRESH, {args: [false]});
  assert.deepEqual(skipped.map(entry => entry.result), [0, 1].map(clusterId => ({
    clusterId, phase: 'starting', skipped: true, stage: 'commands',
  })));
});

test('named lookups serialize shared guilds, counts and emoji results, and validate inputs', async t => {
  const cluster = new ClusterClient('offline', {shardCount: 1});
  t.after(() => {cluster.shards.clear(); cluster.kill();});
  registerClusterCalls(cluster);
  const userId = '123456789012345678';
  const guildId = '223456789012345678';
  const emoji = {name: 'Wave', id: '323456789012345678', guildId};
  const guilds = new BaseCollection();
  guilds.set(guildId, {
    id: guildId, name: 'Test guild', ownerId: userId, owner: {id: userId},
    members: new Map([[userId, {joinedAtUnix: 20}], ['other', {joinedAtUnix: 10}]]),
    memberCount: 2, presences: [], soundboardSounds: ['sound'], voiceStates: [],
  });
  cluster.shards.set(0, {guilds, emojis: {
    values: () => [emoji].values(), get: (_, id) => id === emoji.id ? emoji : undefined,
  }});
  const call = (name, ...args) => cluster.callShard(0, name, {args});
  assert.deepEqual(await call(ClusterCalls.GUILD_COUNTS, guildId), {
    memberCount: 2, presenceCount: 0, soundboardSoundCount: 1, voiceStateCount: 0,
  });
  assert.equal(await call(ClusterCalls.GUILD_COUNTS, userId), null);
  assert.deepEqual(await call(ClusterCalls.EMOJIS, 'wav', false), [emoji]);
  assert.deepEqual(await call(ClusterCalls.EMOJIS, emoji.id, true), [emoji]);
  const [shared] = await call(ClusterCalls.SHARED_GUILDS, userId);
  assert.equal(shared.guild.id, guildId);
  assert.equal(shared.joinPosition, 2);
  await assert.rejects(call(ClusterCalls.SHARED_GUILDS, {}), /user ID/);
  await assert.rejects(call(ClusterCalls.REFRESH, 'true'), /boolean/);
});

test('refresh uses a per-call timeout and the reported cluster IDs for errors and skipped workers', async t => {
  const tools = require('../lib/utils/tools');
  const build = require('../lib/libbuild');
  const refresh = require('../lib/utils/formatter/commands/owner.refresh');
  t.mock.method(tools, 'displayReply', (_, payload) => payload);
  t.mock.method(build, 'buildLib', async () => ({status: 'no-source'}));
  const manager = {
    async broadcastCall(name, options) {
      assert.equal(name, ClusterCalls.REFRESH);
      assert.deepEqual(options, {args: [true], timeout: 300000});
      return [
        {clusterId: 2, ok: true, result: [4, 5]},
        {clusterId: 9, ok: false, error: new Error('Cannot call without a child!')},
        {clusterId: 11, ok: true, result: {clusterId: 11, skipped: true, phase: 'starting', stage: 'shards'}},
      ];
    },
  };
  const {description} = await refresh.createMessage({manager}, {voice: true});
  assert.match(description, /refreshed commands on 2 shards/);
  assert.match(description, /restarting.*cluster 9/);
  assert.match(description, /cluster 11 \(starting at shards\)/);
});

test('guild metadata checks access before calling only the owning shard', async t => {
  const {guildMetadata} = require('../lib/utils/parameters/prefixed');
  const {guildIdToShardId} = require('detritus-client/lib/utils');
  const guildId = '123456789012345678';
  const guild = {id: guildId, emojis: [], fetchChannels: async () => []};
  const counts = {memberCount: 71, presenceCount: 9, soundboardSoundCount: 2, voiceStateCount: 3};
  const manager = {callShard: t.mock.fn(async () => counts)};
  const context = {
    client: {shardCount: 1280}, guilds: new Map(), manager, user: {},
    rest: {fetchGuild: async () => guild, fetchGuildMember: async () => { throw new Error('denied'); }},
  };
  for (const name of ['guildmetadata', 'guildchannels']) {
    const store = require('../lib/stores/' + name).default;
    t.after(() => store.clear());
  }
  await guildMetadata(guildId, context);
  assert.equal(manager.callShard.mock.callCount(), 0);
  context.user.isClientOwner = true;
  const payload = await guildMetadata(guildId, context);
  assert.equal(manager.callShard.mock.callCount(), 1);
  assert.deepEqual(manager.callShard.mock.calls[0].arguments, [
    guildIdToShardId(guildId, 1280), ClusterCalls.GUILD_COUNTS, {args: [guildId]},
  ]);
  for (const [name, value] of Object.entries(counts)) assert.equal(payload[name], value);
});

test('reports preserve worker IDs and total only workers that replied', async t => {
  const tools = require('../lib/utils/tools');
  t.mock.method(tools, 'displayReply', (_, payload) => payload.description);
  const shards = require('../lib/utils/formatter/commands/utils.shards');
  const memory = require('../lib/utils/formatter/commands/utils.memory.usage');
  const mb = 1024 * 1024;
  const manager = {
    clusterId: 3,
    async broadcastCall(name) {
      const result = name === ClusterCalls.MEMORY
        ? {arrayBuffers: mb, rss: mb * 7, heapTotal: mb * 5, heapUsed: mb * 4, external: mb * 2}
        : {objects: {guilds: 4, members: 29}, ramUsage: mb * 7};
      return [{clusterId: 3, ok: true, result}, {clusterId: 7, ok: false, error: new Error('offline')}];
    },
  };
  for (const command of [shards, memory]) {
    const report = await command.createMessage({manager, client: {shardId: 6}});
    const lines = report.split('\n').map(line => line.replace(/\s/g, ''));
    const row = command === shards ? '|4|29|7' : '|7|5|4|2|1';
    assert.ok(lines.includes('3' + row), report);
    assert.ok(lines.some(line => line.startsWith('7|?')), report);
    assert.ok(lines.includes('T' + row), report);
  }
});

test('emoji and shared guild searches reconstruct only successful workers’ results', async t => {
  const {I18n, Parameters} = require('../lib/utils');
  const {ShardClient, Structures} = require('detritus-client');
  const {emojisSearch} = require('../lib/utils/formatter/commands/search.discord.emojis');
  const {getSharedGuilds} = require('../lib/utils/formatter/commands/owner.seenon');
  const client = new ShardClient('offline');
  const user = {id: '123456789012345678', username: 'Reader', bot: false};
  const guildId = '323456789012345678';
  const emoji = {id: '223456789012345678', name: 'Wave', guild_id: guildId};
  t.mock.method(I18n, 'getTranslator', async () => I18n.getTranslatorForLanguage('en'));
  t.mock.method(Parameters, 'memberOrUser', () => async () => user);
  const manager = {
    async broadcastCall(name, {args}) {
      let result;
      if (name === ClusterCalls.EMOJIS) {
        assert.deepEqual(args, ['wave', false]);
        result = [emoji];
      } else {
        assert.equal(name, ClusterCalls.SHARED_GUILDS);
        assert.deepEqual(args, [user.id]);
        result = [{guild: {id: guildId, name: 'Example', owner_id: user.id}, joinPosition: 2,
          member: {user, guild_id: guildId, roles: []}, owner: user}];
      }
      return [{clusterId: 0, ok: false, error: new Error('restarting')}, {clusterId: 1, ok: true, result}];
    },
  };
  const emojis = await emojisSearch('WaVe', {client, manager});
  assert.equal(emojis.length, 1);
  assert.ok(emojis[0] instanceof Structures.Emoji);
  assert.equal(emojis[0].guildId, guildId);
  const {results} = await getSharedGuilds(user.id, {client, manager});
  assert.equal(results.length, 1);
  assert.ok(results[0].guild instanceof Structures.Guild);
  assert.equal(results[0].guild.id, guildId);
  assert.equal(results[0].member.id, user.id);
  assert.equal(results[0].owner.id, user.id);
  assert.equal(results[0].joinPosition, 2);
});
