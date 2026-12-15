import { Command, Interaction, Structures } from 'detritus-client';
import { MessageReferenceTypes } from 'detritus-client/lib/constants';

import { AppealAction, postAppeal } from '../api/banappeals';
import { getApiError } from '../api/errors';
import { UserError } from './errors';


export function parseAppealable(value: string): boolean {
  if (/^(true|false)$/i.test(value.trim())) {
    return value.trim().toLowerCase() === 'true';
  }
  throw new UserError('Use -appealable true or -appealable false.');
}

// Check locally before even sending a DM to the API. The API independently checks the prompt ID and sender.
export function isAppealReply(message: Structures.Message, botId: string): boolean {
  if (message.guildId || message.author.bot || message.webhookId || !message.isReply || message.channel?.isDmGroup) {
    return false;
  }
  const reference = message.messageReference;
  const parent = reference?.message;
  return !!reference?.messageId && reference.type !== MessageReferenceTypes.FORWARD &&
    !!parent && parent.author.id === botId && parent.channelId === message.channelId &&
    parent.content.startsWith('**Ban appeal · ');
}

export async function startAppeal(context: Command.Context | Interaction.InteractionContext, guildId: string): Promise<string | null> {
  if (!/^\d{16,19}$/.test(guildId) || (context instanceof Command.Context && context.channel?.isDmGroup)) {
    return 'DM me `.appeal <server ID>` or choose a server in https://notsobot.com/dashboard/reports?tab=appeals';
  }
  try {
    const result = await postAppeal(context, {kind: 'start', user_id: context.userId, guild_id: guildId});
    if (result.sent) return null;
    if (result.status === 'waiting') return `You can appeal <t:${result.opens_at}:R>.`;
    if (result.status === 'exhausted') return 'You have used all your attempts for this ban.';
    return 'No appeal is available for your account in that server.';
  } catch (error) {
    const info = await getApiError(error);
    if (info?.status === 429) return 'Check your recent messages or try again in a minute.';
    return 'I couldn’t start an appeal. Check the server ID and your DM settings.';
  }
}

export async function handleAppeal(
  context: Command.Context | Interaction.InteractionContext, action: AppealAction, text: string,
): Promise<string> {
  if (!context.guildId || !context.channelId || !context.member?.canBanMembers || !context.channel?.isGuildThread) {
    return 'Use this in an appeal thread with the Ban Members permission.';
  }
  if (!['reply', 'deny', 'block', 'approve'].includes(action) || (!text && action === 'reply') || text.length > 1800) {
    return 'Choose reply, deny, block or approve. A reply needs a message of up to 1,800 characters.';
  }
  const result = await postAppeal(context, {kind: 'action', action, text, guild_id: context.guildId,
    thread_id: context.channelId, moderator_id: context.userId});
  if (result.status === 'delivered') return 'Reply delivered in Discord DMs.';
  if (result.status === 'closed' || result.status === 'closed_no_dm') {
    const decision = action === 'approve' ? 'Approved and unbanned.' : action === 'block' ? 'Denied. Further appeals blocked for this ban.' : 'Appeal denied.';
    return decision + (result.status === 'closed_no_dm' ? ' I couldn’t DM the decision.' : ' Decision sent by DM.');
  }
  return 'This thread has no matching open appeal.';
}
