import assert from 'node:assert/strict';
import dns from 'node:dns';
import { createRequire } from 'node:module';
import { setImmediate as flush } from 'node:timers/promises';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { ClientEvents } = require('detritus-client/lib/constants');
const { PhaseMachine, retainProcessState, listRetainedProcessStateKeys } = require('../lib/utils/statemachine');
const { Confirmer } = require('../lib/utils/confirmer');
const { LoadOnce } = require('../lib/utils/loadonce');
const { Paginator } = require('../lib/utils/paginator');
const { ThinkingReply } = require('../lib/utils/tools');
const { DNS_CACHE_TIMINGS, installDnsCache } = require('../lib/utils/dnscache');
const { mediaColorPicker } = require('../lib/utils/formatter/commands/media.colorpicker');
const CommandResponsesStore = require('../lib/stores/commandresponses').default;
const PremiumUsersModule = require('../lib/stores/premiumusers');
const PremiumServersStore = require('../lib/stores/premiumservers').default;
const api = require('../lib/api');

test('PhaseMachine enforces transition tables, guarded transitions, exit cleanups, and dispose', async () => {
  const log = [];
  const machine = new PhaseMachine({
    name: 'TestMachine',
    initial: { phase: 'idle' },
    transitions: {
      idle: ['running', 'closed'],
      running: ['idle', 'closed'],
      closed: [],
    },
    onTransition: (from, to) => log.push(`${from.phase}->${to.phase}`),
  });

  let exited = 0;
  let fired = 0;
  machine.onExit(() => { exited++; });
  machine.ownTimeout(() => { fired++; }, 25, true);

  assert.equal(machine.transition({ phase: 'idle' }), false);
  assert.equal(exited, 0);
  assert.equal(machine.transitionFrom('running', { phase: 'closed' }), false);
  assert.throws(() => machine.transitionOrThrow({ phase: 'idle' }), /Invalid state transition in TestMachine: idle -> idle/);

  assert.equal(machine.transitionFrom('idle', { phase: 'running' }), true);
  assert.equal(exited, 1);
  assert.equal(machine.phase, 'running');
  assert.deepEqual(log, ['idle->running']);

  machine.ownInterval(() => { fired++; }, 10, true);
  assert.equal(machine.transition({ phase: 'closed' }), true);
  machine.dispose();
  assert.equal(machine.transition({ phase: 'idle' }), false);

  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(fired, 0, 'owned timers must be cleared on phase exit');
});

test('retainProcessState preserves objects across repeated invocations and lists keys', () => {
  const key = `test:retain:${Date.now()}:${Math.random()}`;
  const first = retainProcessState(key, () => ({ items: new Map([['a', 1]]) }));
  const second = retainProcessState(key, () => ({ items: new Map([['b', 2]]) }));
  assert.equal(first, second);
  assert.equal(second.items.get('a'), 1);
  assert.ok(listRetainedProcessStateKeys().includes(key));
});

test('Confirmer.cancel rolls back to pending if interaction was not acknowledged, otherwise settles done', async () => {
  const confirmer = new Confirmer();
  const unacked = { responded: false, respond: async () => {} };
  await assert.rejects(
    confirmer.cancel(unacked, async () => { throw new Error('network failed before ack'); }),
    /network failed before ack/,
  );
  assert.equal(confirmer.state, 'pending');

  const acked = { responded: true, respond: async () => {} };
  await assert.rejects(
    confirmer.cancel(acked, async () => { throw new Error('failed after ack'); }),
    /failed after ack/,
  );
  assert.equal(confirmer.state, 'done');

  let secondRan = false;
  await confirmer.run(acked, async () => { secondRan = true; });
  assert.equal(secondRan, false);
});

test('mediaColorPicker defers timeout strip while rendering and strips on failure without leaking active state', async () => {
  let rejectRender;
  const renderPromise = new Promise((_, reject) => { rejectRender = reject; });
  let stripped = 0;
  let respondedModal;
  const context = {
    userId: 'u1',
    metadata: {},
  };
  const actions = mediaColorPicker(context, [0xff0000], () => renderPromise);
  const button = actions.rows[0].components[0];

  await button.run({
    userId: 'u1',
    respond: async (payload) => { respondedModal = payload; },
  });
  assert.ok(respondedModal && typeof respondedModal.run === 'function');

  const submitResult = respondedModal.run(
    {
      userId: 'u1',
      respond: async () => {},
      createMessage: async () => {},
    },
    { color0: '#00ff00' },
  );
  await flush();

  // Timeout fires while render is in flight: must defer strip until render settles
  await actions.onTimeout(async () => { stripped++; });
  assert.equal(stripped, 0);

  // Render rejects: must strip now and remain closed (not reopen idle)
  rejectRender(new Error('boom'));
  await submitResult;
  assert.equal(stripped, 1);

  // Re-opening after deferred timeout must only defer-update instead of reopening the modal
  let reopened = false;
  await button.run({
    userId: 'u1',
    respond: async (payload) => {
      if (payload && typeof payload === 'object' && 'run' in payload) {
        reopened = true;
      }
    },
  });
  assert.equal(reopened, false);
});

