import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, test } from 'node:test';

const require = createRequire(import.meta.url);
const { Interaction } = require('detritus-client');
const {
  ApplicationCommandTypes,
  ChannelTypes,
  LOCAL_GUILD_ID,
  Permissions,
} = require('detritus-client/lib/constants');

const { CommunitySettings } = require('../lib/api/structures/communitysettings.js');
const CommunitySettingsStore = require('../lib/stores/communitysettings.js').default;
const DecoyStore = require('../lib/stores/decoys.js').default;
const UserStore = require('../lib/stores/users.js').default;
const UserSettingsStore = require('../lib/stores/usersettings.js').default;
const { UserSettingsApplicationCommandResponseTypes } = require('../lib/constants.js');
const {
  canLaunchEditorHere,
  markChecksIncomplete,
} = require('../lib/commands/interactions/basecommand.js');
const {
  announceLaunch,
  refuseCommandLaunch,
} = require('../lib/utils/editoractivity.js');


const EDITOR_CMD_ID = '100000000000000010';
const MESS_AROUND_CMD_ID = '100000000000000011';
const GAMES_CMD_ID = '100000000000000012';

const savedDecoyLoaderState = DecoyStore.loader.state;

function resetStores() {
  UserStore.clear();
  UserStore.lastSynced.clear();
  UserSettingsStore.clear();
  UserSettingsStore.lastKnown.clear();
  CommunitySettingsStore.clear();
  CommunitySettingsStore.lastKnown.clear();
  CommunitySettingsStore.failedFetches.clear();
  DecoyStore.clear();
  DecoyStore.channelIds.clear();
  DecoyStore.loader.state = savedDecoyLoaderState;
}

function makeCommunityPayload(id, guildId) {
  return {
    blocked: false,
    blocked_reason: null,
    blocked_until: null,
    custom_name: 'Test Server',
    discord: {
      community_id: id,
      disabled_logger_events: 0,
      guild_id: guildId,
      icon: null,
      icon_url: null,
      kind: 'guild',
      loggers: [],
      music: null,
      name: 'Test Server',
      prefixes: [],
      rules: [],
      settings: {
        ban_clean: 0,
        moderation_dm_disabled: 0,
        music_dj_role_id: null,
        prefix_command_permissions: 0,
        rules_admin_bypass: true,
        warnings_actions: [],
        warnings_auto: [],
        warnings_auto_exempt: null,
        warnings_expire: 0,
        warnings_window: 0,
      },
    },
    discord_guild_id: guildId,
    features: [],
    icon: null,
    icon_url: null,
    id,
    locale: 'en-US',
    name: 'Test Server',
    primary_platform: 'discord',
    settings: {
      auto_embed: [],
      auto_embed_gallery: 0,
      auto_embed_members: false,
      auto_embed_screenshot: false,
      auto_embed_text: false,
    },
  };
}

function seedUserAndGuild({
  userId = '200000000000000001',
  notsoUserId = '200000000000000002',
  guildId = '300000000000000001',
  communityId = '300000000000000002',
  responseType = UserSettingsApplicationCommandResponseTypes.AUTOMATIC,
} = {}) {
  UserStore.insert({
    avatar: null,
    avatar_url: null,
    blocked: false,
    blocked_reason: null,
    blocked_until: null,
    bot: false,
    channel_id: null,
    discord_id: userId,
    discriminator: '0',
    display_name: 'tester',
    flags: 0,
    id: notsoUserId,
    premium_type: 0,
    username: 'tester',
    settings: {
      application_command_response_type: responseType,
      discord_id: null,
      fallbacks_media_image: 0,
      file_upload_threshold: 0,
      file_upload_type: 0,
      file_vanity: null,
      locale: 'en-US',
      media_font: null,
      ml_diffusion_model: null,
      ml_llm_memory_disabled: false,
      ml_llm_model: null,
      ml_llm_personality: null,
      post_gallery: 0,
      response_display: 0,
      search_provider_images: null,
      search_provider_web: null,
      timezone: null,
      tts_voice: null,
      units: 0,
      user_id: notsoUserId,
    },
  });
  CommunitySettingsStore.insert(new CommunitySettings(makeCommunityPayload(communityId, guildId)));
}

