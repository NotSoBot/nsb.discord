import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { Collections } = require('detritus-client');
const { COMMAND_EDIT_DURATION, GuildLoggerTypes } = require('../lib/constants');
const { trimMessageCache, default: listener } = require('../lib/listeners/messagecache');
const communities = require('../lib/stores/communitysettings').default;

function setup(t) {
  t.mock.timers.enable({apis: ['Date', 'setInterval'], now: 1000});
  const messages = new Collections.Messages({}, {expire: 6 * 60 * 60 * 1000});
  const shard = {messages};
  const cluster = {shards: new Map([[0, shard]])};
  t.after(() => {
    listener.stop(cluster);
    communities.clear();
    communities.lastKnown.clear();
    messages.clear();
  });
  const configure = (guild, ...types) => {
    communities.insert({id: 'community-' + guild, discordGuildId: guild, loggers: types.map(type => ({type}))});
  };
  const add = (id, guildId, fromMe = false) => messages.insert({id, guildId, channelId: 'room-' + id, fromMe});
  return {messages, shard, cluster, configure, add};
}

test('ordinary chat expires after the edit window without dropping logger history or bot replies', t => {
  const {messages, shard, configure, add} = setup(t);
  configure('plain');
  configure('voice', GuildLoggerTypes.VOICE);
  configure('logged', GuildLoggerTypes.MESSAGES);
  add('chat', 'plain');
  add('dm', null);
  add('reply', 'plain', true);
  add('other', 'voice');
  add('keep', 'logged');
  add('cold', 'unknown');
  add('active', 'plain');
  t.mock.timers.tick(COMMAND_EDIT_DURATION);
  assert.equal(trimMessageCache(shard), 0);
  messages.get('active');
  t.mock.timers.tick(1);
  assert.equal(trimMessageCache(shard), 3);
  assert.deepEqual([...messages.keys()], ['reply', 'keep', 'cold', 'active']);
  assert.equal(messages.getChannelMessages('room-chat').size, 0);
  assert.equal(messages.deleteGuild('voice').length, 0);
  assert.equal(communities.discordServerIds.lastUsed.get('logged'), 1000);
  assert.equal(messages.lastUsed.get('keep'), 1000);

  // A settings update or a first successful settings read takes effect on the next pass.
  configure('unknown');
  configure('logged');
  assert.equal(trimMessageCache(shard), 2);
  assert.deepEqual([...messages.keys()], ['reply', 'active']);
  t.mock.timers.tick(6 * 60 * 60 * 1000);
  messages.sweep();
  assert.equal(messages.size, 0);
});

test('refresh stops the old timer and sweeps the current shards in rotation', t => {
  const {messages, cluster, configure, add} = setup(t);
  configure('plain');
  add('chat', 'plain');
  t.mock.timers.tick(COMMAND_EDIT_DURATION + 1);
  cluster.shards.set(1, {messages: new Collections.Messages({}, {expire: 3600000})});
  listener.connect(cluster);
  listener.connect(cluster);
  const tick = t.mock.method(messages, 'delete');
  t.mock.timers.tick(5000);
  assert.equal(tick.mock.callCount(), 1);
  listener.stop(cluster);
  add('after-stop', 'plain');
  t.mock.timers.tick(COMMAND_EDIT_DURATION + 10000);
  assert.equal(messages.has('after-stop'), true);
});
