import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { Command, InteractionCommandClient } = require('detritus-client');
const { Client } = require('detritus-client-rest');
const { NotSoInteractionClient } = require('../lib/interactioncommandclient');
const Group = require('../lib/commands/interactions/slash/media-av-pitch').default;
const { MediascriptChain } = require('../lib/utils/formatter/mediascript');

const group = new Group();
const urls = ['https://example.org/voice.mp3', 'https://example.org/music.mp3'];
const client = {rest: {raw: new Client(), request: async options => options}};
const context = {client, metadata: {}, channelId: '1', inDm: true, maxAttachmentSize: 10000000};

test('pitch options fit the group and keep their distinct names', () => {
  const scope = {commands:[group]};
  assert.deepEqual(NotSoInteractionClient.prototype.getOversizedCommands.call(scope), []);
  assert.deepEqual(NotSoInteractionClient.prototype.getDuplicateOptionNames.call(scope), []);
});

for (const engine of ['4orm', 'orangevocoder', 'vocodex']) {
  test(engine + ' agrees across prefix, slash, job and pipe for one and two media', async () => {
    const Prefix = require('../lib/commands/prefixed/media.av/audio.' + engine).default;
    const prefix = new Prefix({});
    const slash = group.options.find(o => o.name === engine);
    assert.equal(prefix.name, engine);
    assert.deepEqual(prefix.aliases, ['audio ' + engine, 'a ' + engine]);
    assert.equal(slash.metadata.id, 'media.av.manipulation.audio.' + engine);
    assert.equal(prefix.metadata.id, slash.metadata.id);
    assert.deepEqual(prefix.metadata.credits, [{id: '1260003107681730642', name: 'supersoup'}]);
    assert.deepEqual(slash.metadata.credits, prefix.metadata.credits);
    const defs = new Map(slash.options.map(o => [o.name, o]));
    const settings = engine === '4orm' ? {preset:'17'} : {preset:engine === 'vocodex' ? 'Power' : 'Robot Voice', notes:'C3,E3,G3'};
    for (const [files, flags, params] of [
      [urls.slice(0,1), '', {}],
      [urls.slice(0,1), engine === '4orm' ? ' -e 17' : ' -preset ' + settings.preset + ' -n C3,E3,G3', settings],
      [urls, ' -p ' + (engine === '4orm' ? 31 : 0), {preset: engine === '4orm' ? '31' : '0'}],
    ]) {
      const values = {urls:files.join(' '), ...params};
      const {errors,parsed} = await prefix.getArgs({prefix:'.', content:values.urls + flags}, context);
      assert.deepEqual(errors, {});
      assert.deepEqual(parsed, {urls:files, ...params});
      assert.equal(prefix.onBeforeRun(context, parsed), true);
      const options = new Map(Object.entries(values).map(([k,value]) => [k, {value, type:defs.get(k).type}]));
      const [args, err] = await InteractionCommandClient.prototype.parseArgsFromOptions(context, defs, options);
      assert.equal(err,null);
      assert.deepEqual(args,parsed);
      const {route,body} = await prefix.effect.createJob(context, args);
      assert.equal(route.path, '/media/av/manipulation/audio/voice-effect');
      assert.deepEqual(JSON.parse(JSON.stringify(body)), {urls:files, engine, ...params, safe:true, max_file_size:10000000});
      const chain = new MediascriptChain(files[0]);
      assert.equal(prefix.effect.createMediascript(args,chain), engine + ' media1' +
        (params.preset ? ' preset="' + params.preset + '"' : '') + (params.notes ? ' notes="C3,E3,G3"' : '') +
        (files.length === 2 ? ' carrier="media2"' : ''));
      assert.equal(chain.lines.length, files.length);
    }
  });
}

