import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { MessageReferenceTypes } = require('detritus-client/lib/constants');
const api = require('../lib/api/banappeals');
const { isAppealReply, parseAppealable, handleAppeal, startAppeal } = require('../lib/utils/banappeals');
const { DiscordGuildSettingsChild } = require('../lib/api/structures/communitysettings');


function reply(extra = {}) {
  const message = {channelId: '5', author: {id: 'bot'}, content: '**Ban appeal · Club**'};
  return {author: {id: 'member'}, channelId: '5', isReply: true, messageReference: {message, messageId: '6'}, ...extra};
}

test('only direct replies to our own appeal prompt qualify, not forwards, other DMs or server messages', () => {
  assert.equal(isAppealReply(reply(), 'bot'), true);
  for (const changes of [{guildId: '1'}, {webhookId: '2'}, {channelId: '6'}, {isReply: false}, {author: {bot: true}},
    {channel: {isDmGroup: true}}, {messageReference: null}, {messageReference: {...reply().messageReference, type: MessageReferenceTypes.FORWARD}}]) {
    assert.equal(isAppealReply(reply(changes), 'bot'), false);
  }
  const other = reply();
  other.messageReference.message.content = 'AI response';
  assert.equal(isAppealReply(other, 'bot'), false);
  assert.equal(isAppealReply(reply(), 'different'), false);
});

test('an explicit false survives argument parsing and the guild setting reaches the gateway', () => {
  assert.equal(parseAppealable('false'), false);
  assert.equal(parseAppealable('TRUE'), true);
  assert.throws(() => parseAppealable('sometimes'));
  const settings = new DiscordGuildSettingsChild({ban_appeals_enabled: true, ban_appeals_decay: true});
  assert.equal(settings.banAppealsEnabled, true);
  assert.equal(settings.banAppealsDecay, true);
});

test('staff actions require the thread and Ban Members even for a bot owner', async t => {
  const post = t.mock.method(api, 'postAppeal', async () => ({status: 'closed_no_dm'}));
  const ctx = {userId: '3', guildId: '4', channelId: '5', member: {canBanMembers: true}, channel: {isGuildThread: true}};
  await handleAppeal({...ctx, member: {isClientOwner: true}}, 'approve', '');
  await handleAppeal({...ctx, channel: {}}, 'approve', '');
  await handleAppeal(ctx, 'reply', '');
  await handleAppeal(ctx, 'deny', 'x'.repeat(1801));
  assert.equal(post.mock.callCount(), 0);
  assert.match(await handleAppeal(ctx, 'approve', 'ok'), /unbanned.*couldn’t DM/);
  assert.deepEqual(post.mock.calls[0].arguments[1], {kind: 'action', action: 'approve', text: 'ok',
    guild_id: '4', thread_id: '5', moderator_id: '3'});
});

test('a start only uses the caller and an explicit Discord guild ID', async t => {
  const post = t.mock.method(api, 'postAppeal', async () => ({status: 'waiting', opens_at: 12345}));
  await startAppeal({userId: '1'}, 'not a guild');
  assert.equal(post.mock.callCount(), 0);
  assert.match(await startAppeal({userId: '1'}, '300505364032389122'), /12345/);
  assert.deepEqual(post.mock.calls[0].arguments[1], {kind: 'start', guild_id: '300505364032389122', user_id: '1'});
});

test('real flag parser preserves false, supports durations and leaves defaults unset', async () => {
  const Ban = require('../lib/commands/prefixed/moderation/ban').default;
  const parser = new Ban({}).argParser;
  assert.deepEqual((await parser.parse({content: '-appealable false -appealwait 14 days', prefix: '.'}, {})).parsed,
    {appealable: false, appealwait: 14 * 86400});
  assert.deepEqual((await parser.parse({content: '-clean 2h', prefix: '.'}, {})).parsed, {clean: 7200});
});

test('the user-installed bot can start appeals and the moderation command keeps Ban Members', () => {
  const { ApplicationIntegrationTypes, InteractionContextTypes, Permissions } = require('detritus-client/lib/constants');
  const Bot = require('../lib/commands/interactions/slash/bot').default;
  const Moderation = require('../lib/commands/interactions/slash/moderation').default;
  const bot = new Bot();
  assert.ok(bot.contexts.includes(InteractionContextTypes.BOT_DM));
  assert.ok(bot.integrationTypes.includes(ApplicationIntegrationTypes.USER_INSTALL));
  assert.ok(bot.options.find(x => x.name === 'appeal').triggerLoadingAsEphemeral);
  const staff = new Moderation().options.find(x => x.name === 'appeal');
  assert.deepEqual(staff.permissions, [Permissions.BAN_MEMBERS]);
  assert.equal(staff.permissionsIgnoreClientOwner, false);
});

test('listener relays only selected text, using the sender and exact prompt ID', async t => {
  const { ClientEvents } = require('detritus-client/lib/constants');
  const listener = require('../lib/listeners/banappeals').default;
  const hooks = new Map();
  listener.create({subscribe: (name, fn) => hooks.set(name, fn)});
  const post = t.mock.method(api, 'postAppeal', async () => ({status: 'submitted'}));
  const send = t.mock.fn(async () => {});
  const fire = extra => hooks.get(ClientEvents.MESSAGE_CREATE)({
    message: reply({id: '7', content: 'Please review', attachments: new Map(), reply: send, ...extra}), shard: {userId: 'bot'},
  });
  await fire({isReply: false});
  await fire({attachments: new Map([['1', {}]])});
  await fire({content: '   '});
  assert.equal(post.mock.callCount(), 0);
  await fire({});
  assert.deepEqual(post.mock.calls[0].arguments[1], {
    kind: 'message', user_id: 'member', message_id: '7', reply_to: '6', text: 'Please review',
  });
  assert.match(send.mock.calls.at(-1).arguments[0], /submitted/);
});