test('Paginator.setPage rolls back isComponentsV2 on error and serializes external renderPage calls', async () => {
  const order = [];
  let failPage2 = true;
  let releaseFirst;
  const firstGate = new Promise((resolve) => { releaseFirst = resolve; });

  const message = {
    id: 'm1',
    channelId: 'c1',
    edit: async () => { order.push('edit-done'); },
  };
  const paginator = new Paginator(message, {
    pageLimit: 3,
    onPage: async (page) => {
      order.push(`start-${page}`);
      if (page === 1) {
        await firstGate;
      }
      if (page === 2 && failPage2) {
        paginator.isComponentsV2 = true;
        throw new Error('render failed');
      }
      order.push(`end-${page}`);
      return { content: `page ${page}` };
    },
  });
  paginator.message = message;

  await assert.rejects(paginator.setPage(2), /render failed/);
  assert.equal(paginator.page, 1);
  assert.equal(paginator.isComponentsV2, false);

  // Start external renderPage(1) and ensure a concurrent setPage(3) waits behind it or defers while loading
  const ext1 = paginator.renderPage();
  const ext2 = paginator.renderPage();
  await flush();
  assert.deepEqual(order, ['start-2', 'start-1']);

  releaseFirst();
  await Promise.all([ext1, ext2]);
  assert.deepEqual(order, ['start-2', 'start-1', 'end-1', 'edit-done', 'start-1', 'end-1', 'edit-done']);
});

test('ThinkingReply.hold does not re-render after stop()', async () => {
  let renders = 0;
  const reply = new ThinkingReply({}, () => 'thinking');
  reply.render = () => { renders++; };
  let finishHold;
  const holdGate = new Promise((resolve) => { finishHold = resolve; });
  const holding = reply.hold(() => holdGate);
  await flush();
  await reply.stop();
  finishHold();
  await holding;
  assert.equal(renders, 0);
});

test('dnscache abandons hung lookups after ABANDON_MS and allows late success to refresh cache', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 10000 });
  const previousLookup = dns.lookup;
  const callbacks = [];
  dns.lookup = (_host, _opts, cb) => {
    callbacks.push(cb);
  };
  const cacheState = globalThis.notsobotDnsCache;
  const savedOriginal = cacheState?.original;
  const savedCache = cacheState?.cache;
  if (cacheState) {
    cacheState.original = dns.lookup;
    cacheState.cache = new Map();
  }
  t.after(() => {
    dns.lookup = previousLookup;
    if (cacheState) {
      cacheState.original = savedOriginal;
      cacheState.cache = savedCache;
    }
  });
  installDnsCache();

  const host = 'hung-test.invalid';
  const firstResult = new Promise((resolve) => {
    dns.lookup(host, (err, addr) => resolve({ err, addr }));
  });
  assert.equal(callbacks.length, 1);

  t.mock.timers.tick(DNS_CACHE_TIMINGS.ABANDON_MS + 1);
  const res1 = await firstResult;
  assert.equal(res1.err?.code, 'EAI_AGAIN');

  // After FAILURE_MS expires, a new lookup starts a fresh query instead of hanging on the old waiters array
  t.mock.timers.tick(DNS_CACHE_TIMINGS.FAILURE_MS + 1);
  const secondResult = new Promise((resolve) => {
    dns.lookup(host, (err, addr) => resolve({ err, addr }));
  });
  assert.equal(callbacks.length, 2);

  // Late successful answer from attempt 1 refreshes cache without clobbering attempt 2
  callbacks[0](null, [{ address: '203.0.113.10', family: 4 }]);
  callbacks[1](null, [{ address: '203.0.113.20', family: 4 }]);
  const res2 = await secondResult;
  assert.equal(res2.err, null);
  assert.equal(res2.addr, '203.0.113.20');
});

test('LoadOnce.hydrate marks sibling stores loaded and respects updatedWhileLoading', async t => {
  const loader = new LoadOnce(30000);
  const seen = [];
  loader.hydrate({ ids: ['1'] }, (data, updated) => {
    seen.push({ ids: data.ids, updatedSize: updated.size });
  });
  assert.equal(loader.isLoaded, true);
  assert.deepEqual(seen, [{ ids: ['1'], updatedSize: 0 }]);

  // Loading PremiumUsersStore via shared snapshot also hydrates PremiumServersStore
  const usersStore = PremiumUsersModule.default;
  usersStore.loader.reset();
  PremiumServersStore.loader.reset();
  usersStore.clear();
  PremiumServersStore.clear();
  t.mock.method(api, 'fetchDiscordPremium', async () => ({
    discord_user_ids: ['u100'],
    communities: [{ discord_guild_id: 'g200', user_ids: ['u100'] }],
  }));
  const ok = await usersStore.load({ client: {} });
  assert.equal(ok, true);
  assert.equal(usersStore.loader.isLoaded, true);
  assert.equal(PremiumServersStore.loader.isLoaded, true);
  assert.equal(usersStore.has('u100'), true);
  assert.equal(PremiumServersStore.get('g200')?.has('u100'), true);
});

