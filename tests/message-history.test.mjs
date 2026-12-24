import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {Collections, Command, Interaction} = require('detritus-client');
const {Snowflake} = require('detritus-client/lib/utils');
const {COMMAND_EDIT_DURATION} = require('../lib/constants');
const {parse, PrivateVariables} = require('../lib/utils/tags');
const {lastMediaUrl, lastTagDirectoryId, lastUrl} = require('../lib/utils/defaultparameters');
const {mediaUrls} = require('../lib/utils/parameters');
const wordcloud = require('../lib/utils/formatter/commands/media.i.create.wordcloud.channel');

// Adjacent ids in one millisecond, so rounding either one to a Number loses the order.
const timestamp = Date.now();
const id = sequence => Snowflake.generate({timestamp, sequence}).id;
const author = {id: id(1)};
const channelId = id(2);
const message = (sequence, fields) => ({
  id: id(sequence), author, channelId, content: 'line ' + sequence,
  attachments: new Map(), embeds: new Map(), stickerItems: new Map(), messageSnapshots: new Map(), ...fields,
});

function setup(t, history = [], commandFields = {}) {
  const messages = new Collections.Messages({});
  t.after(() => messages.clear());
  const channel = {
    id: channelId, isText: true, canReadHistory: true,
    get messages() { return messages.getChannelMessages(this.id); },
  };
  const requests = [];
  const rest = {
    async fetchMessages(channelId, {before, limit}) {
      requests.push({channelId, before, limit});
      const page = new Collections.BaseCollection();
      for (const item of history) {
        if (item.channelId === channelId && (!before || BigInt(item.id) < BigInt(before))) page.set(item.id, item);
        if (page.size === limit) break;
      }
      return page;
    },
  };
  const client = {messages, channels: new Map([[channelId, channel]]), rest};
  const command = message(200, {client, channel, isEdited: true, content: '.tag previous', ...commandFields});
  messages.insert(command);
  const context = new Command.Context(command, null, {});
  const cache = (...items) => items.forEach(item => messages.insert(item));
  return {context, cache, requests, channel};
}

async function tag(context, source) {
  return (await parse(context, source, '', {[PrivateVariables.DEADLINE]: Date.now() + 5000})).text;
}

test('edited tags count back from the original post even after a reply and an older edit', async t => {
  const {context, cache, requests} = setup(t);
  cache(message(199), message(198), message(201, {fromMe: true}), message(202));
  assert.equal(await tag(context, '{messagecontent:{messagelastid}}'), 'line 199');
  assert.equal(await tag(context, '{messagelastid:1}'), id(198));
  assert.equal(await tag(context, '{messagelastid:0|' + channelId + '}'), id(199));
  assert.deepEqual(requests, []);
});

test('history starts before the command with only newer messages cached, including in DMs', async t => {
  const {context, cache, requests} = setup(t, [message(202), message(201), message(200), message(199)]);
  cache(message(201));
  assert.equal(await tag(context, '{messagelastid}'), id(199));
  context.message.channel = null;
  context.message.inDm = true;
  assert.equal(await tag(context, '{messagelastid}'), id(199));
  assert.deepEqual(requests, Array(2).fill({channelId, before: id(200), limit: 1}));
});

test('a retained bot reply cannot hide an expired message just above the command', async t => {
  t.mock.timers.enable({apis: ['Date'], now: timestamp + COMMAND_EDIT_DURATION + 1});
  const commandId = Snowflake.generate({timestamp: timestamp + 1000}).id;
  const {context, cache, requests} = setup(t, [message(199), message(198)], {id: commandId});
  cache(message(198, {fromMe: true}));
  assert.equal(await tag(context, '{messagelastid}'), id(199));
  assert.deepEqual(requests, [{channelId, before: commandId, limit: 1}]);
});

test('no earlier messages leaves indexed and random lookups empty', async t => {
  const {context, cache} = setup(t, [message(201), message(200)]);
  cache(message(201));
  assert.equal(await tag(context, '{messagelastid}/{randmessageid}'), '/');
});

test('indexed and random lookups page from the oldest eligible cached id', async t => {
  const {context, cache, requests} = setup(t, [message(197), message(196)]);
  cache(message(198), message(199, {interaction: {user: {id: id(3)}}, hasFlagEphemeral: true}), message(201));
  assert.equal(await tag(context, '{messagelastid:2}'), id(196));
  t.mock.method(Math, 'random', () => 0);
  assert.equal(await tag(context, '{messagelastid:random}'), id(198));
  assert.equal(await tag(context, '{randmessageid}'), id(198));
  assert.deepEqual(requests, [2, 99, 99].map(limit => ({channelId, before: id(198), limit})));
  await assert.rejects(tag(context, '{messagelastid:100}'), /99/);
});

test('slash tags and explicitly different channels still use their latest message', async t => {
  const {context, cache, channel} = setup(t);
  const other = Object.create(channel);
  other.id = id(4);
  context.channels.set(other.id, other);
  cache(message(201), message(202, {channelId: other.id}));
  const slash = new Interaction.InteractionContext({}, {client: context.client, channel, channelId, userId: author.id});
  assert.equal(await tag(slash, '{messagelastid}'), id(201));
  assert.equal(await tag(context, '{messagelastid:0|' + other.id + '}'), id(202));
  other.canReadHistory = false;
  await assert.rejects(tag(context, '{messagelastid:0|' + other.id + '}'), /history/i);
});

test('newer private results cannot jump ahead of an edited media, URL or directory command', async t => {
  const {context, cache} = setup(t);
  const link = n => 'https://notsobot.com/tags/directory/' + id(n);
  const image = n => 'https://example.org/' + n + '.png';
  const media = n => message(n, {content: link(n), attachments: new Map([['file', {proxyUrl: image(n)}]])});
  cache(media(199), media(198), {...media(201), interaction: {user: author}, hasFlagEphemeral: true});
  assert.equal(await lastMediaUrl()(context), image(199));
  assert.equal(await lastUrl(context), link(199));
  assert.equal(lastTagDirectoryId(context), id(199));
  assert.deepEqual(await mediaUrls({minAmount: 2})('', context), [image(199), image(198)]);
});

test('word clouds walk backwards in chat order and keep the reply and -before starting points', async t => {
  const {context, cache, channel, requests} = setup(t, [message(199), message(198), message(197)]);
  cache(message(199), message(201), message(198));
  assert.deepEqual(await wordcloud.fetchMessages(context, {channel, max: 3}), ['line 199', 'line 198', 'line 197']);
  assert.deepEqual(requests, [{channelId, before: id(198), limit: 100}]);
  context.message.messageReference = {channelId, messageId: id(198)};
  assert.deepEqual(await wordcloud.fetchMessages(context, {channel, max: 1}), ['line 198']);
  assert.deepEqual(await wordcloud.fetchMessages(context, {channel, max: 1, before: id(198)}), ['line 197']);
});
