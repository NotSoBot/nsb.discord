import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { InteractionCommandClient } = require('detritus-client');
const { Client } = require('detritus-client-rest');
const Prefix = require('../lib/commands/prefixed/media.av/audio.vocoder').default;
const Slash = require('../lib/commands/interactions/slash/media-av-pitch/vocoder').MediaAVAudioVocoderCommand;
const formatter = require('../lib/utils/formatter/commands/media.av.manipulation.audio.vocoder');
const { MediascriptChain } = require('../lib/utils/formatter/mediascript');

const urls = ['https://example.org/voice.mp3', 'https://example.org/song.mp3'];
const client = {rest: {raw: new Client(), request: async options => options}};
const context = {client, metadata: {}, channelId: '1', inDm: true, maxAttachmentSize: 10000000};
const command = new Prefix({});

async function prefix(flags) {
  const {errors, parsed} = await command.getArgs({prefix: '.', content: urls.join(' ') + flags}, context);
  assert.deepEqual(errors, {});
  assert.equal(command.onBeforeRun(context, parsed), true);
  return parsed;
}

test('vocoder prefix, slash, REST and MediaScript agree on the two inputs and Audacity controls', async () => {
  const args = await prefix(' -engine audacity -b 32 -distance 8.5 -track 0 -noise 14 -radar 85 -radar-freq 80.5 -side right');
  const slash = new Slash();
  const values = {
    urls: urls.join(' '), engine: 'audacity', bands: 32, distance: 8.5, track: 0, noise: 14, radar: 85,
    'radar-freq': 80.5, side: 'right',
  };
  const definitions = new Map(slash.options.map(option => [option.name, option]));
  const options = new Map(Object.entries(values).map(([k, value]) => [k, {value, type: definitions.get(k).type}]));
  const [parsed, errors] = await InteractionCommandClient.prototype.parseArgsFromOptions(context, definitions, options);
  assert.equal(errors, null);
  assert.deepEqual(parsed, args);
  const {body, route} = await formatter.createJob(context, args);
  assert.equal(route.path, '/media/av/manipulation/audio/vocoder');
  assert.deepEqual(JSON.parse(JSON.stringify(body)), {
    urls, safe: true, max_file_size: context.maxAttachmentSize, engine: 'audacity', bands: 32, distance: 8.5,
    track: 0, noise: 14, radar: 85, radar_freq: 80.5, side: 'right',
  });
  const chain = new MediascriptChain(urls[0]);
  assert.equal(formatter.createMediascript(args, chain),
    'vocoder media1 media2 engine="audacity" bands=32 distance=8.5 track=0 noise=14 radar=85 radar_freq=80.5 side="right"');
  assert.equal(chain.lines[1], 'load "https://example.org/song.mp3" media2');
});

test('vocoder leaves engine-specific defaults to the API', async () => {
  assert.deepEqual(await prefix(''), {urls});
  assert.deepEqual(await prefix(' -bands 512'), {urls, bands: 512});
  assert.deepEqual(await prefix(' -e Audacity'), {urls, engine: 'audacity'});
  assert.deepEqual(await prefix(' -e audacity -radarfreq 15'), {urls, engine: 'audacity', radarFreq: 15});
});