test('CommandResponsesStore.startTracking resets timestamp on fresh GATEWAY_READY', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 50000 });
  const listeners = new Map();
  const cluster = {
    shards: new Map(),
    subscribe: (event, fn) => {
      listeners.set(event, fn);
      return { remove: () => listeners.delete(event) };
    },
  };
  const subs = CommandResponsesStore.create(cluster);
  t.after(() => subs.forEach((s) => s.remove()));

  const shard = { shardId: 999 };
  CommandResponsesStore.startTracking(shard);
  assert.equal(CommandResponsesStore.trackingSince.get(999), 50000);

  t.mock.timers.tick(15000);
  listeners.get(ClientEvents.GATEWAY_READY)({ shard });
  assert.equal(CommandResponsesStore.trackingSince.get(999), 65000);
});

test('PremiumStores keep shared snapshot hydration bound to live instances across .refresh', async t => {
  const usersStore = PremiumUsersModule.default;
  const serversStore = PremiumServersStore;
  const cluster = { subscribe: () => ({ remove: () => {} }) };
  const apiEvents = { subscribe: () => ({ remove: () => {} }) };
  const userSubs = usersStore.create(cluster, apiEvents);
  const serverSubs = serversStore.create(cluster, apiEvents);
  t.after(() => {
    userSubs.forEach((s) => s.remove());
    serverSubs.forEach((s) => s.remove());
  });

  // Simulate owner.refresh.ts constructing throwaway store instances (constructors must NOT hijack callbacks)
  const throwawayUsers = new usersStore.constructor();
  const throwawayServers = new serversStore.constructor();

  usersStore.loader.reset();
  serversStore.loader.reset();
  usersStore.clear();
  serversStore.clear();
  t.mock.method(api, 'fetchDiscordPremium', async () => ({
    discord_user_ids: ['u-live'],
    communities: [{ discord_guild_id: 'g-live', user_ids: ['u-live'] }],
  }));

  const ok = await usersStore.load({ client: {} });
  assert.equal(ok, true);
  assert.equal(usersStore.has('u-live'), true);
  assert.equal(serversStore.get('g-live')?.has('u-live'), true);
  assert.equal(throwawayUsers.has('u-live'), false);
  assert.equal(throwawayServers.has('g-live'), false);
});

test('JobProgress cools down on rate-limit refusal and resumes updates later', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const { JobProgress } = require('../lib/utils/jobprogress');
  const { RequestRefusedError } = require('detritus-client-rest');
  const { RefusalReasons } = require('detritus-client-rest/lib/constants');
  const client = { rest: { raw: { edgeRatelimitedUntil: 0, globalBucket: { unlockIn: 0, isPacing: false } } } };
  const progress = new JobProgress(null);
  let calls = 0;

  await progress.update(client, 'queued', 'pos 5', async () => {
    calls++;
    throw new RequestRefusedError(RefusalReasons.RATELIMITED, 'limited');
  });
  assert.equal(calls, 1);

  // Inside 30s cooldown: skipped
  t.mock.timers.tick(5000);
  await progress.update(client, 'queued', 'pos 4', async () => { calls++; });
  assert.equal(calls, 1);

  // After 30s cooldown: resumes updating
  t.mock.timers.tick(26000);
  await progress.update(client, 'queued', 'pos 3', async () => { calls++; });
  assert.equal(calls, 2);
});

