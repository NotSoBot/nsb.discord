import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {Command, Interaction, Structures} = require('detritus-client');
const {getTranslatorForLanguage} = require('../lib/utils/i18n');
const {createQuoteOptions} = require('../lib/utils/formatter/commands/fun.quote');
const raw = require('../lib/api/raw');
const users = require('../lib/stores/users').default;
const settings = require('../lib/stores/usersettings').default;
const translator = getTranslatorForLanguage('en');
const user = {id: '112233445566778899', name: 'Alex', username: 'Alex', avatarUrlFormat: () => 'https://cdn.discordapp.com/embed/avatars/1.png'};
const author = {...user, id: '123456789012345678', bot: true, hasVerifiedBot: true, name: 'NotSoBot'};
const message = fields => ({
  createdAtUnix: 1797769200000, channelId: '23', id: '45', attachments: [], embeds: [], components: [],
  author, content: '', mentions: new Map(), ...fields,
});
const context = {userId: user.id, users: new Map([[user.id, user]]), channels: new Map()};
const quote = (fields, options, ctx = context) => createQuoteOptions(ctx, translator, message(fields), {absoluteTime: true, ...options});
const text = content => ({type: 10, content});
const fold = (label, ...components) => ({type: 24, items: [{label, expanded: true, components}]});
const menu = {type: 25, groups: [{label: 'Private menu', components: [{type: 26, label: 'Private action', custom_id: 'private'}]}]};
const mediaUrl = 'https://media.discordapp.net/attachments/6554/1112/flower.png';

async function wire(options) {
  const payloads = [];
  const ctx = {client: {rest: {raw: {on() {}}, request: async request => payloads.push(JSON.parse(JSON.stringify(request.body)))}}};
  await raw.mediaICreateQuote(ctx, options);
  await raw.putCommunityReportQuote(ctx, '12', '34', options);
  const {safe, max_file_size, ...body} = payloads[0];
  assert.deepEqual(body, payloads[1]);
  return body;
}

test('expanded items, nested section accessories, thumbnail size and closed menus survive both quote routes', async () => {
  const card = {type: 17, accent_color: 0x5865f2, components: [
    {type: 9, components: [text('### AMX-32 (105)')], accessory: menu},
    text('**Rank** VI  •  **Role** Medium tank  •  **Country** 🇫🇷 France'),
    {type: 24, items: [
      {label: 'Armor, engine & turret', components: [text('Hidden facts')]},
      {label: 'Guns', expanded: true, components: [
        text('**105 mm CN105 F1 cannon** — 47 rounds\n**20 mm CN20 F2 autocannon** — 500 rounds'),
        {type: 29, leading_accessory: {type: 11, size: 4, media: {proxy_url: mediaUrl}},
          components: [text('Reviewed by <@' + user.id + '>')], trailing_accessory: menu},
      ]},
      {label: 'Ammunition', description: 'Shell types', components: [text('HEATFS')]},
    ]},
    {type: 1, components: [{type: 2, style: 5, label: 'View on Wiki', url: 'https://example.org/wiki'}, menu]},
  ]};
  const components = [Structures.ComponentCollapsible ? new Structures.ComponentContainer({}, card) : card];
  const options = await quote({components, interactionMetadata: {user, name: 'game warthunder', type: 2}});
  const payload = await wire(options);
  const [heading, , collapsible, row] = payload.components[0].components;
  assert.deepEqual(heading.accessory, {type: 25});
  assert.equal(collapsible.items[0].expanded, false);
  const section = collapsible.items[1].components[1];
  assert.equal(section.leading_accessory.size, 4);
  assert.deepEqual(section.trailing_accessory, {type: 25});
  assert.deepEqual(row.components[1], {type: 25});
  assert.equal(collapsible.items[2].description, 'Shell types');
  assert.equal(payload.mentions['<@' + user.id + '>'], '@Alex');
  assert.equal(payload.invocation.command, 'game warthunder');
  assert.equal(payload.invocation.avatar_url, user.avatarUrlFormat());
  assert.doesNotMatch(JSON.stringify(payload), /private|custom_id|example.org/i);
});