test('voice effect help examples send the voice before the carrier for both URLs and attachments', async () => {
  const samples = ['https://cdn.nsb.gg/assets/samples/voice.mp3', 'https://cdn.nsb.gg/assets/samples/music.mp3'];
  const attachments = new Map(samples.map((url, id) => [String(id), {
    url, proxyUrl: url, filename: url.split('/').pop(), contentType: 'audio/mpeg', isAudio: true,
  }]));
  const attached = new Command.Context({client, attachments, messageSnapshots: new Map()}, false, {});
  attached.metadata = {};
  for (const engine of ['4orm', 'orangevocoder', 'vocodex']) {
    const cmd = new (require('../lib/commands/prefixed/media.av/audio.' + engine).default)({});
    const [links, files] = cmd.metadata.examples;
    for (const [example, ctx] of [[links, context], [files, attached]]) {
      const [name, ...args] = example.split(' ');
      assert.equal(name, engine);
      const {parsed, errors} = await cmd.getArgs({prefix: '.', content: args.join(' ')}, ctx);
      assert.deepEqual(errors, {});
      const {body} = await cmd.effect.createJob(context, parsed);
      assert.deepEqual(body.urls, samples);
      assert.equal(body.preset, engine === '4orm' ? '31' : undefined);
      assert.equal(body.carrier_gain, engine !== '4orm' && ctx === attached ? 0.5 : undefined);
    }
  }
});

test('all three vocoders pass through external carrier gain including zero', async () => {
  for (const engine of ['orangevocoder', 'vocodex', 'vocoder']) {
    const cmd = new (require('../lib/commands/prefixed/media.av/audio.' + engine).default)({});
    const formatter = cmd.effect || require('../lib/utils/formatter/commands/media.av.manipulation.audio.vocoder');
    const defs = new Map(group.options.find(o => o.name === engine).options.map(o => [o.name, o]));
    for (const gain of [0, 0.5, 8]) {
      const {parsed, errors} = await cmd.getArgs({prefix: '.', content: urls.join(' ') + ' -carrier-gain ' + gain}, context);
      assert.deepEqual(errors, {});
      assert.deepEqual(parsed, {urls, gain});
      const options = new Map([['urls', {type: defs.get('urls').type, value: urls.join(' ')}], ['gain', {type: defs.get('gain').type, value: gain}]]);
      const [slash, err] = await InteractionCommandClient.prototype.parseArgsFromOptions(context, defs, options);
      assert.equal(err, null);
      assert.deepEqual(slash, parsed);
      assert.equal((await formatter.createJob(context, parsed)).body.carrier_gain, gain);
      assert.ok(formatter.createMediascript(parsed, new MediascriptChain(urls[0])).includes('carrier_gain=' + gain));
    }
  }
});

test('PNG and JPEG commands share the glitch settings and preserve the chosen algorithm in pipes', async () => {
  const commands = require('../lib/utils/formatter/commands');
  const image = 'https://example.org/test.png';
  const glitch = new (require('../lib/commands/interactions/slash/media-iv-glitch').default)();
  assert.deepEqual(NotSoInteractionClient.prototype.getOversizedCommands.call({commands: [glitch]}), []);
  for (const [name, flag, png] of [['glitch', '', false], ['glitch', ' -png', true], ['glitch.png', '', true]]) {
    const cmd = new (require('../lib/commands/prefixed/media.iv/' + name).default)({});
    const fmt = name === 'glitch' ? commands.MediaIVManipulationGlitch : commands.MediaIVManipulationGlitchPNG;
    const {parsed, errors} = await cmd.getArgs({prefix: '.', content: image + flag + ' -a 50 -i 12 -s 68 -nt'}, context);
    assert.deepEqual(errors, {});
    const slash = glitch.options.find(o => o.name === (name === 'glitch' ? 'glitch' : 'png'));
    assert.equal(slash.metadata.id, cmd.metadata.id);
    const defs = new Map(slash.options.map(o => [o.name, o]));
    const options = new Map(Object.entries({url: image, amount: 50, iterations: 12, seed: 68, notransparency: true, ...(flag ? {png: true} : {})})
      .map(([key, value]) => [key, {type: defs.get(key).type, value}]));
    const [args, err] = await InteractionCommandClient.prototype.parseArgsFromOptions(context, defs, options);
    assert.equal(err, null);
    assert.deepEqual({png: false, ...args}, {png: false, ...parsed});
    const req = await fmt.createJob(context, parsed);
    assert.equal(req.route.path, '/media/iv/manipulation/glitch');
    assert.equal(!!req.query.png, png);
    assert.equal(req.query.keep_transparency, false);
    assert.equal(req.query.seed, 68);
    assert.equal(fmt.createMediascript(parsed, new MediascriptChain(image)).split(' ')[0], png ? 'pngglitch' : 'glitch');
  }
});

