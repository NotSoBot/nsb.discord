import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {Command, Interaction} = require('detritus-client');
const {MessageFlags} = require('detritus-client/lib/constants');
const {Components} = require('detritus-client/lib/utils');
const native = typeof Components.prototype.createCollapsible === 'function';
const {CamelCaseToSnakeCase} = require('detritus-client-rest/lib/utils');
const {UserSettingsResponseDisplayTypes: Display} = require('../lib/constants');
const users = require('../lib/stores/users').default;
const settings = require('../lib/stores/usersettings').default;
const paginators = require('../lib/stores/paginators').default;
const prefix = new (require('../lib/commands/prefixed/search/wikipedia').default)({});
const how = new (require('../lib/commands/prefixed/search/wikihow').default)({});
const group = new (require('../lib/commands/interactions/slash/search').default)();
const slash = group.options.find(option => option.name === 'wikipedia');
const licenseUrl = 'https://creativecommons.org/licenses/by-sa/4.0/';
const licenseLink = `[CC BY-SA 4.0](<${licenseUrl}>)`;
const fence = '```';
const article = {
  title: 'AMX-32', url: 'https://en.wikipedia.org/wiki/AMX-32', description: 'French main battle tank',
  summary: 'A prototype. @everyone', contributors: 20, more_contributors: false, views_30d: 1365,
  edited: '2026-10-04T16:44:02Z', thumbnail: 'https://thumb.wikimedia.org/vehicle.jpg',
  sections: [
    {heading: '', facts: [{label: 'Place of origin', value: 'France'}]},
    {heading: 'Production history', facts: [{label: 'Designed', value: '1975–1979'}]},
  ],
};

test('Wikipedia owns the wiki shortcut, wikiHow keeps how, and slash and prefix use the search limits', async () => {
  assert.deepEqual(new Set(prefix.names), new Set(['wikipedia', 'wiki', 'search wikipedia']));
  assert.deepEqual(new Set(how.names), new Set(['wikihow', 'how']));
  assert.equal(prefix.metadata.id, 'search.wikipedia');
  assert.equal(slash.metadata.id, prefix.metadata.id);
  assert.equal(slash.options[0].required, true);
  assert.equal(slash.options[0].maxLength, 300);
  assert.equal(prefix.ratelimits[0].key, group.ratelimits[0].key);
  assert.equal(prefix.onBeforeRun({}, {query: ' '}), false);
  assert.equal(prefix.onBeforeRun({}, {query: 'x'.repeat(301)}), false);
  const args = await prefix.getArgs({content: '  AMX-32 tank ', prefix: '.'}, {});
  assert.equal(args.parsed.query, 'AMX-32 tank');
});

async function invoke(t, command, display, result = article, locale = 'en', channel) {
  t.mock.method(settings, 'getOrFetchByDiscordId', async () => ({locale, response_display: display}));
  t.mock.method(users, 'getOrFetch', async () => ({id: '123'}));
  const calls = [];
  const sent = [];
  const client = {isOwner: () => false, rest: {raw: {on() {}}, request: async options => {
    calls.push(options);
    if (options.route.path === '/search/wikipedia') return {article: result};
    return {result: {response: {items: [{file: {filename_safe: 'wiki.jpg', value: 'YWJj'}}]}}};
  }}};
  const user = {id: '456', username: 'Reader', avatarUrlFormat: () => 'https://example.org/icon.png'};
  const channelId = '123456';
  const files = [];
  function capture(options) {
    files.push(...(options.files || []));
    sent.push(JSON.parse(JSON.stringify(CamelCaseToSnakeCase.MessageEdit(options)[0])));
  }
  const context = command === slash
    ? new Interaction.InteractionContext({}, {id: '123', client, user, userId: user.id, channelId,
        createdAtUnix: Date.now()}, group, slash)
    : new Command.Context({id: '123', author: user, channel, channelId, client, canReply: true}, false, {replies: new Map()});
  context.metadata = {skipPrefixSlashTip: true};
  context.editOrRespond = context.editOrReply = capture;
  if (command === prefix) context.command = prefix;
  await command.run(context, {query: 'AMX-32'});
  assert.equal(paginators.get(channelId)?.normal.first(), undefined);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].components?.some(c => c.type === 1) ?? false, false);
  assert.doesNotMatch(JSON.stringify(sent[0]), /"custom_id"/);
  assert.equal(calls[0].route.path, '/search/wikipedia');
  assert.equal(calls[0].route.method, 'GET');
  assert.equal(calls[0].headers.get('x-command-id'), 'search.wikipedia');
  assert.deepEqual(calls[0].query, {query: 'AMX-32', language: locale.split('-')[0]});
  return {sent, calls, files};
}

