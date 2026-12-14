import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { Permissions } = require('detritus-client/lib/constants');
const AddRole = require('../lib/commands/prefixed/moderation/addrole.js').default;
const RemoveRole = require('../lib/commands/prefixed/moderation/removerole.js').default;
const i18n = require('../lib/utils/i18n');
const tools = require('../lib/utils/tools');
const add = new AddRole({});
const remove = new RemoveRole({});

const roleId = '300505364032389122';
const a = '300505364032389123';
const b = '300505364032389124';
const press = (userId = 'manager') => ({userId, respond: async () => {}});
const buttons = payload => payload.components.components[0].components;

function setup(t) {
  const translator = i18n.getTranslatorForLanguage(i18n.Languages.ENGLISH);
  t.mock.method(i18n, 'getTranslator', async () => translator);
  t.mock.method(i18n, 'getCachedGuildTranslator', () => translator);
  t.mock.method(tools, 'displayReply', async (_, payload) => payload);
  t.mock.method(tools, 'renderDisplay', async (_, payload) => payload);
  const changes = [];
  const member = (id, position = 1) => ({
    id, position, roles: new Set(), canManageRoles: true,
    canEditRole: role => role.position < position,
    canEdit: target => target.position < position,
    addRole: async (idRole, {reason}) => changes.push(['add', id, idRole, reason]),
    removeRole: async (idRole, {reason}) => changes.push(['remove', id, idRole, reason]),
  });
  const role = {id: roleId, name: 'Game Night', mention: `<@&${roleId}>`, position: 2, permissions: 0n};
  const manager = member('manager', 4);
  const me = {...member('me', 5), bot: true};
  const list = [member(a), member(b), manager, me, {...member('robot'), bot: true}, member('peer', 4), {...member('owner'), isOwner: true}];
  const members = new Map(list.map(m => [m.id, m]));
  members.length = members.size;
  const roles = new Map([[roleId, role]]);
  roles.filter = predicate => [...roles.values()].filter(predicate);
  const guild = {id: 'guild', members, roles, me, isReady: true, memberCount: list.length};
  const edits = [];
  const message = {canEdit: true, edit: async payload => {edits.push(payload); return payload;}};
  const context = {
    userId: manager.id, user: {id: manager.id, username: 'Alice'}, guild,
    reply: async payload => ({...message, ...payload}),
  };
  return {role, manager, members, guild, context, changes, edits};
}

test('both commands require Manage Roles in a guild, including for client owners', () => {
  assert.deepEqual([add.name, remove.name], ['addrole', 'removerole']);
  for (const command of [add, remove]) {
    assert.equal(command.disableDm, true);
    assert.equal(command.permissionsIgnoreClientOwner, false);
    assert.deepEqual(command.permissions, [Permissions.MANAGE_ROLES]);
    assert.deepEqual(command.permissionsClient, [Permissions.MANAGE_ROLES]);
  }
});

test('explicit users are deduplicated, scoped, and only confirmed by the invoker once', async t => {
  const {context, changes, edits, members} = setup(t);
  members.get(b).roles.add(roleId);
  const prompt = await add.run(context, {text: `"Game Night" <@!${a}> ${a} <@${b}>`});
  assert.match(prompt.title, /Add role to 1 /);
  assert.ok(prompt.description.includes(a) && !prompt.description.includes(b));
  const [yes, no] = buttons(prompt);
  await no.run(press('other'));
  await yes.run(press('other'));
  assert.deepEqual(changes, []);
  await Promise.all([yes.run(press()), yes.run(press())]);
  assert.deepEqual(changes, [['add', a, roleId, 'Bulk role change by Alice (manager)']]);
  assert.match(edits[0].description, /0\/1 processed/);
  assert.match(edits.at(-1).description, /1 changed/);
  assert.equal(edits.at(-1).components, undefined);
});

test('missing, mixed, unknown or ambiguous targets and incomplete guilds never produce a prompt', async t => {
  const {context, guild, role} = setup(t);
  guild.roles.set('duplicate', {...role, id: 'duplicate'});
  for (const text of [roleId, `${roleId} all ${a}`, `${roleId} <@&${a}>`, 'Game all', '"Game Night" all']) {
    assert.equal((await add.run(context, {text})).components, undefined);
  }
  guild.memberCount++;
  assert.match((await add.run(context, {text: `${roleId} all`})).description, /full member list/);
});