test('Moderation role mass run ignores stale lease and tolerates transient progress edit failure', async t => {
  const AddRole = require('../lib/commands/prefixed/moderation/addrole.js').default;
  const i18n = require('../lib/utils/i18n');
  const tools = require('../lib/utils/tools');
  const translator = i18n.getTranslatorForLanguage(i18n.Languages.ENGLISH);
  t.mock.method(i18n, 'getTranslator', async () => translator);
  t.mock.method(i18n, 'getCachedGuildTranslator', () => translator);
  t.mock.method(tools, 'displayReply', async (_, payload) => payload);
  t.mock.method(tools, 'renderDisplay', async (_, payload) => payload);

  const roleId = '300505364032389122';
  const a = '300505364032389123';
  const changed = [];
  const member = (id, position = 1) => ({
    id, position, roles: new Set(), canManageRoles: true,
    canEditRole: (r) => r.position < position,
    canEdit: (m) => m.position < position,
    addRole: async (r) => changed.push([id, r]),
  });
  const role = { id: roleId, name: 'VIP', mention: `<@&${roleId}>`, position: 2, permissions: 0n };
  const manager = member('manager', 4);
  const me = { ...member('me', 5), bot: true };
  const members = new Map([[a, member(a)], ['manager', manager], ['me', me]]);
  members.length = members.size;
  const roles = new Map([[roleId, role]]);
  roles.filter = (fn) => [...roles.values()].filter(fn);
  const guild = { id: 'g-stale-test', members, roles, me, isReady: true, memberCount: 3 };
  let editCalls = 0;
  const message = {
    canEdit: true,
    edit: async (payload) => {
      editCalls++;
      if (editCalls === 1) throw new Error('transient 502');
      return payload;
    },
  };
  const context = {
    userId: 'manager', user: { id: 'manager', username: 'Alice' }, member: manager, guild,
    reply: async (payload) => ({ ...message, ...payload }),
  };

  // Seed a stale lock (>5m old) — must be ignored automatically
  globalThis.notsobotRoleRuns?.active.set('g-stale-test', { action: 'add', userId: 'other', stopped: false, renewedAt: Date.now() - 6 * 60 * 1000 });
  const prompt = await new AddRole({}).run(context, { text: `${roleId} all` });
  assert.ok(prompt.components, 'stale guild lock should not block a new run');

  await prompt.components.components[0].components[0].run({ userId: 'manager', respond: async () => {} });
  assert.deepEqual(changed, [[a, roleId]], 'transient progress edit failure must not abort role edits');
});

test('DecoyListener treats transient GracePrompt 5xx as post_failed instead of banning', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1700000000000 });
  const DecoyListener = require('../lib/listeners/decoy').default;
  const i18n = require('../lib/utils/i18n');
  const translator = i18n.getTranslatorForLanguage(i18n.Languages.ENGLISH);
  t.mock.method(i18n, 'getGuildTranslator', async () => translator);

  let attempts = 0;
  const context = {
    client: {},
    guildId: 'g-decoy-test',
    guild: { id: 'g-decoy-test' },
    me: null,
    rest: {
      createMessage: async () => {
        attempts++;
        const err = new Error('Bad Gateway');
        err.response = { statusCode: 502 };
        throw err;
      },
    },
  };
  const message = {
    id: 'm1',
    channelId: 'c-decoy-test',
    author: { id: 'u-innocent' },
    channel: { id: 'c-decoy-test', canMessage: true },
    react: async () => {},
  };

  const resultPromise = DecoyListener.waitForPerson(context, message);
  await flush();
  t.mock.timers.tick(1001);
  const result = await resultPromise;
  assert.equal(attempts, 2, 'should retry once on transient 5xx');
  assert.equal(result.kind, 'post_failed');
});


test('JobError and DownloadTimeoutError use Symbol.hasInstance across module reloads', () => {
  const { JobError } = require('../lib/api/errors');
  const { DownloadTimeoutError } = require('../lib/utils/downloaddeadline');

  const jobErr = new JobError({ result: { error: 'boom', error_code: 1001, error_metadata: {} } });
  const timeoutErr = new DownloadTimeoutError('timed out');

  class ReloadedJobError {
    static [Symbol.hasInstance](instance) {
      return Boolean(instance && typeof instance === 'object' && instance[Symbol.for('notsobot.errors.JobError')]);
    }
  }
  class ReloadedDownloadTimeoutError {
    static [Symbol.hasInstance](instance) {
      return Boolean(instance && typeof instance === 'object' && instance[Symbol.for('notsobot.errors.DownloadTimeoutError')]);
    }
  }

  assert.equal(jobErr instanceof JobError, true);
  assert.equal(jobErr instanceof ReloadedJobError, true);
  assert.equal(timeoutErr instanceof DownloadTimeoutError, true);
  assert.equal(timeoutErr instanceof ReloadedDownloadTimeoutError, true);
  assert.equal(new Error('plain') instanceof JobError, false);
  assert.equal(new Error('plain') instanceof DownloadTimeoutError, false);
});

