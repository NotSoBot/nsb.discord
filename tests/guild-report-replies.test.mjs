import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { Collections } = require('detritus-client');
const { DiscordAbortCodes, MessageFlags } = require('detritus-client/lib/constants');
const { Timers } = require('detritus-utils');
const listener = require('../lib/listeners/components').default;
const { ApiEventsSpewerEvents } = require('../lib/apievents');
const api = require('../lib/api');
const { ApiErrorCodes, GuildLoggerTypes, GuildReportTypes, RedisChannels, ReportStatuses } = require('../lib/constants');
const communities = require('../lib/stores/communitysettings').default;
const users = require('../lib/stores/usersettings').default;
const { deliverUndeliveredGuildReportMessages, onGuildReportComponent, onGuildReportMessageCreate, onGuildReportRespondComponent } = require('../lib/utils/formatter/commands/guild.report');

const created = '2026-01-01T00:00:00Z';
const guild = '1342177280000000000'; // shard 0 of 2
const moderator = '1300000000000000001';
const reporter = '1300000000000000002';

function reply(id, author = 'moderator', changes = {}) {
  return {
    log_messages: [{channel_id: '11', message_id: '22', webhook_id: '33'}],
    report: {
      created, id: '44' + id, guild_id: guild, user_id: reporter, target_id: '55',
      reason: 'my report', type: GuildReportTypes.USER, status: ReportStatuses.OPEN,
      last_reply: {author, created}, replies: 1, version: 1, ...changes,
    },
    message: {id, created, author, author_id: author === 'moderator' ? moderator : reporter, content: 'reply ' + id},
  };
}

// Keep real subscriptions, guild routing, display renderers and webhook execution. Replace only external I/O.
function setup(t, messages = []) {
  t.mock.timers.enable({apis: ['setTimeout', 'setInterval']});
  const claims = new Set();
  const claim = t.mock.method(api, 'postGuildReportMessageDelivered', async (_, guildId, reportId, id) => {
    if (claims.has(id)) return {claimed: false};
    claims.add(id);
    return {claimed: true};
  });
  const scan = t.mock.method(api, 'fetchGuildReportMessagesUndelivered', async () => ({messages}));
  t.mock.method(Timers, 'sleep', async () => {});
  t.mock.method(users, 'getOrFetchByDiscordId', async () => null);
  t.mock.method(communities, 'getOrFetch', async () => ({
    settings: {}, loggers: [{type: GuildLoggerTypes.REPORTS, webhookId: '33', webhookToken: 'token', guildId: guild}],
  }));
  const rest = {
    createDm: t.mock.fn(async () => ({id: '66'})),
    createMessage: t.mock.fn(async () => {}),
    fetchUser: async () => null,
    executeWebhook: t.mock.fn(async () => {}),
    createChannelMessageThread: t.mock.fn(async () => {}),
    fetchWebhookTokenMessage: async () => ({flags: MessageFlags.IS_COMPONENTS_V2, attachments: []}),
    editWebhookTokenMessage: t.mock.fn(async () => {}),
  };
  const shard = {guilds: new Map(), users: new Map(), rest};
  const events = new Map();
  const cluster = {shards: new Collections.BaseCollection(), shardCount: 2, subscribe() {}};
  cluster.shards.set(0, shard);
  listener.create(cluster, {subscribe: (name, fn) => events.set(name, fn)});
  t.after(() => {
    listener.stop(cluster);
    listener.reportRepliesCaughtUp = false;
  });
  const posts = () => rest.executeWebhook.mock.calls.map(call => call.arguments[2]);
  const edits = () => rest.editWebhookTokenMessage.mock.calls.map(call => call.arguments[3]);
  return {claim, cluster, edits, events, posts, rest, scan};
}