test('a forward retains its snapshot, two rich embeds, poll counts, voice message, stickers and original reactions', async () => {
  const votes = new Map([[2, {id: 2, count: 9}], [1, {id: 1, count: 4, meVoted: true}]]);
  const original = message({
    timestampUnix: 1797767000000,
    content: 'Weekend plans',
    poll: {question: {text: 'Which game should we play?'}, results: {answerCounts: votes}, allowMultiselect: true,
      answers: [{answerId: '1', pollMedia: {text: 'Chess', emoji: {name: '♟️'}}}, {answerId: 2, pollMedia: {text: 'Tennis', emoji: {name: '🎾'}}}]},
    embeds: [{title: 'Round 1', url: 'https://example.org/', author: {name: 'League', proxyIconUrl: mediaUrl},
      footer: {text: 'Game night', proxyIconUrl: mediaUrl}, timestamp: new Date(1797762000000)},
      {title: 'Round 2', fields: [{name: 'Host', value: '<@' + user.id + '>'}]}],
    attachments: [{filename: 'voice-message.ogg', contentType: 'audio/ogg', durationSecs: 13.42, waveform: 'AEszYSBMYFFlLg=='}],
    hasFlagIsVoiceMessage: true,
  });
  const source = {
    messageSnapshots: [{message: original}],
    stickerItems: [{name: 'Hello', assetUrl: 'https://cdn.discordapp.com/stickers/456.png'}],
    reactions: [{emoji: {name: '👍'}, count: 7, me: true}, {emoji: {name: '🎉'}, count: 3, countDetails: {burst: 2}}],
  };
  const payload = await wire(await quote(source));
  const {forwarded} = payload;
  assert.equal(forwarded.author, undefined);
  assert.ok(forwarded.timestamp);
  assert.equal(forwarded.embeds.length, 2);
  assert.equal(forwarded.embeds[0].footer_icon_url, mediaUrl);
  assert.equal(forwarded.embeds[0].author_icon_url, mediaUrl);
  assert.ok(forwarded.embeds[0].timestamp);
  assert.equal(payload.mentions['<@' + user.id + '>'], '@Alex');
  assert.deepEqual(forwarded.poll.answers.map(a => a.count), [4, 9]);
  assert.equal(forwarded.poll.total, 13);
  assert.equal(forwarded.media[0].kind, 'voice');
  assert.equal(forwarded.media[0].duration, 13.42);
  assert.equal(payload.media[0].kind, 'sticker');
  assert.equal(payload.reactions[0].count, 7);
  assert.equal(payload.reactions[1].burst, true);
  const custom = [{emoji: '🙂', count: 42}];
  assert.deepEqual((await quote(source, {reactions: custom})).reactions, custom);
});

test('spoilers stay covered and V2 uploads show once even in folded or hidden components', async () => {
  const upload = new Structures.Attachment({}, {
    filename: 'SPOILER_flower.png', id: '1112', url: mediaUrl.replace('media.discordapp.net', 'cdn.discordapp.com'),
    proxy_url: mediaUrl + '?sig=first', width: 320, height: 180, size: 550,
  });
  const source = {attachments: [upload]};
  const ordinary = await quote(source);
  assert.equal(ordinary.media[0].spoiler, true);
  assert.equal(ordinary.media[0].kind, 'image');
  assert.equal(ordinary.attachments, undefined);
  const gallery = {type: 12, items: [{media: {url: mediaUrl + '?other=1', proxy_url: mediaUrl + '?sig=second'}}]};
  for (const hasFlagComponentsV2 of [false, true]) {
    const result = await quote({...source, hasFlagComponentsV2, components: [gallery]});
    assert.deepEqual(result.media, []);
    assert.equal(result.components[0].items[0].spoiler, true);
  }
  const result = await quote({...source, components: [fold('Details', {type: 13, file: {attachment_id: upload.id}})]});
  assert.deepEqual(result.media, []);
  const file = result.components[0].items[0].components[0];
  assert.equal(file.spoiler, true);
  assert.equal(file.filename, upload.filename);
  assert.equal(file.size, upload.size);
  const hidden = await quote({...source, hasFlagComponentsV2: true, components: [{type: 17, spoiler: true, components: [gallery]}]});
  assert.deepEqual(hidden.media, []);
  assert.equal(hidden.components[0].spoiler, true);
});

test('ordinary attachments preserve order, audio details and up to ten media entries', async () => {
  const attachments = Array.from({length: 10}, (_, i) => new Structures.Attachment({}, {
    id: String(i), filename: i === 0 ? 'sound.mp3' : i === 1 ? 'notes.txt' : i === 2 ? 'intro.mp4' : 'upload.png',
    proxy_url: mediaUrl, size: i * 100, duration_secs: 5.4,
  }));
  const result = await quote({attachments});
  assert.equal(result.media.length, 10);
  assert.deepEqual(result.media.slice(0, 4).map(m => m.kind), ['audio', 'file', 'video', 'image']);
  assert.equal(result.media[0].duration, 5.4);
  assert.equal(result.media[1].size, 100);
  assert.match(result.media[2].url, /format=png/);
});