test('GracePrompt.post rebuilds mentions after transient retry and aborts if closed', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1700000000000 });
  const DecoyListener = require('../lib/listeners/decoy').default;
  const i18n = require('../lib/utils/i18n');
  const translator = i18n.getTranslatorForLanguage(i18n.Languages.ENGLISH);
  t.mock.method(i18n, 'getGuildTranslator', async () => translator);

  const sentPayloads = [];
  const context = {
    client: {},
    guildId: 'g-decoy-retry',
    guild: { id: 'g-decoy-retry' },
    me: null,
    rest: {
      createMessage: async (_channelId, payload) => {
        sentPayloads.push(payload);
        if (sentPayloads.length === 1) {
          const err = new Error('Bad Gateway');
          err.response = { statusCode: 502 };
          throw err;
        }
        return { id: 'prompt-msg', channelId: 'c-decoy-retry', edit: async () => {}, delete: async () => {} };
      },
    },
  };
  const message = {
    id: 'm2',
    channelId: 'c-decoy-retry',
    author: { id: 'u-first' },
    channel: { id: 'c-decoy-retry', canMessage: true },
    react: async () => {},
  };

  const p1 = DecoyListener.waitForPerson(context, message);
  await flush();
  const promptRef = DecoyListener.prompts.get('c-decoy-retry');
  assert.ok(promptRef, 'active GracePrompt should exist');
  // A second user joins during the 1s retry sleep
  const p2 = DecoyListener.waitForPerson(context, { ...message, id: 'm3', author: { id: 'u-late' } });
  await flush();
  t.mock.timers.tick(1001);
  await flush();
  await flush();
  assert.equal(sentPayloads.length, 2);
  assert.deepEqual(sentPayloads[1].allowedMentions.users.sort(), ['u-first', 'u-late']);
  promptRef.finish('u-first', { kind: 'kept' });
  promptRef.finish('u-late', { kind: 'kept' });
  const [res1, res2] = await Promise.all([p1, p2]);
  assert.equal(res1.kind, 'kept');
  assert.equal(res2.kind, 'kept');

  // Closing the prompt during the retry sleep must prevent a second zombie createMessage call
  let closedAttempts = 0;
  const closedContext = {
    ...context,
    rest: {
      createMessage: async () => {
        closedAttempts++;
        const err = new Error('Bad Gateway');
        err.response = { statusCode: 502 };
        throw err;
      },
    },
  };
  const closedMsg = { ...message, id: 'm4', channelId: 'c-decoy-closed', author: { id: 'u-gone' }, channel: { id: 'c-decoy-closed', canMessage: true } };
  const pClosed = DecoyListener.waitForPerson(closedContext, closedMsg);
  await flush();
  const closedPrompt = DecoyListener.prompts.get('c-decoy-closed');
  assert.ok(closedPrompt, 'closed test prompt should exist');
  closedPrompt.finish('u-gone', { kind: 'kept' });
  t.mock.timers.tick(1001);
  await flush();
  assert.equal((await pClosed).kind, 'kept');
  assert.equal(closedAttempts, 1, 'closed prompt must not retry createMessage');
});

test('ServerExecutionsStore nick lease renews, expires after 5m, and keeps wordcloud compatible', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1700000000000 });
  const ServerExecutionsStore = require('../lib/stores/serverexecutions').default;
  const { NICK_LEASE_STALE } = require('../lib/stores/serverexecutions');
  const guildId = 'g-nick-lease-test';
  ServerExecutionsStore.delete(guildId);

  const entry = ServerExecutionsStore.getOrCreate(guildId);
  assert.equal(entry.wordcloud, false);
  entry.wordcloud = true;
  assert.equal(ServerExecutionsStore.isNickExecuting(guildId), false);

  const lease = ServerExecutionsStore.acquireNick(guildId);
  assert.ok(lease);
  assert.equal(ServerExecutionsStore.isNickExecuting(guildId), true);
  assert.equal(entry.nick, true);
  assert.equal(ServerExecutionsStore.acquireNick(guildId), null);

  t.mock.timers.tick(NICK_LEASE_STALE - 1000);
  ServerExecutionsStore.renewNick(guildId, lease);
  t.mock.timers.tick(NICK_LEASE_STALE - 1000);
  assert.equal(ServerExecutionsStore.isNickExecuting(guildId), true, 'renewed lease stays active');

  t.mock.timers.tick(2000);
  assert.equal(ServerExecutionsStore.isNickExecuting(guildId), false, 'stale lease auto-expires');
  assert.equal(entry.nick, false);
  assert.equal(entry.wordcloud, true, 'wordcloud flag remains untouched');

  const lease2 = ServerExecutionsStore.acquireNick(guildId);
  assert.ok(lease2);
  ServerExecutionsStore.releaseNick(guildId, lease);
  assert.equal(ServerExecutionsStore.isNickExecuting(guildId), true, 'old lease cannot release new run');
  ServerExecutionsStore.releaseNick(guildId, lease2);
  assert.equal(ServerExecutionsStore.isNickExecuting(guildId), false);
});

test('sentry markApiReachable requires 30s sustained health unless forced', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1700000000000 });
  const sentry = require('../lib/sentry');
  sentry.markApiReachable(true);
  assert.equal(sentry.isApiRestarting(), false);

  sentry.markApiUnreachable();
  assert.equal(sentry.isApiRestarting(), true);

  // Brief 5s blip answer must not clear apiUnreachableSince
  t.mock.timers.tick(5000);
  sentry.markApiReachable();
  assert.equal(sentry.isApiRestarting(), true);

  // After 30s sustained healthy window without another unreachable mark, it clears
  t.mock.timers.tick(26000);
  sentry.markApiReachable();
  assert.equal(sentry.isApiRestarting(), false);

  // Forced clear (ApiEventsSpewer.onSessionReady) clears immediately
  sentry.markApiUnreachable();
  assert.equal(sentry.isApiRestarting(), true);
  sentry.markApiReachable(true);
  assert.equal(sentry.isApiRestarting(), false);
});