test('protects managed, everyone and high roles and checks each manager', async t => {
  const {context, guild, role, manager} = setup(t);
  const check = async () => assert.match((await add.run(context, {text: `${roleId} all`})).description, /Manage Roles/);
  role.managed = true;
  await check();
  role.managed = false;
  role.position = 4;
  await check();
  manager.isOwner = true;
  role.position = 5;
  await check();
  role.position = 2;
  guild.me.canManageRoles = false;
  await check();
  guild.me.canManageRoles = true;
  guild.id = roleId;
  await check();
});

test('all excludes bots, owner, self and peers and rechecks membership at each step', async t => {
  const {members, context, changes, role, edits} = setup(t);
  for (const member of members.values()) member.roles.add(roleId);
  const prompt = await remove.run(context, {text: `${role.mention} all`});
  assert.match(prompt.title, /Remove role from 2 /);
  members.get(b).position = 4;
  await buttons(prompt)[0].run(press());
  assert.deepEqual(changes, [['remove', a, roleId, 'Bulk role change by Alice (manager)']]);
  assert.match(edits.at(-1).description, /1 changed • 1 skipped/);
});

test('expired, cancelled and stale prompts cannot apply role changes', async t => {
  const {context, changes, role, manager} = setup(t);
  for (const invalidate of [
    prompt => prompt.components.onTimeout(),
    prompt => buttons(prompt)[1].run(press()),
    () => {role.permissions++;},
    () => {manager.canManageRoles = false;},
  ]) {
    const prompt = await add.run(context, {text: `${roleId} all`});
    await invalidate(prompt);
    await buttons(prompt)[0].run(press());
  }
  assert.deepEqual(changes, []);
});

test('Stop and cancel hold the shared guild lock through an in-flight request; old buttons cannot stop new runs', async t => {
  const {context, members, edits, changes} = setup(t);
  const text = `${roleId} all`;
  let oldStop;
  for (const mode of ['stop', 'cancel', 'complete']) {
    const started = Promise.withResolvers();
    const pending = Promise.withResolvers();
    members.get(a).addRole = async () => {started.resolve(); await pending.promise;};
    const prompt = await add.run(context, {text});
    const running = buttons(prompt)[0].run(press());
    await started.promise;
    const [stop] = buttons(edits.at(-1));
    await stop.run(press('other'));
    if (oldStop) await oldStop.run(press());
    if (mode === 'stop') await stop.run(press());
    if (mode === 'cancel') await add.run(context, {text: 'cancel'});
    assert.match((await remove.run(context, {text})).description, /already running/);
    pending.resolve();
    await running;
    assert.match(edits.at(-1).description, mode === 'complete' ? /2 changed/ : /Stopped.*\n1\/2 processed/);
    oldStop = stop;
  }
  assert.equal(changes.length, 1);
});

test('member departures continue, failed permissions halt, and the next run can start', async t => {
  const {context, members, edits} = setup(t);
  for (const statusCode of [404, 403]) {
    members.get(a).addRole = async () => {throw {response: {statusCode}};};
    const prompt = await add.run(context, {text: `${roleId} all`});
    await buttons(prompt)[0].run(press());
    assert.match(edits.at(-1).description, statusCode === 404 ? /2\/2 processed.*1 failed/ : /1\/2 processed.*1 failed/);
  }
});

test('progress updates between requests, and earlier prompts expire after another run', async t => {
  const {context, changes, edits, members} = setup(t);
  const {parsed} = await add.getArgs({content: '"Game Night" all'}, context);
  const earlier = await add.run(context, parsed);
  const later = await add.run(context, parsed);
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const original = members.get(a).addRole;
  members.get(a).addRole = async (...args) => {
    now += 5100;
    await original(...args);
  };
  await buttons(later)[0].run(press());
  assert.match(edits[1].description, /1\/2 processed/);
  await buttons(earlier)[0].run(press());
  assert.match(edits.at(-1).description, /expired/);
  assert.equal(changes.length, 2);
});