test('select menus draw their defaults and avoid exposing values, custom ids and hidden answers in reply text', async () => {
  const select = new Structures.ComponentActionRow({}, {type: 1, components: [{
    type: 3, custom_id: 'private', placeholder: 'Select', options: [
      {label: 'Red', value: 'private1'}, {label: 'Blue', value: 'private2', default: true},
    ],
  }]});
  const result = await quote({components: [select, {type: 1, components: [{type: 5, default_values: [{type: 'user', id: user.id}]}]}]});
  assert.deepEqual(result.components[0].components[0].selected, ['Blue']);
  assert.deepEqual(result.components[1].components[0].selected, ['@Alex']);
  assert.doesNotMatch(JSON.stringify(result), /private/);
  for (const [component, preview] of [[text('First\nSecond'), 'First'], [fold('Summary', text('Secret')), 'Summary'],
    [{type: 17, spoiler: true, components: [text('Secret')]}, translator.translate('fun.quote.click_to_see_attachment')]]) {
    const reply = await quote({type: 19, content: 'Yes', messageReference: {messageId: '1'},
      referencedMessage: message({components: [component]})});
    assert.equal(reply.reply.content, preview);
    assert.doesNotMatch(JSON.stringify(reply), /Secret/);
  }
});

test('a stripped layout is recovered from the same revision only', async () => {
  const fresh = message({components: [fold('Visible', text('Detail'))]});
  let fetches = 0;
  const ctx = {...context, rest: {raw: {fetchMessage: async () => { fetches++; return fresh; }}}};
  const stripped = {components: [{type: 24, id: 7}]};
  const recovered = await quote(stripped, {}, ctx);
  assert.equal(recovered.components[0].items[0].label, 'Visible');
  fresh.edited_timestamp = '2026-12-20T12:00:00.000Z';
  assert.doesNotMatch(JSON.stringify(await quote(stripped, {}, ctx)), /Visible/);
  assert.doesNotMatch(JSON.stringify(await quote({...stripped, isClone: true}, {}, ctx)), /Visible/);
  assert.equal(fetches, 2);
});

test('prefix and slash quotes offer the same themes and keep the light shortcut', async () => {
  const prefix = new (require('../lib/commands/prefixed/fun/quote').default)({});
  const slash = new (require('../lib/commands/interactions/slash/fake/quote').QuoteCommand)();
  const themes = [
    'ash', 'dark', 'onyx', 'midnight', 'light', 'dusk',
    'mint-apple', 'citrus-sherbert', 'retro-raincloud', 'hanami', 'sunrise', 'cotton-candy', 'lofi-vibes', 'desert-khaki',
    'sunset', 'chroma-glow', 'forest', 'crimson-moon', 'midnight-blurple', 'mars', 'nitro-dusk', 'under-the-sea',
    'retro-storm', 'neon-nights', 'strawberry-lemonade', 'aurora', 'sepia', 'blurple-twilight', 'memory-lane', 'vice-city',
  ];
  const light = new Set(['light', 'mint-apple', 'citrus-sherbert', 'retro-raincloud', 'hanami', 'sunrise', 'cotton-candy',
    'lofi-vibes', 'desert-khaki', 'memory-lane']);
  const option = slash.options.find(option => option.name === 'theme');
  assert.equal(option.toJSON().autocomplete, true);
  assert.ok(!option.toJSON().choices?.length);
  const search = value => option.onAutoComplete({value, respond: ({choices}) => choices});
  assert.equal((await search('')).length, 25);
  assert.deepEqual((await search('nitro')).map(choice => choice.value), themes.slice(6));
  assert.deepEqual((await search('nitro retro')).map(choice => choice.value), ['retro-raincloud', 'retro-storm']);
  assert.deepEqual((await search('ro')).map(choice => choice.value), ['retro-raincloud', 'chroma-glow', 'nitro-dusk', 'retro-storm', 'aurora']);
  assert.deepEqual((await search('blur')).map(choice => choice.value), ['midnight-blurple', 'blurple-twilight']);
  assert.deepEqual((await search('dusk')).map(choice => choice.value), ['dusk', 'nitro-dusk']);
  assert.throws(() => option.value('unknown'));
  const parse = content => prefix.argParser.parse({content, prefix: '.'}, {});
  for (const theme of themes) {
    const matches = await search(theme);
    const choice = matches.find(choice => choice.value === theme);
    assert.ok(choice, theme);
    assert.equal(option.value(choice.name), theme);
    assert.equal(option.value(choice.value), theme);
    const {parsed} = await parse(`-theme ${theme.toUpperCase().replaceAll('-', ' ')} -light -compact`);
    assert.equal(parsed.theme, theme);
    const payload = await wire(await quote({content: 'Hello'}, parsed));
    assert.equal(payload.theme, theme);
    assert.equal(payload.light, light.has(theme));
    assert.equal(payload.compact, true);
  }
  assert.equal((await parse('-theme chroma-glow')).parsed.theme, 'chroma-glow');
  assert.ok((await parse('-theme unknown')).errors.theme);
  const legacy = await wire(await quote({content: 'Hello'}, (await parse('-light')).parsed));
  assert.equal(legacy.theme, 'light');
  assert.equal(legacy.light, true);
});