test('UsersStore and UserSettingsStore deduplicate timed-out fetches until settled', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1700000000000 });
  const UserStore = require('../lib/stores/users').default;
  const UserSettingsStore = require('../lib/stores/usersettings').default;
  const userId = 'u-stampede-1';
  UserStore.clear();
  UserSettingsStore.clear();
  UserSettingsStore.lastKnown.clear();

  const apiRaw = require('../lib/api/raw');
  let resolveUser;
  let userCalls = 0;
  t.mock.method(apiRaw, 'fetchUser', () => {
    userCalls++;
    return new Promise((resolve) => { resolveUser = resolve; });
  });
  let resolveSettings;
  let settingsCalls = 0;
  t.mock.method(api, 'fetchUserSettings', () => {
    settingsCalls++;
    return new Promise((resolve) => { resolveSettings = resolve; });
  });

  const pUser1 = UserStore.getOrFetchById({ client: {} }, userId);
  const pSettings1 = UserSettingsStore.getOrFetchByUserId({ client: {} }, userId);
  t.mock.timers.tick(5001);
  assert.equal(await pUser1, null);
  assert.equal(await pSettings1, null);

  // Subsequent callers after the 5s soft timeout must NOT launch duplicate HTTP calls
  assert.equal(await UserStore.getOrFetchById({ client: {} }, userId), null);
  assert.equal(await UserSettingsStore.getOrFetchByUserId({ client: {} }, userId), null);
  assert.equal(userCalls, 1);
  assert.equal(settingsCalls, 1);

  resolveUser({ id: userId, discord_id: 'd1', username: 'alice', discriminator: '0', bot: false, flags: 0, premium_type: 0 });
  resolveSettings({ user_id: userId, locale: 'en-US' });
  await flush();
  await flush();
  assert.equal(UserStore.getById(userId)?.username, 'alice');
  assert.equal(UserSettingsStore.getByUserId(userId)?.locale, 'en-US');
});


test('Listener.connect and Store.connect mark connected true during create() and roll back on throw', () => {
  const { Listener } = require('../lib/listeners/listener');
  const { Store } = require('../lib/stores/store');

  let listenerSawConnected = false;
  class ProbeListener extends Listener {
    create() {
      listenerSawConnected = this.connected;
      return [];
    }
  }
  const l = new ProbeListener();
  l.connect({});
  assert.equal(listenerSawConnected, true);
  assert.equal(l.connected, true);

  class FailingListener extends Listener {
    create() {
      throw new Error('boom');
    }
  }
  const fl = new FailingListener();
  assert.throws(() => fl.connect({}), /boom/);
  assert.equal(fl.connected, false);

  let storeSawConnected = false;
  class ProbeStore extends Store {
    create() {
      storeSawConnected = this.connected;
      return [];
    }
  }
  const s = new ProbeStore();
  s.connect({});
  assert.equal(storeSawConnected, true);
  assert.equal(s.connected, true);
});

test('applyTabletopPatch strips real one-shot keys, unpacks scenes, and clears stale musicPaused', () => {
  const { applyTabletopPatch } = require('../lib/voicenode');

  const afterScene = applyTabletopPatch(
    { sfxTrigger: { triggerId: 't1' }, sfxStop: 'all', musicNext: true, musicPaused: true, musicIntensity: 2 },
    { scene: { crossfadeMs: 500, ambience: [{ assetId: 'rain' }], music: { id: 'm1', url: 'https://a' } } },
    false,
  );
  assert.equal('scene' in afterScene, false, 'scene must be unpacked so later patches are not shadowed');
  assert.equal('sfxTrigger' in afterScene, false);
  assert.equal('sfxStop' in afterScene, false);
  assert.equal('musicNext' in afterScene, false);
  assert.equal('musicPaused' in afterScene, false);
  assert.equal('musicIntensity' in afterScene, false);
  assert.deepEqual(afterScene.ambience, [{ assetId: 'rain' }]);
  assert.deepEqual(afterScene.music, { id: 'm1', url: 'https://a' });

  const afterIntensity = applyTabletopPatch(afterScene, { musicIntensity: 0.8, musicPaused: true, sfxTrigger: { triggerId: 't2' } }, false);
  assert.equal(afterIntensity.music.intensity, 0.8);
  assert.equal(afterIntensity.musicPaused, true);
  assert.equal('sfxTrigger' in afterIntensity, false);

  const afterNewTrack = applyTabletopPatch(afterIntensity, { music: { id: 'm2', url: 'https://b' } }, false);
  assert.equal('musicPaused' in afterNewTrack, false, 'new track clears stale pause');
  assert.deepEqual(afterNewTrack.music, { id: 'm2', url: 'https://b' });

  const withOneShot = applyTabletopPatch(afterNewTrack, { sfxTrigger: { triggerId: 't3' }, musicNext: true }, true);
  assert.deepEqual(withOneShot.sfxTrigger, { triggerId: 't3' });
  assert.equal(withOneShot.musicNext, true);
});

