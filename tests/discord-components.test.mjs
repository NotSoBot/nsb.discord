import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {Command, Interaction, Structures} = require('detritus-client');
const {MessageFlags, InteractionCallbackTypes: Callback, Permissions} = require('detritus-client/lib/constants');
const {Components, ComponentContext, InteractionModalContext, InteractionModal} = require('detritus-client/lib/utils');
const {ModalSubmitHandler} = require('detritus-client/lib/gateway/handlermodalsubmit');
const {findActionComponent} = require('detritus-client/lib/gateway/handlercomponent');
const {CamelCaseToSnakeCase} = require('detritus-client-rest/lib/utils');
const {UserSettingsResponseDisplayTypes: Display} = require('../lib/constants');
const {walkComponents, fitsComponentLimits} = require('../lib/utils/componentsv2');
const {disableStaleComponents} = require('../lib/utils/stalecomponents');
const {getTranslatorForLanguage} = require('../lib/utils/i18n');
const {renderDisplay, createMediaReplyMessage, findMediaUrlInComponent, findMediaUrlsInMessage} = require('../lib/utils/tools');
const {Paginator} = require('../lib/utils/paginator');
const settings = require('../lib/stores/usersettings').default;
const api = require('../lib/api');
const premium = require('../lib/stores/premiumservers').default;
const tags = require('../lib/utils/tags');
const {parseComponentFromData} = require('../lib/utils/tags/tools');
const {generateComponents, getComponentsText} = require('../lib/utils/formatter/commands/tag.show');
const {onColorPick} = require('../lib/utils/formatter/commands/tools.color');
const {gradientPicker} = require('../lib/utils/formatter/commands/media.colorpicker');
const {createMusicControls, musicRestartAction} = require('../lib/utils/formatter/commands/music.controls');
const native = typeof Components.prototype.createCollapsible === 'function';
const wire = options => JSON.parse(JSON.stringify(CamelCaseToSnakeCase.MessageEdit(options)[0]));
const all = body => [...walkComponents(body.components)];
const nodes = (body, type) => all(body).filter(c => c.type === type);
const translate = getTranslatorForLanguage('en').translate;
const user = {id: '123', username: 'Reader', avatarUrlFormat: () => 'https://example.org/icon.png'};

function setup(t, display = Display.DEFAULT, prefix = false) {
  t.mock.method(settings, 'getOrFetchByDiscordId', async () => ({locale: 'en', response_display: display}));
  const client = {isOwner: () => false, shardCount: 1};
  const ctx = prefix
    ? new Command.Context({id: '1', author: user, channelId: '12345', client, canReply: true}, false, {replies: new Map()})
    : new Interaction.InteractionContext({}, {id: '1', client, user, userId: user.id, channelId: '12345', guild: {}, createdAtUnix: Date.now()}, {}, {});
  ctx.metadata = {skipPrefixSlashTip: true};
  const sent = [];
  ctx.editOrRespond = ctx.editOrReply = async options => { sent.push(wire(options)); };
  return {ctx, sent};
}

function press(customId, userId = user.id) {
  const calls = [];
  const ctx = new ComponentContext({
    client: {}, userId, data: {customId}, createResponse: async (...args) => calls.push(args),
  });
  return {ctx, calls};
}