function makeInteractionContext({
  guildId = '300000000000000001',
  channelId = '400000000000000001',
  userId = '200000000000000001',
  invokedCommandId = MESS_AROUND_CMD_ID,
  isFromGuildInstall = false,
  isBotPresent = true,
  responded = false,
  blockedByRule = false,
  permissionsHas = true,
  fillPermissions = async () => {},
  isAllowed = () => true,
} = {}) {
  const respondCalls = [];
  const createMessageCalls = [];
  const context = Object.create(Interaction.InteractionContext.prototype);
  const nowSnowflake = ((BigInt(Date.now()) - 1420070400000n) << 22n).toString();

  const props = {
    applicationId: '500000000000000001',
    channel: { id: channelId, isDm: false, type: ChannelTypes.GUILD_TEXT },
    channelId,
    client: {
      applicationCommandPermissions: {
        fill: fillPermissions,
        has: () => permissionsHas,
        isAllowed,
      },
      commandClient: { commands: [] },
      rest: {
        deleteMessage: async () => {},
        deleteWebhookTokenMessage: async () => {},
      },
    },
    command: { launchesActivity: true },
    guildId,
    interaction: {
      channel: { type: ChannelTypes.GUILD_TEXT },
      data: { id: invokedCommandId },
      id: nowSnowflake,
      locale: 'en-US',
      token: 'interaction-token',
    },
    interactionCommandClient: {
      commands: [
        { type: ApplicationCommandTypes.CHAT_INPUT, name: 'editor', ids: new Map([[LOCAL_GUILD_ID, EDITOR_CMD_ID]]) },
        { type: ApplicationCommandTypes.CHAT_INPUT, name: 'mess-around', ids: new Map([[LOCAL_GUILD_ID, MESS_AROUND_CMD_ID]]) },
        { type: ApplicationCommandTypes.CHAT_INPUT, name: 'games', ids: new Map([[LOCAL_GUILD_ID, GAMES_CMD_ID]]) },
      ],
    },
    interactionId: nowSnowflake,
    invoker: { launchesActivity: true },
    isBotPresent,
    isFromGuildInstall,
    member: {
      canAdministrator: false,
      id: userId,
      isOwner: false,
      nick: null,
      permissions: Permissions.SEND_MESSAGES | Permissions.USE_EXTERNAL_APPS,
      roles: new Map(),
    },
    metadata: {
      started: Date.now(),
      ...(blockedByRule ? { blockedByRule: true } : {}),
    },
    responded,
    user: {
      globalName: 'Tester',
      id: userId,
      isClientOwner: false,
      username: 'tester',
    },
    userId,
    createMessage: async (payload) => {
      createMessageCalls.push(payload);
      return { id: '600000000000000001' };
    },
    respond: async (type, data) => {
      respondCalls.push({ type, data });
      context.responded = true;
    },
  };
  for (const [key, value] of Object.entries(props)) {
    Object.defineProperty(context, key, {
      configurable: true,
      enumerable: true,
      value,
      writable: true,
    });
  }

  return { context, createMessageCalls, respondCalls };
}

beforeEach(() => {
  resetStores();
  DecoyStore.loader.state = { status: 'loaded' };
});

afterEach(() => {
  resetStores();
});


test('refuseCommandLaunch lets activity commands launch in command-permission-blocked and rule-blocked channels', async () => {
  seedUserAndGuild({ guildId: '300000000000000010', communityId: '300000000000000011' });

  for (const [surface, invokedCommandId] of [
    ['entry_point', MESS_AROUND_CMD_ID],
    ['command', EDITOR_CMD_ID],
    ['games', GAMES_CMD_ID],
  ]) {
    const blockedByPerm = makeInteractionContext({
      guildId: '300000000000000010',
      channelId: '400000000000000010',
      invokedCommandId,
      isFromGuildInstall: false,
      isAllowed: () => false,
    });
    assert.equal(await refuseCommandLaunch(blockedByPerm.context, surface), false);
    assert.equal(blockedByPerm.respondCalls.length, 0);

    const blockedByRule = makeInteractionContext({
      guildId: '300000000000000010',
      channelId: '400000000000000010',
      invokedCommandId,
      isFromGuildInstall: true,
      blockedByRule: true,
    });
    assert.equal(await refuseCommandLaunch(blockedByRule.context, surface), false);
    assert.equal(blockedByRule.respondCalls.length, 0);
  }
});


test('refuseCommandLaunch still refuses decoy channels with a private reply', async () => {
  const guildId = '300000000000000020';
  const channelId = '400000000000000020';
  seedUserAndGuild({ guildId, communityId: '300000000000000021' });
  DecoyStore.set(guildId, { guild_id: guildId, channel_id: channelId });
  DecoyStore.channelIds.set(channelId, guildId);

  const { context, respondCalls } = makeInteractionContext({
    guildId,
    channelId,
    invokedCommandId: MESS_AROUND_CMD_ID,
  });
  assert.equal(await refuseCommandLaunch(context, 'entry_point'), true);
  assert.equal(respondCalls.length, 1);
});