test('sentry markApiUnreachable resets apiUnreachableSince after a quiet recovery window', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1700000000000 });
  const sentry = require('../lib/sentry');
  sentry.markApiReachable(true);

  sentry.markApiUnreachable();
  assert.equal(sentry.isApiRestarting(), true);

  // Brief blip answered 5s later (not yet cleared), followed by 20m of quiet healthy traffic
  t.mock.timers.tick(5000);
  sentry.markApiReachable();
  assert.equal(sentry.isApiRestarting(), true);

  t.mock.timers.tick(20 * 60 * 1000);
  // New deploy starts: first 502 must open a fresh deploy grace window
  sentry.markApiUnreachable();
  assert.equal(sentry.isApiRestarting(), true);
});

test('Confirmer.cancel shows error and settles done when work throws after responding', async t => {
  const { Confirmer } = require('../lib/utils/confirmer');
  const i18n = require('../lib/utils/i18n');
  const cmdErrors = require('../lib/commands/errors');
  const translator = i18n.getTranslatorForLanguage(i18n.Languages.ENGLISH);
  t.mock.method(i18n, 'getTranslator', async () => translator);
  const shown = [];
  t.mock.method(cmdErrors, 'createRunErrorPayload', async (_ctx, title, err) => ({ title, description: String(err) }));
  t.mock.method(cmdErrors, 'replyError', async (_ctx, payload, opts) => { shown.push({ payload, opts }); });
  const owner = { rest: {} };
  const ctx = { responded: true };
  const confirmer = new Confirmer(owner);
  await assert.rejects(
    () => confirmer.cancel(ctx, async () => { throw new Error('cancel boom'); }),
    /cancel boom/,
  );
  assert.equal(confirmer.state, 'done');
  assert.equal(shown.length, 1, 'should replace dead buttons with error state');
  assert.equal(shown[0].opts.replyTo, ctx);
});

test('VoiceNode restores tabletop mode without idleUnlessStaying and keeps muted true on alone failover', async t => {
  const { VoiceNodeClient } = require('../lib/voicenode');
  const client = new VoiceNodeClient();
  const shardId = Number((BigInt('123456789012345678') >> 22n) % 1n);
  const shard = { shardId, gateway: { state: 'READY' }, voiceStates: new Map(), channels: new Map(), guilds: new Map() };
  client.cluster = { shardCount: 1, shards: new Map([[shardId, shard]]) };
  client.readyShards.add(shardId);

  const joined = [];
  const handled = [];
  const idled = [];
  const updateCalls = [];
  const fakeNode = {
    id: 'n1',
    info: { id: 'n1', name: 'node-1', url: 'http://node-1' },
    sessionId: 's1',
    request: async () => ([
      {
        guildId: '123456789012345678',
        mode: 'tabletop',
        tabletopMusic: { url: 'https://m/1', title: 'Tavern', intensity: 1 },
        ambience: [{ id: 'a1', title: 'Rain', url: 'https://a/1', volume: 60 }],
        voice: { channelId: 'vc-1', endpoint: 'e', sessionId: 's', token: 't' },
        effects: [],
        paused: false,
        position: 0,
        queue: false,
        speed: 1,
        tempo: 100,
        volume: 100,
        connected: true,
        ping: 10,
        track: null,
      },
    ]),
    updatePlayer: async (gid, body) => { updateCalls.push({ gid, body }); },
    destroyPlayer: async () => {},
  };
  fakeNode.client = client;

  const { NodeConnection } = (() => ({ NodeConnection: null }))();
  void NodeConnection;
  t.mock.method(client, 'join', (s, gid, ch, node, phase) => {
    const guild = { shard: s, node, phase, channelId: ch, effects: [], position: { at: Date.now(), value: 0 }, speed: 1, tempo: 100, volume: 100, endpoint: 'e', sessionId: 's', token: 't', paused: false, dryAlone: false, tabletopPausedAlone: false };
    client.guilds.set(gid, guild);
    joined.push({ gid, ch, phase });
    return guild;
  });
  t.mock.method(client, 'handleListeners', (gid) => { handled.push(gid); });
  t.mock.method(client, 'idleUnlessStaying', async (gid) => { idled.push(gid); });

  // Call restorePlayers logic via NodeConnection-like binding
  const realNodeProto = Object.getPrototypeOf(
    new (require('../lib/voicenode').VoiceNodeClient)(),
  );
  void realNodeProto;
  // Seed resumedPlayers as restorePlayers does, then test rejoinResumed
  client.nodes.set('n1', fakeNode);
  client.resumedPlayers.set('123456789012345678', {
    channelId: 'vc-1',
    effects: [],
    idle: true,
    node: fakeNode,
    paused: false,
    position: 0,
    speed: 1,
    tempo: 100,
    volume: 100,
    tabletopMode: true,
    activeTabletop: {
      music: { url: 'https://m/1', title: 'Tavern', intensity: 1 },
      ambience: [{ id: 'a1', title: 'Rain', url: 'https://a/1', volume: 60 }],
    },
  });
  client.rejoinResumed();

  const guild = client.guilds.get('123456789012345678');
  assert.equal(joined.length, 1);
  assert.equal(idled.length, 0, 'tabletop mode must not trigger 30s idleUnlessStaying disconnect');
  assert.deepEqual(handled, ['123456789012345678']);
  assert.equal(guild.tabletopMode, true);
  assert.deepEqual(guild.activeTabletop.music, { url: 'https://m/1', title: 'Tavern', intensity: 1 });
  assert.equal(guild.activeTabletop.ambience.length, 1);

  // Failover while tabletopPausedAlone must send muted: true without mutating guild.activeTabletop
  guild.tabletopPausedAlone = true;
  const toNode = { id: 'n2', info: { id: 'n2', name: 'node-2', url: 'http://node-2' }, updatePlayer: async (gid, body) => { updateCalls.push({ gid, body }); } };
  t.mock.method(client, 'pickNode', async () => toNode);
  await client.movePlayer('123456789012345678', guild, 'down', Date.now());
  assert.equal(updateCalls.length, 1);
  assert.equal(updateCalls[0].body.mode, 'tabletop');
  assert.equal(updateCalls[0].body.tabletop.muted, true);
  assert.equal(guild.activeTabletop.muted, undefined, 'activeTabletop must remain unmutated');
});