test('prefix, slash and context quote commands can all target component-only messages', async t => {
  t.mock.method(settings, 'getOrFetchByDiscordId', async () => ({locale: 'en', response_display: 0}));
  t.mock.method(users, 'getOrFetch', async () => ({id: '12'}));
  const calls = [];
  const target = message({components: [fold('Specs', text('First'))]});
  const client = {isOwner: () => false, rest: {
    fetchMessages: async () => [target, message({content: 'Older'})], raw: {on() {}}, request: async opts => {
      calls.push(opts);
      return {items: [{file: {filename: 'quote.png', filename_safe_base: 'quote', value: 'AAAA',
        metadata: {extension: 'png', mimetype: 'image/png', size: 3, width: 8, height: 8}}}]};
    },
  }};
  const prefix = new (require('../lib/commands/prefixed/fun/quote').default)({});
  const slash = new (require('../lib/commands/interactions/slash/fake/quote').QuoteCommand)();
  const menu = new (require('../lib/commands/interactions/context-menu/message/quote').default)();
  for (const [command, args, theme] of [
    [prefix, {target: {user: author}, theme: 'dusk'}, 'dusk'],
    [slash, {message: {message: target}, theme: 'aurora', light: true}, 'aurora'],
    [menu, {message: target}, 'ash'],
  ]) {
    const ctx = command === prefix ?
      new Command.Context({id: '123', author: user, channelId: '23', client, canReply: true, attachments: []}, false, {replies: new Map()}) :
      new Interaction.InteractionContext({}, {id: '123', client, user, userId: user.id, channelId: '23',
        data: {fullName: 'fake quote'}, createdAtUnix: Date.now()}, {}, command);
    if (command === prefix) ctx.command = command;
    ctx.metadata = {skipPrefixSlashTip: true};
    const sent = [];
    ctx.editOrRespond = ctx.editOrReply = async options => sent.push(options);
    await command.run(ctx, args);
    assert.equal(sent.length, 1);
    const request = calls.at(-1);
    assert.equal(request.route.path, '/media/i/create/quote');
    assert.equal(request.body.theme, theme);
    assert.equal(request.body.light, false);
    assert.equal(request.body.components[0].items[0].components[0].content, 'First');
  }
  assert.equal(calls.length, 3);
});

test('the selected-message shortcut keeps a sticker, poll, reactions, invocation and source snapshot', async () => {
  const {snapshotSelectedMessage, reconstructSelectedMessage} = require('../lib/utils/selectedmedia');
  const client = {users: new Map(), guilds: new Map(), messages: new Map(), channels: new Map(), emojis: new Map()};
  const source = new Structures.Message(client, {
    id: '150000000000000001', channel_id: '150000000000000002', timestamp: '2026-12-20T12:00:00.000Z',
    author: {id: author.id, username: author.name, bot: true},
    interaction: {type: 2, user: {id: user.id, username: user.name}, name: 'tools color', id: '12345'},
    reactions: [{emoji: {name: '⭐'}, count: 5}],
    sticker_items: [{id: '123456789012345677', name: 'Hello', format_type: 1}],
    poll: {question: {text: 'Yes?'}, answers: [{answer_id: 1, poll_media: {text: 'Yes'}}],
      results: {answer_counts: [{id: 1, count: 9}]}},
    message_snapshots: [{message: {timestamp: '2026-12-16T12:00:00.000Z', content: 'Original'}}],
  }, true);
  const snapshot = snapshotSelectedMessage(source, {});
  const selected = reconstructSelectedMessage({client}, {message: snapshot});
  const options = await createQuoteOptions(context, translator, selected, {absoluteTime: true});
  assert.equal(options.forwarded.content, 'Original');
  assert.equal(options.invocation.command, 'tools color');
  assert.equal(options.poll.total, 9);
  assert.equal(options.media[0].kind, 'sticker');
  assert.equal(options.reactions[0].count, 5);
});