for (const prefix of [false, true]) {
  for (const display of Object.values(Display).filter(v => typeof v === 'number')) {
    test((prefix ? '.color' : '/tools color') + ' opens a prefilled picker and edits the same reply, display ' + display, async t => {
      const {ctx, sent} = setup(t, display, prefix);
      const command = prefix ? new (require('../lib/commands/prefixed/tools/color').default)({}) :
        new (require('../lib/commands/interactions/slash/tools/color').ToolsColorCommand)();
      await command.run(ctx, {color: 'slate blue'});
      const body = sent[0];
      assert.match(JSON.stringify(body), /#6A5ACD/);
      assert.match(JSON.stringify(body), /CMYK/);
      if (display === Display.DEFAULT) {
        assert.ok(body.flags & MessageFlags.IS_COMPONENTS_V2);
        assert.equal(nodes(body, 24).length, native ? 1 : 0);
        if (native) {
          assert.equal(nodes(body, 11)[0].size, 2);
          assert.equal(nodes(body, 24)[0].items.length, 3);
        }
        assert.deepEqual(nodes(body, 1)[0].components.map(c => c.type), [2, 25]);
        assert.equal(nodes(body, 26).length, 2);
        assert.ok(nodes(body, 26).every(c => c.style === 3 && c.url && !c.custom_id));
      } else {
        assert.ok(display === Display.LEGACY ? body.embeds[0].description : body.content);
        assert.equal(nodes(body, 25).length, 0);
        assert.match(JSON.stringify(body), /encycolorpedia/);
      }
      const id = nodes(body, 2)[0].custom_id;
      const other = press(id, '456');
      await onColorPick(other.ctx);
      assert.equal(other.calls[0][0], Callback.DEFERRED_UPDATE_MESSAGE);
      const own = press(id);
      own.ctx.interaction.message = {hasFlagComponentsV2: display === Display.DEFAULT, embeds: body.embeds || []};
      // A later preference change must not turn an existing V2 reply back into an embed.
      settings.getOrFetchByDiscordId.mock.mockImplementation(async () => ({locale: 'en', response_display:
        display === Display.DEFAULT ? Display.LEGACY : Display.DEFAULT}));
      await onColorPick(own.ctx);
      const modal = own.calls[0][0];
      assert.ok(modal instanceof InteractionModal);
      const input = modal.toJSON().components[0].component;
      assert.equal(input.type, native ? 28 : 4);
      if (native) assert.equal(input.default, 0x6a5acd);
      const edits = [];
      const handler = new ModalSubmitHandler();
      const label = new Structures.ComponentLabel({}, {
        type: 18, component: {type: input.type, custom_id: 'color0', value: native ? 0 : '#000000'},
      });
      const submit = {
        client: {}, userId: user.id, isFromModalSubmit: true,
        data: {customId: modal.id, components: new Map([[0, label]])},
        createResponse: async type => assert.equal(type, Callback.DEFERRED_UPDATE_MESSAGE),
        editResponse: async options => edits.push(wire(options)),
      };
      handler.insert(modal, user.id);
      t.after(() => handler.clear());
      await handler.execute({...submit, userId: '456'});
      assert.equal(edits.length, 0);
      await handler.execute(submit);
      assert.equal(edits.length, 1);
      assert.match(JSON.stringify(edits[0]), /#000000/);
      assert.equal(nodes(edits[0], 2)[0].custom_id, 'color-pick.123.' + (prefix ? 'p' : 's') + '.0');
      assert.deepEqual(edits[0].allowed_mentions.parse, []);
      assert.equal(!!(edits[0].flags & MessageFlags.IS_COMPONENTS_V2), display === Display.DEFAULT);
      assert.equal(!!edits[0].embeds?.length, display === Display.LEGACY);
    });
  }
}

test('server summary keeps incidents visible and groups assets, limits, and settings', async t => {
  const {ctx, sent} = setup(t);
  t.mock.method(premium, 'getUsers', async () => []);
  const guild = {
    id: '9876543210', name: 'Northwind', description: 'A community for weekend game nights.',
    ownerId: '7', jumpLink: 'https://discord.com/channels/9876543210', premiumTier: 2,
    premiumSubscriptionCount: 9, createdAtUnix: 1580000000000, verificationLevel: 2,
    defaultMessageNotifications: 1, explicitContentFilter: 2, mfaLevel: 1, afkTimeout: 300,
    incidentsData: {invitesDisabledUntil: new Date(Date.now() + 7200000).toISOString()}, region: 'auto', preferredLocale: 'en-US',
    acronym: 'NW', maxBitrate: 256000, maxMembers: 500000, maxPresences: 25000, maxEmojis: 150,
    maxAttachmentSize: 52428800, features: {length: 2, toArray: () => ['COMMUNITY', 'NEWS']},
    roles: [{managed: true}], iconUrlFormat: () => 'https://example.org/icon.png',
    bannerUrlFormat: () => 'https://example.org/banner.png', splashUrlFormat: () => 'https://example.org/splash.png',
    discoverySplashUrlFormat: () => null,
  };
  const channels = Array.from({length: 24}, (_,i) => ({isGuildVoice: i < 6, isGuildText: i >= 6, permissionOverwrites: []}));
  const command = new (require('../lib/commands/interactions/slash/info/guild').InfoGuildCommand)();
  await command.run(ctx, {payload: {channels, guild, emojis: [], memberCount: 2841, owner: {id: '7', toString: () => 'Luna'},
    presenceCount: 312, soundboardSoundCount: 6, voiceStateCount: 18}});
  const body = sent[0];
  const first = nodes(body, 10)[0].content + nodes(body, 10)[1].content;
  assert.match(first, /2,841/);
  assert.match(first, /invites/i);
  assert.doesNotMatch(first, /Bitrate/i);
  assert.equal(nodes(body, 26).length, 4);
  if (native) assert.equal(nodes(body, 24)[0].items.length, 5);
  assert.match(JSON.stringify(body), /Community/);
});

test('permissions and file metadata keep the result above the detailed breakdown', async t => {
  const {ctx, sent} = setup(t);
  const role = Object.create(Structures.Role.prototype);
  for (const [key, value] of Object.entries({permissions: Permissions.SEND_MESSAGES, mention: '@Team', name: 'Team', color: 0})) {
    Object.defineProperty(role, key, {value});
  }
  await require('../lib/utils/formatter/commands/info.permissions').createMessage(ctx, {server: true, target: role});
  assert.equal(nodes(sent[0], 24)[0]?.items.length ?? 0, native ? 4 : 0);
  assert.match(JSON.stringify(sent[0]), /Send Messages/i);
  t.mock.method(api, 'mediaAIVToolsExif', async () => ({
    metadata: {mimetype: 'video/mp4', width: 1920, height: 1080, duration: 5100, size: 4200000},
    channels: {video: [{codec: 'h264', codec_tag: 'avc1', codec_description: 'AVC', width: 1920, height: 1080,
      frames_per_second: 30, frames: 153, bit_rate: 10, pixel_format: 'yuv420p'}], audio: []},
    exif: [{name: 'EXIF-Make', value: 'Camera', description: 'Camera'}],
  }));
  await require('../lib/utils/formatter/commands/tools.exif').createMessage(ctx, {url: 'https://example.org/file.mp4'});
  assert.match(nodes(sent[1], 10)[0].content, /1920/);
  assert.doesNotMatch(nodes(sent[1], 10)[0].content, /avc1/);
  assert.equal(nodes(sent[1], 24)[0]?.items.length ?? 0, native ? 2 : 0);
  assert.match(JSON.stringify(sent[1]), /yuv420p/);
});

test('music pages keep pause, skip and navigation accessible and reuse the restart handler', async t => {
  const {ctx} = setup(t);
  const page = {display: {title: 'Track', components: createMusicControls(translate, 'guild',
    {itemId: 'song', paused: false, refresh: false}), secondaryActions: [musicRestartAction(translate, 'song')]}};
  const pager = new Paginator(ctx, {pages: [page, page]});
  for (const number of [1, 2]) {
    const msg = wire(await pager.getPageMessage(number));
    assert.deepEqual(nodes(msg, 26).map(c => c.custom_id), ['music-controls.restart.song']);
    assert.deepEqual(nodes(msg, 2).slice(0, 2).map(c => c.custom_id), ['music-controls.pause.song', 'music-controls.skip.song']);
    assert.equal(nodes(msg, 1).at(-1).components.length, 5);
  }
});

test('gradient picker keeps positions and rejects concurrent or foreign submissions', async t => {
  const {ctx} = setup(t);
  const applied = [];
  const actions = gradientPicker(ctx, '#000080 #ff8000,0.7 white', async stops => applied.push(stops));
  const open = actions.rows[0].components[0].run;
  const other = press('', '789');
  await open(other.ctx);
  assert.equal(other.calls[0][0], Callback.DEFERRED_UPDATE_MESSAGE);
  const own = press('');
  await open(own.ctx);
  const modal = own.calls[0][0];
  const args = native ? {color0: 0, color1: 1, color2: 0xffffff} : {color0: '000000', color1: '000001', color2: 'ffffff'};
  const submit = {userId: user.id, respond: async () => {}};
  await Promise.all([modal.run(submit, args), modal.run(submit, args)]);
  assert.deepEqual(applied, ['#000000 #000001,0.7 #ffffff']);
  assert.equal(gradientPicker(ctx, 'red rgba(0,0,0,0.5)', () => {}), undefined);
});

const row = (...components) => ({type: 1, components});
const menu = (...components) => ({type: 25, groups: [{label: 'Actions', components}]});
const fold = (...components) => ({type: 24, items: [{label: 'Details', expanded: true, components}]});
const action = {type: 26, label: 'Edit color', color_picker: {default: 0}, run: '{ignore:{traversejson:0|{get:__values}}}'};
const link = {type: 26, label: 'Guide', url: 'https://example.org/guide'};
const text = {type: 10, content: 'Text'};
const script = c => '{componentjson:' + JSON.stringify(c) + '}';
const parse = (ctx, source) => tags.parse(ctx, source, '', {[tags.PrivateVariables.DEADLINE]: Date.now() + 5000});

test('nested tag actions keep callbacks, caller checks, content scanning and attachment handling', async t => {
  const {ctx} = setup(t);
  const tag = await parse(ctx, script({type: 17, components: [fold(row(menu(link, action)))]}));
  const root = generateComponents(ctx, tag);
  assert.ok(root.hasRun && root.isV2);
  assert.ok(getComponentsText(root).includes('Actions'));
  const item = nodes(root, 26).find(c => !c.url);
  const handler = findActionComponent(root.components[0], item.customId);
  const other = press(item.customId, '9');
  await handler.run(other.ctx);
  assert.equal(other.calls[0][0], Callback.DEFERRED_UPDATE_MESSAGE);
  const me = press(item.customId);
  await handler.run(me.ctx);
  assert.equal(me.calls[0][0].toJSON().components[0].component.type, native ? 28 : 4);
  const late = press(item.customId);
  await handler.run(late.ctx);
  const expired = disableStaleComponents(JSON.parse(JSON.stringify(root)));
  assert.equal(expired.disabled, 1);
  assert.ok(nodes(expired, 26)[1].disabled);
  assert.ok(!nodes(expired, 26)[0].disabled);
  t.mock.method(api, 'moderationTextScan', async () => ({unsafe: false}));
  const sent = [];
  const submit = new InteractionModalContext({
    client: {}, userId: user.id, data: {}, message: {hasFlagComponentsV2: true},
    createResponse: async (type, options) => { assert.equal(type, Callback.UPDATE_MESSAGE); sent.push(wire(options)); },
    editOrRespond: async options => sent.push(wire(options)),
  });
  await me.calls[0][0].run(submit, {color0: native ? 0x123abc : '#123abc'});
  assert.ok(nodes(sent[0], 26)[1].disabled);
  assert.match(JSON.stringify(sent[1]), /#123abc/i);
  const stale = [];
  const older = new InteractionModalContext({
    client: {}, userId: user.id, data: {}, createResponse: async type => stale.push(type),
  });
  await late.calls[0][0].run(older, {color0: native ? 0 : '#000000'});
  assert.deepEqual(stale, [Callback.DEFERRED_UPDATE_MESSAGE]);
  const nested = disableStaleComponents([fold({type: 13, file: {url: 'https://cdn.discordapp.com/a?sig=abc'}})],
    [{id: '123', filename: 'photo.png', url: 'https://cdn.discordapp.com/a?sig=xyz'}]);
  assert.deepEqual(nested.attachmentIds, ['123']);
  assert.equal(nodes(nested, 13)[0].file.url, 'attachment://photo.png');
});

test('pages allow only links including nested menus, and count hidden children', async t => {
  const {ctx} = setup(t);
  const page = c => '{pagejson:' + JSON.stringify({components: [c]}) + '}';
  await assert.rejects(parse(ctx, page(fold(row(menu(action))))), /link buttons/);
  const tag = await parse(ctx, page(fold(row(menu(link)))) + page(text));
  const msg = wire(await new Paginator(ctx, {pages: tag.pages}).getPageMessage(1));
  assert.equal(nodes(msg, 26)[0].url, link.url);
  assert.ok(!('custom_id' in nodes(msg, 26)[0]));
  assert.equal(nodes(msg, 2).length, 5);
  await assert.rejects(parse(ctx, script(fold(row(menu({type: 26, label: 'Ask', ai: 'prompt'}))))), /NotSoAI/);
  assert.equal(fitsComponentLimits([fold(...Array(39).fill(text))]), true);
  assert.equal(fitsComponentLimits([fold(...Array(40).fill(text))]), false);
  await assert.rejects(parse(ctx, script(fold(...Array(40).fill(text)))), tags.TagError);
  await assert.rejects(parse(ctx, page(fold(...Array(33).fill(text)))), tags.TagError);
});

test('tag parser validates nesting, styles, URLs, thumbnail sizes and picker defaults', () => {
  const section = size => ({type: 9, components: [text], accessory: {type: 11, media: {url: 'attachment://a.png'}, size}});
  const danger = {type: 26, label: 'Remove', style: 2, run: 'hello'};
  assert.equal(parseComponentFromData(section(0)).accessory.size, 0);
  assert.equal(parseComponentFromData({...section(2), accessory: menu(danger)}).accessory.groups[0].components[0].style, 2);
  for (const c of [section(-1), section(5), section(1.5), fold(), fold(fold(text)), fold({type: 17, components: [text]}),
    menu(link), row(menu()), row(menu(...Array(9).fill(link))), row(menu({...link, url: 'javascript:bad'})),
    row(menu({...link, run: 'no'})), row(menu({...action, color_picker: {default: -1}})), {type: 28}]) {
    assert.throws(() => parseComponentFromData(c), tags.TagError);
  }
});

test('long details fall back to the full response file without leaving oversized components', async t => {
  const {ctx} = setup(t);
  const message = await renderDisplay(ctx, {title: 'T', details: [{name: 'Details', value: 'x'.repeat(4000)}]});
  assert.equal(message.files[0].filename, 'response.txt');
  assert.match(message.files[0].value, /x{4000}/);
  assert.equal(nodes(wire(message), 24).length, 0);
});

test('temporary media puts the file menu beside the details and keeps them after reupload', async t => {
  const {ctx} = setup(t, Display.DEFAULT, true);
  const cdn = 'https://cdn.nsb.gg/sample.png';
  const metadata = {mimetype: 'image/png', extension: 'png', width: 1024, height: 768, size: 12345};
  const storage = {id: 'sample', temporary: true, expires_at: '2030-01-01T00:00:00Z', urls: {cdn, vanity: 'https://nsb.gg/sample'}};
  const {message} = await createMediaReplyMessage(ctx, null, {...metadata, storage, took: 46100});
  const body = wire(message);
  assert.equal(nodes(body, 12)[0].items[0].media.url, cdn);
  assert.match(JSON.stringify(body), /expire/i);
  const section = nodes(body, 9)[0];
  assert.match(section.components[0].content, /^-# 1024x768, .*46\.1/);
  assert.equal(section.accessory.type, 25);
  assert.equal(nodes(body, 1).length, 0);
  assert.equal(nodes(body, 26)[0].url, cdn);
  assert.equal(nodes(body, 26)[1].custom_id, 'make-permanent-using-nitro.sample');
  assert.equal(disableStaleComponents(body.components).disabled, 0);

  const click = press(nodes(body, 26)[1].custom_id).ctx;
  const container = new Structures.ComponentContainer({}, body.components[0]);
  click.interaction.message = {components: [container]};
  click.interaction.createMessage = async () => {};
  click.client.rest = {get: async () => new Response('sample')};
  t.mock.method(api, 'fetchFile', async () => ({...storage, metadata, user, filename_safe_base: 'sample'}));
  t.mock.method(api, 'deleteFile', async () => {});
  t.mock.method(settings, 'getOrFetchByUserId', async () => ({response_display: Display.DEFAULT}));
  t.mock.method(require('../lib/tempfiles'), 'hasTempDiskSpace', async () => true);
  const edits = [];
  click.interaction.editOrRespond = async options => edits.push(wire(options));
  await require('../lib/listeners/components').default.makePermanentUsingNitro(click, storage.id);
  assert.equal(edits.length, 1);
  assert.equal(nodes(edits[0], 10).at(-1).content, section.components[0].content);
  assert.equal(nodes(edits[0], 25).length, 0);
});

test('temporary media keeps the file menu in a row when details are hidden', async t => {
  const {ctx} = setup(t, Display.DEFAULT, true);
  const {message} = await createMediaReplyMessage(ctx, null, {
    mimetype: 'image/png', size: 12345, hideDetails: true,
    storage: {id: 'sample', temporary: true, urls: {cdn: 'https://cdn.nsb.gg/sample.png'}},
  });
  const body = wire(message);
  assert.equal(nodes(body, 9).length, 0);
  assert.equal(nodes(body, 1)[0].components[0].type, 25);
  assert.equal(nodes(body, 26).length, 2);
});

test('.help color keeps usage visible above aliases and examples', async t => {
  const {ctx, sent} = setup(t, Display.DEFAULT, true);
  ctx.prefix = '.';
  const help = new (require('../lib/commands/prefixed/utils/help').default)({});
  const color = new (require('../lib/commands/prefixed/tools/color').default)({});
  await help.run(ctx, {commands: [color]});
  const body = sent[0];
  assert.match(nodes(body, 10)[0].content, /Usage/);
  assert.doesNotMatch(nodes(body, 10)[0].content, /#6A5ACD/);
  assert.match(JSON.stringify(body), /colour/);
  assert.match(JSON.stringify(body), /#6A5ACD/);
  if (native) assert.ok(nodes(body, 24)[0].items.some(item => item.label === 'Examples'));
});

for (const display of [Display.DEFAULT, Display.LEGACY, Display.NO_EMBED]) {
  test('voice effect help explains custom carriers and credits the original tags without pinging, display ' + display, async t => {
    const {ctx, sent} = setup(t, display, true);
    ctx.prefix = '.';
    const help = new (require('../lib/commands/prefixed/utils/help').default)({});
    const tags = {vocodex: 'Vocodex', '4orm': '4ormulator', orangevocoder: 'Orange Vocoder'};
    ctx.commandClient.commands = Object.keys(tags).map(name => new (require('../lib/commands/prefixed/media.av/audio.' + name).default)({}));
    for (const [name, tag] of Object.entries(tags)) {
      const {parsed, errors} = await help.getArgs({prefix: '.', content: name}, ctx);
      assert.deepEqual(errors, {});
      await help.run(ctx, parsed);
      const body = sent.at(-1);
      assert.deepEqual(body.allowed_mentions.parse, []);
      const text = body.content || body.embeds?.[0].description || nodes(body, 10).map(node => node.content).join('\n');
      assert.ok(text.includes(`<@1260003107681730642> (original ${tag} tag)`));
      const intro = text.split('**Examples**')[0];
      assert.match(intro, /custom carrier/i);
      assert.match(intro, /voice first and music second/i);
      assert.match(intro, /both URLs/);
      if (name === '4orm') {
        assert.match(intro, /Only presets 30, 31 and 32/);
        assert.doesNotMatch(text, /-gain|-notes/);
        assert.match(text, /voice\.mp3> <https:.*music\.mp3> -preset 31\n4orm -preset 31/);
      } else {
        assert.match(intro, /-gain/);
        assert.match(text, /voice\.mp3> <https:.*music\.mp3>\n(?:vocodex|orangevocoder) -gain 0\.5/);
      }
    }
  });
}

test('gallery lookup returns all images in a folded section or its inline fallback', () => {
  const urls = ['https://example.org/1.png', 'https://example.org/2.png'];
  const gallery = {type: 12, items: urls.map(url => ({media: {url, content_type: 'image/png', width: 20, height: 10}}))};
  const container = new Structures.ComponentContainer({}, {type: 17, components: [native ? fold(gallery) : gallery]});
  assert.equal(findMediaUrlInComponent(container), urls[0]);
  const message = {components: {toArray: () => [container]}, attachments: [], messageSnapshots: [], stickerItems: [], hasFlagComponentsV2: true};
  assert.deepEqual(findMediaUrlsInMessage(message, undefined, true), urls);
});

test('user info keeps the chosen activity expanded and asset links available on every page', async t => {
  const {ctx, sent} = setup(t);
  const profile = Object.create(Structures.UserWithBanner.prototype);
  const avatar = 'https://example.org/a.png';
  const banner = 'https://example.org/b.png';
  const activities = ['Tennis', 'Chess'].map((name, position) => ({name, position, type: 0, typeText: 'Playing'}));
  for (const [key, value] of Object.entries({
    ...user, toString: () => 'Reader', createdAtUnix: 1600000000000, mention: '<@123>', bot: true, hasFlag: () => false,
    avatarUrl: avatar, avatarUrlFormat: () => avatar, avatarDecorationData: null, banner: 'b', bannerUrl: banner, bannerUrlFormat: () => banner,
    presence: {status: 'online', activities}, accentColor: 0,
  })) Object.defineProperty(profile, key, {value});
  t.mock.method(require('../lib/stores/users').default, 'getByDiscordId', () => null);
  t.mock.method(api, 'utilitiesFetchMedia', async () => { throw new Error('Use the avatar URL'); });
  t.mock.method(Paginator.prototype, 'start', async function() {
    for (const page of [1, 2]) sent.push(wire(await this.getPageMessage(page)));
  });
  const command = new (require('../lib/commands/interactions/slash/info/user').InfoUserCommand)();
  await command.run(ctx, {user: profile});
  assert.equal(sent.length, 2);
  for (const [i, body] of sent.entries()) {
    assert.equal(nodes(body, 11)[0].media.url, avatar);
    assert.deepEqual(nodes(body, 26).map(c => c.url), [avatar, banner]);
    assert.ok(JSON.stringify(body).includes(activities[i].name));
    assert.equal(nodes(body, 2).length, 5);
    if (native) assert.equal(nodes(body, 24)[0].items[0].expanded, true);
  }
});

test('color removal reruns with the original image and threshold, then ignores an expired picker', async t => {
  const {ctx} = setup(t);
  ctx.interaction.data = {fullName: 'media color remove'};
  const requests = [];
  const replies = [];
  ctx.editOrRespond = async options => { replies.push(options); };
  const url = 'https://example.org/original.png';
  const file = {filename: 'picture.png', filename_safe_base: 'picture', value: 'AAAA',
    metadata: {extension: 'png', mimetype: 'image/png', size: 3, width: 5, height: 5}};
  t.mock.method(api, 'mediaIVManipulationColorRemove', async (_, request) => {
    requests.push(request);
    return {result: {response: {items: [{file}]}}};
  });
  await require('../lib/utils/formatter/commands/media.iv.manipulation.color.remove').createMessage(ctx, {url, color: 'red', threshold: 24});
  const open = async options => {
    const click = press('');
    await nodes(options.components, 2)[0].run(click.ctx);
    return click.calls[0][0];
  };
  const modal = await open(replies[0]);
  const submit = {userId: user.id, respond: async () => {}};
  await modal.run(submit, {color0: native ? 0 : '#000000'});
  assert.deepEqual(requests.map(r => [r.url, r.color, r.similarity]), [[url, '#ff0000', 0.24], [url, '#000000', 0.24]]);
  const expired = await open(replies[1]);
  await replies[1].components.onTimeout();
  await expired.run(submit, {color0: native ? 1 : '#000001'});
  assert.equal(requests.length, 2);
});