test('BotGuildsListener holds flushChanges deltas for a shard while syncShard PUT is in flight', async t => {
  const botGuilds = require('../lib/listeners/botguilds').default;
  let resolvePut;
  const putCalls = [];
  const postCalls = [];
  t.mock.method(api, 'putInfoDiscordGuilds', (_ctx, payload) => {
    putCalls.push(payload);
    return new Promise((resolve) => { resolvePut = resolve; });
  });
  t.mock.method(api, 'postInfoDiscordGuildsChanges', async (_ctx, payload) => {
    postCalls.push(payload);
  });

  const shard0 = { shardId: 0, gateway: { state: 'READY' }, guilds: new Map([['g1', {}]]) };
  const shards = new Map([[0, shard0]]);
  shards.first = () => shard0;
  const cluster = { shardCount: 1, shards };
  botGuilds.connected = true;
  botGuilds.pending.clear();
  botGuilds.syncingShards.clear();
  botGuilds.flushing = false;
  t.after(() => {
    botGuilds.connected = false;
    botGuilds.pending.clear();
    botGuilds.syncingShards.clear();
    botGuilds.flushing = false;
  });

  const syncPromise = botGuilds.syncShard(cluster, shard0);
  assert.equal(botGuilds.syncingShards.has(0), true);

  // Delta arrives while shard 0 PUT is still in flight
  botGuilds.pending.set('g2', { memberCount: 5, present: true, shardId: 0 });
  await botGuilds.flushChanges(cluster);
  assert.equal(postCalls.length, 0, 'must not flush shard 0 delta while shard 0 PUT is in flight');
  assert.equal(botGuilds.pending.has('g2'), true);

  resolvePut();
  await syncPromise;
  assert.equal(botGuilds.syncingShards.has(0), false);

  await botGuilds.flushChanges(cluster);
  assert.equal(postCalls.length, 1);
  assert.equal(postCalls[0].added[0].guildId, 'g2');
  assert.equal(botGuilds.pending.size, 0);
});

test('Paginator.onStop awaits renderQueue before editing stopped message', async () => {
  const order = [];
  let releaseRender;
  const message = { id: 'm1', channelId: 'c1', components: [{}], edit: async () => { order.push('msg-edit'); } };
  const paginator = new Paginator(message, {
    pageLimit: 2,
    onPage: () => ({}),
  });
  paginator.message = message;
  paginator.getPageMessage = async () => {
    order.push('stop-getPage');
    return {};
  };
  paginator.renderQueue = new Promise((resolve) => {
    releaseRender = () => {
      order.push('renderQueue-done');
      resolve();
    };
  });

  const compCtx = { editOrRespond: async () => { order.push('stop-edit'); } };
  const stopPromise = paginator.onStop(undefined, true, compCtx);
  await flush();
  assert.deepEqual(order, [], 'onStop must wait for renderQueue before building stopped page');
  releaseRender();
  await stopPromise;
  assert.deepEqual(order, ['renderQueue-done', 'stop-getPage', 'stop-edit']);
});