test('live moderator reply racing restart catch-up sends one anonymous DM and one thread post', async t => {
  const payload = reply('101');
  const {cluster, edits, events, posts, rest} = setup(t, [payload]);
  events.get(RedisChannels.GUILD_REPORT_MESSAGE_CREATE)(payload);
  await deliverUndeliveredGuildReportMessages(cluster);
  await setImmediate();
  assert.equal(rest.createMessage.mock.callCount(), 1);
  assert.deepEqual(rest.createDm.mock.calls[0].arguments, [{recipientId: reporter}]);
  const [channel, dm] = rest.createMessage.mock.calls[0].arguments;
  assert.equal(channel, '66');
  assert.match(JSON.stringify(dm), /reply 101/);
  assert.ok(!JSON.stringify(dm).includes(moderator));
  assert.ok(JSON.stringify(dm).includes('guild-report-respond.' + guild + '.44101'));
  assert.deepEqual(dm.allowedMentions.parse, []);
  assert.equal(posts().length, 1);
  assert.equal(posts()[0].threadId, '22');
  assert.equal(posts()[0].withComponents, true);
  assert.deepEqual(posts()[0].allowedMentions.parse, []);
  assert.ok(JSON.stringify(posts()).includes(moderator));
  assert.match(JSON.stringify(posts()), /guild-report\.respond\.44101/);
  assert.equal(edits().length, 1);
});