test('the production loader registers both glitch commands and routes every alias', async () => {
  const {ClusterClient} = require('detritus-client');
  const {NotSoCommandClient} = require('../lib/commandclient');
  const commands = new NotSoCommandClient(new ClusterClient('offline'), {prefix: '.', mentionsEnabled: true});
  // addImported supplies its own options object as the second constructor argument.
  const files = ['glitch', 'glitch.png', 'glitch.gif', 'audio.vocoder', 'audio.vocoder.chord'].map(name => {
    const folder = name.startsWith('glitch') ? 'media.iv' : 'media.av';
    const filepath = require.resolve('../lib/commands/prefixed/' + folder + '/' + name);
    return {filepath, imported: require(filepath).default};
  });
  const errors = {};
  commands.addImported(files, errors);
  assert.deepEqual(errors, {});
  for (const [id, names] of [
    ['media.iv.manipulation.glitch', ['glitch']],
    ['media.iv.manipulation.glitch.png', ['pngglitch', 'glitch png', 'glitchpng']],
    ['media.av.manipulation.audio.vocoder', ['vocoder', 'audio vocoder']],
    ['media.av.manipulation.audio.vocoder.chord', ['vocoderchord', 'chordvocoder', 'vocoder chord', 'audio vocoder chord']],
  ]) {
    for (const name of names) {
      const attrs = {prefix: '.', content: name + ' https://example.org/input'};
      assert.equal((await commands.getCommand(attrs)).metadata.id, id);
      assert.equal(attrs.content, 'https://example.org/input');
    }
  }
});

test('Discord accepts the locale keys in the glitch and pitch groups', () => {
  const allowed = new Set(Object.values(require('detritus-client/lib/constants').Locales));
  function check(option) {
    for (const key of ['name_localizations', 'description_localizations']) {
      for (const locale of Object.keys(option[key] || {})) {
        assert.ok(allowed.has(locale), option.name + ' ' + key + ' ' + locale);
      }
    }
    for (const child of [...option.options || [], ...option.choices || []]) check(child);
  }
  check(JSON.parse(JSON.stringify(group)));
  check(JSON.parse(JSON.stringify(new (require('../lib/commands/interactions/slash/media-iv-glitch').default)())));
});

