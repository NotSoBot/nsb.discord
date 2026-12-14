import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { Command, Interaction } = require('detritus-client');
const { Permissions } = require('detritus-client/lib/constants');
const Warnings = require('../lib/commands/prefixed/moderation/warnings.js').default;
const Moderation = require('../lib/commands/interactions/slash/moderation/index.js').default;
const api = require('../lib/api');
const i18n = require('../lib/utils/i18n');
const { Paginator } = require('../lib/utils/paginator');

const moderation = new Moderation();
const warnings = moderation.options.find(option => option.name === 'warnings');
const list = warnings.options.find(option => option.name === 'list');
const prefix = new Warnings({});

for (const command of [prefix, list]) {
  test(`${command.fullName} lets regular members see user and server warnings`, async t => {
    assert.ok(!command.permissions?.length);
    const member = {id: '100000000000000001'};
    const user = {id: '100000000000000002', username: 'target', mention: '<@100000000000000002>'};
    const guildId = '100000000000000003';
    const channel = {can: () => false};
    function context() {
      if (command === list) {
        const interaction = {guildId, channel, member, user: member, userId: member.id, data: {fullName: list.fullName}};
        return new Interaction.InteractionContext({}, interaction, moderation, list);
      }
      const ctx = new Command.Context({guildId, channel, member, author: member}, null, {});
      ctx.command = prefix;
      return ctx;
    }

    t.mock.method(i18n, 'getTranslator', async () => i18n.getTranslatorForLanguage(i18n.Languages.ENGLISH));
    t.mock.method(Paginator.prototype, 'start', async function () { return this; });
    const fetch = t.mock.method(api, 'fetchGuildWarnings', async (_ctx, _guildId, {limit, userId}) => ({
      warnings: Array.from({length: userId ? 1 : limit}, (_, i) => ({
        id: String(i + 1), user_id: user.id, moderator_id: member.id,
        reason: `Reason ${i + 1}`, created: new Date().toISOString(),
      })),
      active: 1, count: 1, window: 86400,
    }));

    await command.run(context(), {user});
    assert.equal(fetch.mock.calls[0].arguments[1], guildId);
    assert.equal(fetch.mock.calls[0].arguments[2].userId, user.id);

    const server = await command.run(context(), {});
    assert.equal(fetch.mock.callCount(), 2);
    assert.equal(fetch.mock.calls[1].arguments[1], guildId);
    assert.deepEqual(fetch.mock.calls[1].arguments[2], {limit: 100, userId: undefined});
    assert.equal(server.pageLimit, 20);
    assert.match(server.onPage(20).display.description, /Reason 100/);
  });
}

test('issuing, removing and clearing warnings still require Timeout Members', () => {
  for (const name of ['warn', 'warnings.remove', 'warnings.clear']) {
    const PrefixCommand = require(`../lib/commands/prefixed/moderation/${name}.js`).default;
    const group = name === 'warn' ? moderation : warnings;
    const slash = group.options.find(option => option.name === name.split('.').at(-1));
    for (const command of [new PrefixCommand({}), slash]) {
      assert.deepEqual(command.permissions, [Permissions.MODERATE_MEMBERS]);
      assert.equal(command.permissionsIgnoreClientOwner, false);
    }
  }
});