test('restart skips other shards and status changes, preserves order, and notes muted and closed DMs', async t => {
  const payloads = [
    reply('102', 'moderator', {guild_id: String(BigInt(guild) + 4194304n)}),
    {...reply('103'), message: {content: null}},
    reply('104', 'moderator', {reporter_muted: true}), reply('105'), reply('106', 'reporter'),
  ];
  const {claim, cluster, edits, posts, rest} = setup(t, payloads);
  rest.createMessage.mock.mockImplementation(async () => { throw {code: DiscordAbortCodes.INVALID_MESSAGE_SEND_USER}; });
  await deliverUndeliveredGuildReportMessages(cluster);
  await setImmediate();
  assert.deepEqual(claim.mock.calls.map(call => call.arguments[3]), ['104', '105', '106']);
  assert.equal(rest.createDm.mock.callCount(), 1);
  assert.match(JSON.stringify(posts()[0]), /turned off DMs/);
  assert.match(JSON.stringify(posts()[1]), /Couldn't DM/);
  assert.match(JSON.stringify(posts()[2]), /reply 106/);
  assert.match(JSON.stringify(edits().at(-1)), /waiting on the moderators/);
});

test('missing thread is created, or the reply links back to the report when creation is denied', async t => {
  const {cluster, posts, rest} = setup(t);
  const missing = async () => { throw {code: DiscordAbortCodes.UNKNOWN_CHANNEL}; };
  rest.executeWebhook.mock.mockImplementationOnce(missing);
  await onGuildReportMessageCreate(cluster, reply('107', 'reporter'));
  assert.deepEqual(rest.createChannelMessageThread.mock.calls[0].arguments.slice(0, 2), ['11', '22']);
  assert.equal(posts()[1].threadId, '22');
  rest.executeWebhook.mock.mockImplementationOnce(missing);
  rest.createChannelMessageThread.mock.mockImplementationOnce(async () => { throw {code: 50013}; });
  await onGuildReportMessageCreate(cluster, reply('108', 'reporter'));
  assert.equal(posts().length, 4);
  assert.equal(posts().at(-1).threadId, undefined);
  assert.ok(JSON.stringify(posts().at(-1)).includes(guild + '/11/22'));
});

test('restart retries a transient scan and claim error, and resync catches missed events', async t => {
  const payloads = [reply('109')];
  const {claim, cluster, events, posts, scan} = setup(t, payloads);
  const unavailable = async () => { throw new Error('unavailable'); };
  scan.mock.mockImplementationOnce(unavailable);
  claim.mock.mockImplementationOnce(unavailable);
  listener.catchUpReportReplies(cluster);
  listener.catchUpReportReplies(cluster);
  await setImmediate();
  assert.equal(scan.mock.callCount(), 2);
  assert.equal(claim.mock.callCount(), 2);
  payloads.push(reply('110'));
  events.get(ApiEventsSpewerEvents.RESYNC)();
  await setImmediate();
  assert.equal(posts().length, 2);
});

test('recovery scans stop with the listener and resume on refresh without repeating startup', async t => {
  const {cluster, scan} = setup(t);
  listener.catchUpReportReplies(cluster);
  await setImmediate();
  listener.stop(cluster);
  t.mock.timers.tick(60_000);
  await setImmediate();
  assert.equal(scan.mock.callCount(), 1);
  listener.create(cluster, {subscribe() {}});
  t.mock.timers.tick(60_000);
  await setImmediate();
  assert.equal(scan.mock.callCount(), 2);
});

test('an unavailable claim never authorizes a duplicate DM or thread post', async t => {
  const {claim, cluster, posts, rest} = setup(t);
  claim.mock.mockImplementation(async () => { throw new Error('offline'); });
  await assert.rejects(onGuildReportMessageCreate(cluster, reply('111')), /offline/);
  assert.equal(rest.createDm.mock.callCount(), 0);
  assert.equal(posts().length, 0);
});

test('a delayed older reply cannot clear the waiting indicator at the same report version', async t => {
  const {cluster, edits} = setup(t);
  const latest = reply('112', 'reporter', {replies: 2});
  await onGuildReportMessageCreate(cluster, latest);
  await onGuildReportMessageCreate(cluster, reply('113', 'moderator', {id: latest.report.id}));
  await setImmediate();
  assert.match(JSON.stringify(edits().at(-1)), /waiting on the moderators/);
});

test('Respond buttons submit trimmed content with the correct author and guild from either side', async t => {
  const submit = t.mock.method(api, 'createGuildReportMessage', async () => {});
  const context = {
    guildId: guild, userId: moderator, user: {}, member: {can: () => true},
    respond: modal => modal, editOrRespond: payload => payload,
  };
  const moderatorModal = await onGuildReportComponent(context, 'respond', '44');
  const response = await moderatorModal.run(context, {content: '  hello  '});
  assert.ok(response.flags & MessageFlags.EPHEMERAL);
  const dm = {...context, guildId: null, userId: reporter, member: null};
  const reporterModal = await onGuildReportRespondComponent(dm, guild, '44');
  await reporterModal.run(dm, {content: '  thanks '});
  assert.deepEqual(submit.mock.calls.map(call => call.arguments.slice(1)), [
    [guild, '44', {authorId: moderator, content: 'hello', moderator: true}],
    [guild, '44', {authorId: reporter, content: 'thanks', moderator: false}],
  ]);
});

test('a missing legacy claim route allows one local delivery, a deleted report allows none', async t => {
  const {claim, cluster, posts, rest} = setup(t);
  const { IS_NOTSOBOT_API_ERROR } = require('../lib/api/errors');
  const missing = code => ({
    [IS_NOTSOBOT_API_ERROR]: true, response: {statusCode: 404, json: async () => ({code})},
  });
  t.mock.method(console, 'error', () => {});
  claim.mock.mockImplementation(async () => { throw missing(ApiErrorCodes.UNKNOWN); });
  await Promise.all([1, 2].map(() => onGuildReportMessageCreate(cluster, reply('114'))));
  claim.mock.mockImplementation(async () => { throw missing(ApiErrorCodes.UNKNOWN_GUILD_REPORT); });
  await assert.rejects(onGuildReportMessageCreate(cluster, reply('115')));
  assert.equal(posts().length, 1);
  assert.equal(rest.createDm.mock.callCount(), 1);
});

function leasedReply(claim) {
  let token;
  const state = {threads: []};
  claim.mock.mockImplementation(async (_, guildId, reportId, id, owner, progress) => {
    assert.match(owner, /^[a-f0-9]{32}$/);
    if (state.complete || (token && owner !== token) || (progress && !token)) return {claimed: false};
    token = owner;
    if (progress?.dm) state.dm = progress.dm;
    if (progress?.thread) state.threads.push(progress.thread);
    if (progress?.complete) state.complete = true;
    return {claimed: true, delivery: structuredClone({...state, token})};
  });
  return {state, expire: () => { token = undefined; }};
}

test('reclaim after a partial send skips the DM and every successful logger', async t => {
  const payload = reply('116');
  payload.log_messages.push({...payload.log_messages[0], message_id: '23'});
  const {claim, cluster, posts, rest} = setup(t, [payload]);
  const {state, expire} = leasedReply(claim);
  t.mock.method(console, 'error', () => {});
  rest.executeWebhook.mock.mockImplementationOnce(async () => {throw new Error('offline');});
  await onGuildReportMessageCreate(cluster, payload);
  assert.deepEqual(state, {dm: 'sent', threads: ['23']});
  assert.equal(rest.createMessage.mock.calls[0].arguments[1].nonce, '116');
  assert.equal(rest.createMessage.mock.calls[0].arguments[1].enforceNonce, true);
  await deliverUndeliveredGuildReportMessages(cluster);
  assert.equal(posts().length, 2);
  expire();
  await deliverUndeliveredGuildReportMessages(cluster);
  assert.equal(rest.createMessage.mock.callCount(), 1);
  assert.deepEqual(posts().map(post => post.threadId), ['22', '23', '22']);
  assert.equal(state.complete, true);
});

test('a lost lease stops the worker before the next logger, and a timer recovers the reply', async t => {
  const payload = reply('117', 'reporter');
  const {claim, cluster, posts} = setup(t, [payload]);
  const {state} = leasedReply(claim);
  claim.mock.mockImplementationOnce(async () => ({claimed: true, delivery: {threads: []}}));
  await assert.rejects(onGuildReportMessageCreate(cluster, payload), /Lost delivery lease/);
  assert.equal(posts().length, 0);
  claim.mock.mockImplementationOnce(async () => ({claimed: false}));
  listener.catchUpReportReplies(cluster);
  await setImmediate();
  assert.equal(posts().length, 0);
  t.mock.timers.tick(60_000);
  await setImmediate();
  assert.equal(posts().length, 1);
  assert.equal(state.complete, true);
});

test('transient DM failure leaves just the DM pending, permanent refusal is checkpointed', async t => {
  const payload = reply('118');
  const {claim, cluster, posts, rest} = setup(t, [payload]);
  const {state, expire} = leasedReply(claim);
  t.mock.method(console, 'error', () => {});
  rest.createMessage.mock.mockImplementationOnce(async () => {throw new Error('timeout');});
  await onGuildReportMessageCreate(cluster, payload);
  assert.deepEqual(state, {threads: ['22']});
  expire();
  rest.createMessage.mock.mockImplementationOnce(async () => {throw {code: DiscordAbortCodes.INVALID_MESSAGE_SEND_USER};});
  await deliverUndeliveredGuildReportMessages(cluster);
  assert.deepEqual(state, {dm: 'failed', threads: ['22'], complete: true});
  assert.equal(rest.createMessage.mock.callCount(), 2);
  assert.equal(posts().length, 1);
});

test('retries of a lost claim response and a lost checkpoint reuse their owner without replaying Discord sends', async t => {
  const payload = reply('119');
  const {claim, cluster, posts, rest} = setup(t, [payload]);
  const owners = new Set();
  let lostClaim = false;
  let lostCheckpoint = false;
  claim.mock.mockImplementation(async (_, guildId, reportId, id, token, progress) => {
    owners.add(token);
    if (!progress && !lostClaim) {
      lostClaim = true;
      throw new Error('claim response lost');
    }
    if (progress?.thread && !lostCheckpoint) {
      lostCheckpoint = true;
      throw new Error('checkpoint response lost');
    }
    return {claimed: true, delivery: {token, threads: []}};
  });
  await onGuildReportMessageCreate(cluster, payload);
  assert.equal(lostClaim && lostCheckpoint, true);
  assert.equal(owners.size, 1);
  assert.equal(rest.createMessage.mock.callCount(), 1);
  assert.equal(posts().length, 1);
  assert.deepEqual(claim.mock.calls.at(-1).arguments[5], {complete: true});
});