for (const command of [prefix, slash]) {
  for (const display of [Display.DEFAULT, Display.LEGACY, Display.NO_EMBED]) {
    test(`${command === prefix ? '.wiki' : '/search wikipedia'} renders one article in display ${display}`, async t => {
      const {sent, calls} = await invoke(t, command, display);
      const first = sent[0];
      assert.match(JSON.stringify(first), /Production history/);
      assert.match(JSON.stringify(first), /1975–1979/);
      assert.match(JSON.stringify(first), /France/);
      assert.match(JSON.stringify(first), /A prototype/);
      assert.match(JSON.stringify(first), /1,365 views/);
      assert.doesNotMatch(JSON.stringify(first), /@everyone/);
      assert.equal(JSON.stringify(first).split(licenseUrl).length, 2);
      assert.deepEqual(first.allowed_mentions.parse, []);
      if (display === Display.DEFAULT) {
        assert.ok(first.flags & MessageFlags.IS_COMPONENTS_V2);
        assert.ok(!JSON.stringify(first).includes(fence));
        const gallery = first.components[0].components.find(c => c.type === 12);
        assert.equal(gallery.items[0].media.url, 'attachment://wiki.jpg');
        const children = first.components[0].components;
        assert.ok(children.at(-1).content.endsWith(`-# Wikipedia • ${licenseLink}`));
        const [heading, summary] = children;
        assert.equal(heading.type, 9);
        assert.deepEqual(heading.components, [{type: 10, content: `### [AMX-32](${article.url})`}]);
        assert.deepEqual(heading.accessory, {type: 2, style: 5, label: 'Read on Wikipedia', url: article.url});
        assert.ok(!children.slice(1).some(c => c.accessory || c.type === 1));
        assert.equal(summary.type, 10);
        assert.match(summary.content, /A prototype/);
        const groups = children.filter(c => c.type === 24);
        assert.equal(groups.length, native ? 1 : 0);
        if (native) {
          const {items} = groups[0];
          assert.deepEqual(items.map(item => item.label), ['Key facts', 'Production history']);
          assert.ok(items.every(item => item.expanded === false));
          assert.deepEqual(items[1].components, [{type: 10, content: '**Designed**: 1975–1979'}]);
          assert.doesNotMatch(summary.content, /1975/);
        }
      } else if (display === Display.LEGACY) {
        assert.equal(first.embeds[0].url, article.url);
        assert.equal(first.embeds[0].thumbnail.url, 'attachment://wiki.jpg');
        assert.ok(first.embeds[0].description.endsWith(licenseLink));
        assert.equal(first.embeds[0].footer.text, 'Wikipedia');
      } else {
        assert.ok(first.content.includes(article.url));
        assert.ok(first.content.endsWith(`-# Wikipedia • ${licenseLink}`));
        assert.equal(first.embeds, undefined);
        assert.equal(calls.length, 1);
      }
      if (display !== Display.DEFAULT) {
        const parts = (first.content ?? first.embeds[0].description).split(fence);
        assert.equal(parts.length, 5);
        assert.match(parts[0], /A prototype[\s\S]*\*\*Key facts\*\*\n$/);
        assert.equal(parts[1], '\nPlace of origin: France\n');
        assert.equal(parts[2], '\n\n**Production history**\n');
        assert.equal(parts[3], '\nDesigned: 1975–1979\n');
        assert.match(parts[4], /1,365 views/);
        assert.ok(parts[4].includes(licenseLink));
      }
      if (display !== Display.NO_EMBED) {
        assert.equal(calls[1].route.path, '/utilities/fetch/media');
        assert.equal(calls[1].query.safe, true);
      }
      assert.equal(calls.length, display === Display.NO_EMBED ? 1 : 2);
    });
  }
}

test('caption fragments combine under a single localized heading', async t => {
  const sections = [article.sections[0], {heading: '', facts: [{label: 'Crew:', value: '4'}]}];
  const {sent} = await invoke(t, slash, Display.DEFAULT, {...article, sections}, 'es');
  const body = JSON.stringify(sent[0]);
  assert.equal(body.match(/Datos clave/g)?.length, 1);
  assert.ok(body.includes('**Place of origin**: France\\n**Crew**: 4'));
});

test('a photo-free article has a localized title accessory that links directly to the source', async t => {
  const url = 'https://es.wikipedia.org/wiki/AMX-32';
  const {sent, calls} = await invoke(t, slash, Display.DEFAULT, {...article, thumbnail: null, sections: [], url}, 'es');
  const [heading, ...rest] = sent[0].components[0].components;
  assert.equal(calls.length, 1);
  assert.deepEqual(heading.accessory, {type: 2, style: 5, label: 'Leer en Wikipedia', url});
  assert.ok(!rest.some(c => c.type === 12 || c.type === 24));
});

