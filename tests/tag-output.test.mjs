import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {parse, PrivateVariables, TagError} = require('../lib/utils/tags');
const {parseComponentFromData} = require('../lib/utils/tags/tools');

function run(script, files = []) {
  // Supply a deadline so the parser never fetches a user's subscription tier.
  const variables = {[PrivateVariables.DEADLINE]: Date.now() + 5000};
  return parse({userId: '1', maxAttachmentSize: 1e6}, script, '', variables, undefined, undefined, files);
}

const button = {type: 2, label: 'Open'};
const menu = {type: 3, options: [{label: 'One', value: '1'}]};
const row = (...components) => parseComponentFromData({type: 1, components});

test('a select occupies its entire row, including standalone menus wrapped by the client', async () => {
  assert.equal(row(menu).components.length, 1);
  assert.equal(row(...Array(5).fill(button)).components.length, 5);
  for (const children of [[menu, menu], [button, menu], [menu, button]]) {
    assert.throws(() => row(...children), /only component/i);
  }
  const script = `{componentjson:${JSON.stringify(menu)}}`.repeat(5);
  assert.equal((await run(script)).components.components.length, 5);
  await assert.rejects(run(script + `{componentjson:${JSON.stringify(button)}}`), /5 action/i);
});

test('link buttons keep labels and require valid destinations and visible content', () => {
  const link = {...button, url: 'https://example.com/'};
  assert.deepEqual(parseComponentFromData(link), {...link, style: 5});
  assert.equal(parseComponentFromData({type: 2, emoji: '🐟', url: link.url}).emoji.name, '🐟');
  assert.equal(parseComponentFromData({...button, style: '6'}).style, 1);
  for (const data of [{...link, label: ' '}, {...link, run: 'hello'}, {...button, style: 5},
    {...button, url: 'bad'}, {...button, url: 'javascript:alert(1)'}, {...button, url: link.url + 'x'.repeat(512)}]) {
    assert.throws(() => parseComponentFromData(data), TagError);
  }
});

const embed = data => `{embedjson:${JSON.stringify(data)}}`;
const page = data => `{pagejson:${JSON.stringify({embed: data})}}`;

test('individual embed limits and field count apply to tags and pages', async () => {
  const field = {name: 'N', value: 'V'};
  for (const [key, max, make] of [
    ['title', 256, title => ({title})],
    ['description', 4096, description => ({description})],
    ['author.name', 256, name => ({author: {name}})],
    ['footer.text', 2048, text => ({footer: {text}})],
    ['fields[0].name', 256, name => ({fields: [{...field, name}]})],
    ['fields[0].value', 1024, value => ({fields: [{...field, value}]})],
  ]) {
    const value = 'x'.repeat(max);
    assert.equal((await run(embed(make(value)))).embeds.length, 1);
    for (const format of [embed, page]) {
      await assert.rejects(run(format(make(value + 'x'))), error => error instanceof TagError && error.message.includes(key));
    }
  }
  assert.equal((await run(embed({fields: Array(25).fill(field)}))).embeds.length, 1);
  await assert.rejects(run(embed({fields: Array(26).fill(field)})), /25 fields/);
});

test('the 6000 character budget is shared between embeds but separate per page', async () => {
  const data = {description: 'x'.repeat(3000)};
  assert.equal((await run(embed(data).repeat(2))).embeds.length, 2);
  await assert.rejects(run(embed(data).repeat(2) + embed({title: 'x'})), /6000/);
  assert.equal((await run(page(data).repeat(3))).pages.length, 3);
});

test('renaming counts the extension and exactly one spoiler prefix before mutating a file', async () => {
  const file = {buffer: 'data', filename: 'old.txt', spoiler: true};
  const name = 'x'.repeat(244);
  await assert.rejects(run(`{setfilename:1|${name}x}`, [file]), /256/);
  assert.equal(file.filename, 'old.txt');
  for (const prefix of ['', 'SPOILER_']) {
    await run(`{setfilename:1|${prefix}${name}}`, [file]);
    assert.equal(file.filename, prefix + name + '.txt');
  }
});
