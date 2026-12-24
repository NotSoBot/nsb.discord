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
