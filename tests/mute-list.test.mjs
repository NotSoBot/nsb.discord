import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { AuditLogChangeKeys, InteractionCallbackTypes, MessageFlags, Permissions } = require('detritus-client/lib/constants');
const MuteList = require('../lib/commands/prefixed/moderation/mute.list.js').default;
const { fetchMutes, MUTES_PER_PAGE } = require('../lib/utils/formatter/commands/moderation.mute.list.js');
const i18n = require('../lib/utils/i18n');
const { Paginator } = require('../lib/utils/paginator');
const tools = require('../lib/utils/tools');

const command = new MuteList({});
const until = Date.now() + 3600000;

function setup(t, times) {
  t.mock.method(i18n, 'getTranslator', async () => i18n.getTranslatorForLanguage(i18n.Languages.ENGLISH));
  t.mock.method(Paginator.prototype, 'start', function () {return this;});
  t.mock.method(tools, 'displayReply', async (_, payload) => payload);
  const members = times.map((communicationDisabledUntilUnix, i) => ({id: String(i + 1), communicationDisabledUntilUnix}));
  return {
    guildId: 'guild', userId: 'moderator',
    guild: {isReady: true, memberCount: members.length, members},
    member: {canViewAuditLogs: true, can: permission => permission === Permissions.MODERATE_MEMBERS},
    me: {canViewAuditLogs: true},
    rest: {fetchGuildAuditLogs: t.mock.fn(async () => [])},
  };
}

test('mute list is guild-only and requires Timeout Members even for bot owners', () => {
  assert.equal(command.name, 'mute list');
  assert.ok(command.aliases.includes('timeout list'));
  assert.equal(command.disableDm, true);
  assert.equal(command.permissionsIgnoreClientOwner, false);
  assert.deepEqual(command.permissions, [Permissions.MODERATE_MEMBERS]);
});

test('complete caches exclude expired entries and paginate active members by expiry', async t => {
  const context = setup(t, [0, until + 10000, 1, ...Array(MUTES_PER_PAGE).fill(until)]);
  const paginator = await command.run(context);
  assert.equal(paginator.pageLimit, 2);
  const {display} = paginator.onPage(1);
  assert.match(display.title, /Active timeouts \(6\)/);
  assert.match(display.description, /^<@4>/);
  assert.ok(display.description.includes(`<t:${Math.floor(until / 1000)}:R>`));
  assert.match(paginator.onPage(2).display.description, /^<@2>/);
});

test('empty, expired and null timeouts do not request audit logs', async t => {
  const context = setup(t, [0, null, Date.now() - 1]);
  assert.equal((await command.run(context)).description, 'None');
  assert.equal(context.rest.fetchGuildAuditLogs.mock.callCount(), 0);
});

test('incomplete large guilds share one live scan, advance by user ID and never reuse stale results', async t => {
  const context = setup(t, [until]);
  context.guild.isReady = false;
  context.guild.memberCount = 500000;
  const calls = [];
  context.rest.raw = {
    async fetchGuildMembers(id, {after, limit}) {
      calls.push([id, after, limit]);
      if (!after) return Array.from({length: 1000}, (_, i) => ({user: {id: String(i + 1)}}));
      return [{user: {id: '1001'}, communication_disabled_until: new Date(until).toISOString()}];
    },
  };
  const [a, b] = await Promise.all([fetchMutes(context), fetchMutes(context)]);
  assert.deepEqual(a, [{id: '1001', until}]);
  assert.deepEqual(b, a);
  assert.deepEqual(calls, [['guild', undefined, 1000], ['guild', '1000', 1000]]);
  context.rest.raw.fetchGuildMembers = async () => {throw new Error('unavailable');};
  await assert.rejects(fetchMutes(context), /unavailable/);
  context.rest.raw.fetchGuildMembers = async () => [];
  assert.deepEqual(await fetchMutes(context), []);
});

test('audit data is optional and requires View Audit Log for both parties', async t => {
  const context = setup(t, [until]);
  for (const actor of [context.member, context.me]) {
    actor.canViewAuditLogs = false;
    assert.equal((await command.run(context)).components.length, 0);
    actor.canViewAuditLogs = true;
  }
  assert.equal(context.rest.fetchGuildAuditLogs.mock.callCount(), 0);
  context.rest.fetchGuildAuditLogs = async () => {throw new Error('forbidden');};
  assert.match((await command.run(context)).onPage(1).display.description, /<@1>/);
});

