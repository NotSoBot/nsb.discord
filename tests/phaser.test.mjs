import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {InteractionCommandClient} = require('detritus-client');
const {Client} = require('detritus-client-rest');
const {NotSoInteractionClient} = require('../lib/interactioncommandclient');
const {MediascriptChain} = require('../lib/utils/formatter/mediascript');
const effect = require('../lib/utils/formatter/commands/media.av.manipulation.audio.phaser');
const group = new (require('../lib/commands/interactions/slash/media-av-effect').default)();
const prefix = new (require('../lib/commands/prefixed/media.av/audio.phaser').default)({});
const slash = group.options.find(s => s.name === 'phaser');
const defs = new Map(slash.options.map(o => [o.name, o]));
const url = 'https://example.org/sample.mp4';
const client = {rest: {raw: new Client(), request: async options => options}};
const ctx = {client, metadata: {}, channelId: '1', inDm: true, maxAttachmentSize: 10000000};

async function parseSlash(values) {
  const options = new Map(Object.entries(values).map(([key, value]) => [key, {type: defs.get(key).type, value}]));
  const context = {...ctx, options: new Map([['phaser', {options}]])};
  const [args, error] = await InteractionCommandClient.prototype.parseArgsFromOptions(context, defs, options);
  assert.equal(error, null);
  return args;
}

test('phaser fits the effect group and exposes all seven numbered presets without a file', async () => {
  const scope = {commands: [group]};
  assert.deepEqual(NotSoInteractionClient.prototype.getOversizedCommands.call(scope), []);
  assert.deepEqual(NotSoInteractionClient.prototype.getDuplicateOptionNames.call(scope), []);
  assert.equal(prefix.name, 'audio phaser');
  assert.deepEqual(prefix.aliases, ['a phaser', 'phaser']);
  assert.equal(prefix.metadata.id, slash.metadata.id);
  assert.equal(prefix.metadata.id, 'media.av.manipulation.audio.phaser');
  const {errors, parsed} = await prefix.getArgs({prefix: '.', content: '-list'}, ctx);
  assert.deepEqual(errors, {});
  assert.equal(prefix.onBeforeRun(ctx, parsed), true);
  const args = await parseSlash({list: true});
  assert.equal(slash.onBeforeRun(ctx, args), true);
  assert.equal(effect.createMediascript(args, new MediascriptChain(url)), null);
  const {choices} = await defs.get('preset').onAutoComplete({value: '', respond: x => x});
  assert.deepEqual(choices.map(x => x.name), [
    '0 · Classic Phaser', '1 · Ramp', '2 · Sawtooth', '3 · Square', '4 · 16 Segments', '5 · Excited', '6 · 1 minute',
  ]);
  assert.deepEqual(choices.map(x => x.value), ['0', '1', '2', '3', '4', '5', '6']);
});

test('phaser prefix, slash and pipes preserve preset defaults, zeroes and explicit overrides', async () => {
  for (const [flags, settings, line] of [
    ['', {}, ''],
    [' -p 3', {preset: '3'}, ' preset="3"'],
    [' -p Square -nosync -mix 0', {preset: 'Square', nosync: true, mix: 0}, ' preset="Square" nosync=true mix=0'],
    [' -preset "16 Segments" -rate 1.5 -period 0.8 -bpm 135 -sync -feedback 0 -mix 7 -stages 12 -fscale 4400 -gain -3',
      {preset: '16 Segments', rate: 1.5, period: 0.8, bpm: 135, sync: true, feedback: 0, mix: 7, stages: 12, fscale: 4400, gain: -3},
      ' preset="16 Segments" rate=1.5 period=0.8 bpm=135 sync=true feedback=0 mix=7 stages=12 fscale=4400 gain=-3'],
  ]) {
    const {parsed, errors} = await prefix.getArgs({prefix: '.', content: url + flags}, ctx);
    assert.deepEqual(errors, {});
    for (const args of [parsed, await parseSlash({url, ...settings})]) {
      const {route, query} = await effect.createJob(ctx, args);
      assert.equal(route.method, 'POST');
      assert.equal(route.path, '/media/av/manipulation/audio/phaser');
      assert.deepEqual(JSON.parse(JSON.stringify(query)), {url, safe: true, max_file_size: 10000000, ...settings});
      assert.equal(effect.createMediascript(args, new MediascriptChain(url)), 'audiophaser media1' + line);
    }
  }
  const off = await parseSlash({url, preset: '3', sync: false});
  assert.equal(effect.createMediascript(off, new MediascriptChain(url)), 'audiophaser media1 preset="3" sync=false');
});

test('phaser rejects fractional stage counts and malformed prefix numbers', async () => {
  for (const [name, value] of [['stages', '1.5'], ['stages', '65'], ['mix', '7x'], ['period', 'Infinity']]) {
    const {errors} = await prefix.getArgs({prefix: '.', content: url + ' -' + name + ' ' + value}, ctx);
    assert.deepEqual(Object.keys(errors), [name]);
  }
});

test('production loader routes phaser aliases and leaves the media and switches to the parser', async () => {
  const {ClusterClient} = require('detritus-client');
  const {NotSoCommandClient} = require('../lib/commandclient');
  const commands = new NotSoCommandClient(new ClusterClient('offline'), {prefix: '.', mentionsEnabled: true});
  const filepath = require.resolve('../lib/commands/prefixed/media.av/audio.phaser');
  const errors = {};
  commands.addImported([{filepath, imported: require(filepath).default}], errors);
  assert.deepEqual(errors, {});
  for (const name of ['audio phaser', 'a phaser', 'phaser']) {
    const attrs = {prefix: '.', content: name + ' ' + url + ' -p 0 -mix 0'};
    const command = await commands.getCommand(attrs);
    assert.equal(command.metadata.id, effect.COMMAND_ID);
    const {parsed, errors} = await command.getArgs(attrs, ctx);
    assert.deepEqual(errors, {});
    assert.equal(parsed.url, url);
    assert.equal(parsed.preset, '0');
    assert.equal(parsed.mix, 0);
  }
});
