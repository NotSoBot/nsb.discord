import { Command, Interaction } from 'detritus-client';
import { Markup } from 'detritus-client/lib/utils';

import { editGuildSettings } from '../../../api';
import { EmbedColors } from '../../../constants';
import CommunitySettingsStore from '../../../stores/communitysettings';
import { getTranslator } from '../../i18n';
import { displayReply } from '../../tools';


export const COMMAND_ID = 'server.prefixes.channel';

export interface CommandArgs {
  action?: 'list' | 'set' | 'add' | 'remove' | 'reset',
  prefix?: string,
}

export function parse(value = ''): CommandArgs {
  const input = value.trim();
  const match = /^(set|replace|add|remove|delete|reset|clear|list)(?:\s+([\s\S]*))?$/i.exec(input);
  if (!match) {
    return input ? {action: 'set', prefix: input} : {action: 'list'};
  }
  const action = match[1].toLowerCase();
  const prefix = match[2];
  switch (action) {
    case 'replace': return {action: 'set', prefix};
    case 'delete': return {action: 'remove', prefix};
    case 'clear': return {action: 'reset', prefix};
    case 'list': case 'set': case 'add': case 'remove': case 'reset': return {action, prefix};
    default: return {action: 'list'};
  }
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { translate } = await getTranslator(context);
  const guildId = context.guildId!;
  const channelId = context.channelId!;
  const prefix = args.prefix?.trim();
  const action = args.action ?? (prefix ? 'set' : 'list');
  const needsPrefix = action !== 'list' && action !== 'reset';
  if (needsPrefix !== !!prefix || (prefix && (prefix.length > 128 || /[\0\r\n]/.test(prefix)))) {
    return displayReply(context, {description: translate('prefixes_channel.usage')});
  }

  const settings = action === 'list'
    ? await CommunitySettingsStore.getOrFetch(context, guildId)
    : await editGuildSettings(context, guildId, {channelPrefix: {channel_id: channelId, action, prefix}});
  if (!settings) {
    return displayReply(context, {description: translate('blocked.server_fetch_failed')});
  }
  const prefixes = settings.prefixesFor(channelId);
  const active = prefixes?.length ? prefixes : Array.from(context.commandClient?.prefixes.custom ?? ['.']);
  return displayReply(context, {
    color: EmbedColors.DEFAULT,
    title: settings.channelPrefixes[channelId]?.length
      ? translate('prefixes_channel.override')
      : translate('prefixes_channel.inherited'),
    description: [
      ...active.map((value, i) => `${i + 1}. **${Markup.escape.all(value)}**`),
      translate('prefixes_channel.mentions'),
    ].join('\n'),
  });
}