test('only matching audit entries appear privately and permissions are checked again on click', async t => {
  const context = setup(t, [until]);
  context.rest.fetchGuildAuditLogs = async () => [until - 1000, until].map(end => ({
    targetId: '1', userId: '2', createdAtUnix: Date.now() - 1000,
    reason: end === until ? 'private reason' : 'stale reason',
    changes: new Map([[AuditLogChangeKeys.COMMUNICATION_DISABLED_UNTIL, {newValue: new Date(end).toISOString()}]]),
  }));
  const paginator = await command.run(context);
  assert.doesNotMatch(JSON.stringify(paginator.onPage(1)), /private reason/);
  const button = paginator.components.components.at(-1).components[0];
  const respond = (type, data) => ({type, data});
  const click = () => button.run({...context, respond});
  assert.equal((await button.run({...context, userId: 'someone else', respond})).data, undefined);
  context.member.canViewAuditLogs = false;
  assert.equal((await click()).data, undefined);
  context.member.canViewAuditLogs = true;
  const {type, data} = await click();
  assert.equal(type, InteractionCallbackTypes.CHANNEL_MESSAGE_WITH_SOURCE);
  assert.equal(data.flags, MessageFlags.EPHEMERAL);
  assert.deepEqual(data.allowedMentions.parse, []);
  assert.match(data.content, /private reason/);
  assert.doesNotMatch(data.content, /stale reason/);
});

test('the bot audit format keeps the moderator and reason when dates are long', async t => {
  const context = setup(t, [until]);
  context.me.id = 'bot';
  context.rest.fetchGuildAuditLogs = async () => [{
    targetId: '1', userId: 'bot', createdAtUnix: Date.now() - 1000,
    reason: ['Moderator: Alex (123)', 'Date: ' + 'x'.repeat(80), 'Duration: ' + 'x'.repeat(80), 'Reason: spam'].join('\n'),
    changes: new Map([[AuditLogChangeKeys.COMMUNICATION_DISABLED_UNTIL, {newValue: new Date(until).toISOString()}]]),
  }];
  const paginator = await command.run(context);
  const button = paginator.components.components.at(-1).components[0];
  const reply = await button.run({...context, respond: (_, data) => data});
  assert.match(reply.content, /Alex .*Reason: spam/);
});

test('the audit button keeps its row when a page has no matching audit entry', async t => {
  const context = setup(t, Array(MUTES_PER_PAGE + 1).fill(until));
  context.rest.fetchGuildAuditLogs = async () => [{
    targetId: '1', userId: '2', createdAtUnix: Date.now() - 1000,
    changes: new Map([[AuditLogChangeKeys.COMMUNICATION_DISABLED_UNTIL, {newValue: new Date(until).toISOString()}]]),
  }];
  const paginator = await command.run(context);
  const rows = paginator.components.components;
  paginator.page = 2;
  const next = paginator.components.components;
  assert.equal(next.length, rows.length);
  assert.ok(!rows.at(-1).components[0].disabled);
  assert.equal(next.at(-1).components[0].disabled, true);
});

test('the serialized single-page list keeps audit reasons private in Components V2, text and legacy embeds', async t => {
  const { Structures } = require('detritus-client');
  const settings = require('../lib/stores/usersettings').default;
  const {UserSettingsResponseDisplayTypes: displays} = require('../lib/constants');
  const context = setup(t, [until]);
  const audit = new Structures.AuditLog({}, {
    id: '1440000000000000000', target_id: '1', user_id: '2', reason: 'moderator only',
    changes: [{key: 'communication_disabled_until', new_value: new Date(until).toISOString()}],
  });
  context.rest.fetchGuildAuditLogs = async () => [audit];
  let mode;
  t.mock.method(settings, 'getOrFetchByDiscordId', async () => ({response_display: mode}));
  for (mode of [displays.DEFAULT, displays.NO_EMBED, displays.LEGACY]) {
    const paginator = await command.run(context);
    const message = await paginator.getPageMessage(1);
    const wire = JSON.stringify(message);
    assert.match(wire, /Active timeouts/);
    assert.match(wire, /View Audit Log/i);
    assert.match(wire, /<@1>/);
    assert.doesNotMatch(wire, /moderator only/);
    assert.deepEqual(message.allowedMentions.parse, []);
    assert.doesNotMatch(JSON.stringify(await paginator.getPageMessage(1, false)), /View Audit Log/i);
  }
});