test('the embed license remains clickable when no statistics are available', async t => {
  const {sent} = await invoke(t, slash, Display.LEGACY, {
    ...article, contributors: null, edited: null, views_30d: null, sections: [],
  });
  const embed = sent[0].embeds[0];
  assert.ok(!embed.description.includes(fence));
  assert.ok(embed.description.endsWith(`\n-# ${licenseLink}`));
  assert.equal(embed.footer.text, 'Wikipedia');
});

for (const display of [Display.LEGACY, Display.NO_EMBED]) {
  test(`each fact block pads after the colon to align values in display ${display}`, async t => {
    const sections = [
      {heading: '', facts: [{label: 'Type', value: 'Tank'}, {label: 'Origin:', value: 'France'}]},
      {heading: 'Specifications', facts: [
        {label: 'Crew', value: '4'}, {label: 'Maximum speed', value: '65 km/h'},
        {label: '重量', value: '38 t'}, {label: 'Cafe\u0301', value: 'X'},
      ]},
    ];
    const {sent} = await invoke(t, slash, display, {...article, sections});
    const parts = (sent[0].content ?? sent[0].embeds[0].description).split(fence);
    assert.equal(parts[1], '\nType:   Tank\nOrigin: France\n');
    assert.equal(parts[3], '\nCrew:          4\nMaximum speed: 65 km/h\n重量:          38 t\nCafe\u0301:          X\n');
  });

  test(`fact blocks preserve punctuation and contain embedded fences in display ${display}`, async t => {
    const sections = [
      {heading: 'Example', facts: [{label: 'A_B', value: 'x * y'}]},
      {heading: 'Example', facts: [{label: 'Syntax', value: fence + 'js'}]},
    ];
    const {sent} = await invoke(t, slash, display, {...article, sections});
    const parts = (sent[0].content ?? sent[0].embeds[0].description).split(fence);
    assert.equal(parts.length, 3);
    assert.equal(parts[1].replaceAll('\u200b', ''), '\nA_B:    x * y\nSyntax: ' + fence + 'js\n');
    assert.ok(parts[2].includes(licenseLink));
  });
}

test('more than ten sections produce multiple native collapsibles', async t => {
  const sections = Array.from({length: 12}, (_, i) => ({...article.sections[0], heading: 'Group ' + i}));
  const {sent} = await invoke(t, slash, Display.DEFAULT, {...article, sections});
  const groups = sent[0].components[0].components.filter(c => c.type === 24);
  assert.deepEqual(groups.map(c => c.items.length), native ? [10, 2] : []);
  assert.match(JSON.stringify(sent[0]), /Group 11/);
});

for (const display of [Display.DEFAULT, Display.LEGACY, Display.NO_EMBED]) {
  test('a large infobox keeps the summary and includes all facts in display ' + display, async t => {
    const sections = Array.from({length: 12}, (_, i) => ({heading: 'Group ' + i,
      facts: Array.from({length: 3}, () => ({label: 'Model', value: String(i) + 'x'.repeat(198)}))}));
    const {sent, files} = await invoke(t, prefix, display, {...article, sections});
    assert.match(JSON.stringify(sent[0]), /A prototype/);
    assert.match(JSON.stringify(sent[0]), /Group 0/);
    const file = files.find(f => f.filename === 'wikipedia.txt');
    assert.match(file.value.toString(), /Group 11/);
    if (display !== Display.DEFAULT) {
      const body = sent[0].content ?? sent[0].embeds[0].description;
      assert.ok(body.includes('\n…\n' + fence));
      assert.ok(body.split(fence).at(-1).includes(licenseLink));
      assert.ok(!file.value.toString().includes(fence));
    }
    assert.ok(file.value.toString().endsWith(`Wikipedia • CC BY-SA 4.0 • ${licenseUrl}`));
    if (display === Display.NO_EMBED) assert.ok(sent[0].content.length <= 2000);
  });
}

test('a prefix lookup still shows the article when the bot cannot attach the thumbnail', async t => {
  const channel = {canEmbedLinks: true, canAttachFiles: false};
  const {calls, sent} = await invoke(t, prefix, Display.LEGACY, article, 'en', channel);
  assert.equal(calls.length, 1);
  assert.equal(sent[0].embeds[0].thumbnail, undefined);
  assert.equal(sent[0].embeds[0].title, article.title);
});

test('a missing article and a single text-only result have no page controls', async t => {
  const {sent} = await invoke(t, slash, Display.NO_EMBED, null, 'es');
  assert.match(sent[0].content, /No se encontró/);
  t.mock.restoreAll();
  const one = await invoke(t, slash, Display.NO_EMBED, {...article, sections: [], thumbnail: null}, 'pt-BR');
  assert.match(one.sent[0].content, /colaboradores/);
  assert.doesNotMatch(one.sent[0].content, /Dados principais/);
  assert.doesNotMatch(one.sent[0].content, /1\/1/);
});