test('4orm, Orange and Vocodex play typed melodies, URL scores and attachments independently of carrier audio', async () => {
  const voice = urls[0], midi = 'https://example.org/tune.MIDI?token=1';
  const melody = 'C4 E4 G4:2 r C4+E4+G4:2';
  const {Interaction} = require('detritus-client');
  for (const engine of ['4orm', 'orangevocoder', 'vocodex']) {
    const Prefix = require('../lib/commands/prefixed/media.av/audio.' + engine).default;
    const prefix = new Prefix({});
    const slash = group.options.find(o => o.name === engine);
    const defs = new Map(slash.options.map(o => [o.name, o]));
    assert.equal(defs.get('midi').type, 11);
    for (const [flags, values, body] of [
      [' -melody ' + melody + ' -bpm 140.5', {melody, bpm: 140.5}, {melody, bpm: 140.5}],
      [' -midi ' + midi, {'midi-url': midi}, {midi_url: midi}],
    ]) {
      const result = await prefix.getArgs({prefix: '.', content: voice + flags}, context);
      assert.deepEqual(result.errors, {});
      const options = new Map(Object.entries({urls: voice, ...values}).map(([name,value]) => [name,{value,type:defs.get(name).type}]));
      const [parsed,errors] = await InteractionCommandClient.prototype.parseArgsFromOptions(context, defs, options);
      assert.equal(errors, null);
      assert.deepEqual(parsed,result.parsed);
      const req = await prefix.effect.createJob(context, parsed);
      assert.deepEqual(JSON.parse(JSON.stringify(req.body)), {urls:[voice], safe:true, max_file_size:10000000, engine, ...body});
      const code = prefix.effect.createMediascript(parsed, new MediascriptChain(voice));
      assert.equal(code, values.melody ? engine + ' media1 melody="' + melody + '" bpm=140.5' : null);
    }
    const a = {id:'101', filename:'tune.MIDI', url:midi, contentType:'audio/midi'};
    const b = {id:'102', filename:'voice.mp3', url:voice, contentType:'audio/mpeg', proxyUrl:voice, isAudio:true};
    const attachments = new Map([[a.id,a],[b.id,b]]);
    const ctx = Object.create(Interaction.InteractionContext.prototype, {
      data:{value:{resolved:{attachments}}}, metadata:{value:{}}, client:{value:client},
    });
    const selectUrls = defs.get('urls').value;
    assert.deepEqual(await selectUrls('',ctx),[voice]);
    const received = async (_, args) => args;
    const picked = await slash.run.call({effect:{createMessage:received}},ctx,{urls:[voice],midi:a});
    assert.equal(picked.midiUrl,midi);
    const msg = {attachments, embeds:[], stickers:new Map()};
    const attached = await prefix.run.call({effect:{engine,createMessage:received}},{message:msg},{urls:[voice]});
    assert.deepEqual(attached,{urls:[voice],midiUrl:midi});
    const req = await prefix.effect.createJob(context,{urls:[midi,voice]});
    assert.deepEqual(req.body.urls,[voice]);
    assert.equal(req.body.midi_url,midi);
  }
  assert.ok(!group.options.find(o=>o.name==='4orm').options.some(o=>['notes','gain'].includes(o.name)));
});

test('Vocodex exposes 25 synth tones and independent switches on prefix, slash, job and pipe', async () => {
  const prefix = new (require('../lib/commands/prefixed/media.av/audio.vocodex').default)({});
  const defs = new Map(group.options.find(o => o.name === 'vocodex').options.map(o => [o.name,o]));
  const tones = JSON.parse(JSON.stringify(defs.get('tone'))).choices.map(c => c.value);
  assert.equal(tones.length, 25);
  assert.equal(new Set(tones).size, 25);
  for (const tone of tones) {
    const params = {preset: '0', tone, notes: 'C3,E3,G3', motion: true, chorus: true};
    const options = new Map(Object.entries({urls: urls[0], ...params})
      .map(([name,value]) => [name, {value, type: defs.get(name).type}]));
    const [slash, err] = await InteractionCommandClient.prototype.parseArgsFromOptions(context, defs, options);
    assert.equal(err, null);
    for (const label of [tone, '"' + tone + '"']) {
      const {errors, parsed} = await prefix.getArgs({
        prefix: '.', content: urls[0] + ' -p 0 -tone ' + label + ' -motion -n C3,E3,G3 -chorus',
      }, context);
      assert.deepEqual(errors, {});
      assert.deepEqual(parsed, slash);
    }
    const {body} = await prefix.effect.createJob(context, slash);
    assert.deepEqual(JSON.parse(JSON.stringify(body)), {urls: [urls[0]], engine: 'vocodex', ...params, safe: true, max_file_size: 10000000});
    assert.equal(prefix.effect.createMediascript(slash, new MediascriptChain(urls[0])),
      'vocodex media1 preset="0" notes="C3,E3,G3" tone="' + tone + '" motion=true chorus=true');
  }
  for (const key of ['motion','chorus']) {
    const {parsed} = await prefix.getArgs({prefix: '.', content: urls[0] + ' -' + key}, context);
    assert.deepEqual(parsed, {urls: [urls[0]], [key]: true});
  }
  for (const engine of ['4orm','orangevocoder']) {
    assert.ok(!group.options.find(o => o.name === engine).options.some(o => ['tone','motion','chorus'].includes(o.name)));
  }
});