test('canLaunchEditorHere allows blocked channels and refuses decoy channels', () => {
  const guildId = '300000000000000030';
  const normalChannelId = '400000000000000030';
  const decoyChannelId = '400000000000000031';
  seedUserAndGuild({ guildId, communityId: '300000000000000032' });

  const blockedPerm = makeInteractionContext({
    guildId,
    channelId: normalChannelId,
    isFromGuildInstall: false,
    isAllowed: () => false,
  });
  assert.equal(canLaunchEditorHere(blockedPerm.context), true);

  const blockedRule = makeInteractionContext({
    guildId,
    channelId: normalChannelId,
    blockedByRule: true,
  });
  assert.equal(canLaunchEditorHere(blockedRule.context), true);

  DecoyStore.set(guildId, { guild_id: guildId, channel_id: decoyChannelId });
  DecoyStore.channelIds.set(decoyChannelId, guildId);
  const decoy = makeInteractionContext({
    guildId,
    channelId: decoyChannelId,
  });
  assert.equal(canLaunchEditorHere(decoy.context), false);
});


test('announceLaunch stays silent in rule-blocked, permission-blocked, failed-permission, and incomplete-check runs', async () => {
  // 1. NotSoBot server rule blocked (context.metadata.blockedByRule)
  {
    const guildId = '300000000000000040';
    seedUserAndGuild({ guildId, communityId: '300000000000000041' });
    const { context, createMessageCalls } = makeInteractionContext({
      guildId,
      channelId: '400000000000000040',
      invokedCommandId: MESS_AROUND_CMD_ID,
      isFromGuildInstall: true,
      blockedByRule: true,
      responded: true,
    });
    await announceLaunch(context, 'instance-rule-blocked', 'entry_point');
    assert.equal(createMessageCalls.length, 0);
  }

  // 2. User-install run where /mess-around is disallowed by Discord command permissions (even if /editor is allowed)
  {
    const guildId = '300000000000000042';
    seedUserAndGuild({ guildId, communityId: '300000000000000043' });
    const { context, createMessageCalls } = makeInteractionContext({
      guildId,
      channelId: '400000000000000042',
      invokedCommandId: MESS_AROUND_CMD_ID,
      isFromGuildInstall: false,
      responded: true,
      isAllowed: (_g, ids) => !ids.includes(MESS_AROUND_CMD_ID),
    });
    await announceLaunch(context, 'instance-perm-blocked', 'entry_point');
    assert.equal(createMessageCalls.length, 0);
  }

  // 3. User-install run where command permissions fail to load with 500 (fail-closed)
  {
    const guildId = '300000000000000044';
    seedUserAndGuild({ guildId, communityId: '300000000000000045' });
    const { context, createMessageCalls } = makeInteractionContext({
      guildId,
      channelId: '400000000000000044',
      invokedCommandId: EDITOR_CMD_ID,
      isFromGuildInstall: false,
      responded: true,
      permissionsHas: false,
      fillPermissions: async () => {
        throw Object.assign(new Error('Internal Server Error'), { response: { statusCode: 500 } });
      },
    });
    await announceLaunch(context, 'instance-perm-500', 'command');
    assert.equal(createMessageCalls.length, 0);
  }

  // 4. Incomplete checks (areChecksIncomplete)
  {
    const guildId = '300000000000000046';
    seedUserAndGuild({ guildId, communityId: '300000000000000047' });
    const { context, createMessageCalls } = makeInteractionContext({
      guildId,
      channelId: '400000000000000046',
      invokedCommandId: MESS_AROUND_CMD_ID,
      isFromGuildInstall: true,
      responded: true,
    });
    markChecksIncomplete(context);
    await announceLaunch(context, 'instance-incomplete', 'entry_point');
    assert.equal(createMessageCalls.length, 0);
  }
});


test('announceLaunch posts launch message when channel is allowed and checks completed', async () => {
  const guildId = '300000000000000050';
  seedUserAndGuild({ guildId, communityId: '300000000000000051' });
  const { context, createMessageCalls } = makeInteractionContext({
    guildId,
    channelId: '400000000000000050',
    invokedCommandId: MESS_AROUND_CMD_ID,
    isFromGuildInstall: false,
    responded: true,
    isAllowed: () => true,
  });

  await announceLaunch(context, 'instance-allowed', 'entry_point');
  assert.equal(createMessageCalls.length, 1);
  assert.ok(createMessageCalls[0].content.includes('Tester'));
});
