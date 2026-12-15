import { ClusterClient, ShardClient, Structures } from 'detritus-client';
import { ClientEvents } from 'detritus-client/lib/constants';

import { AppealEvent, postAppeal } from '../api/banappeals';
import { log } from '../log';
import CommunitySettingsStore from '../stores/communitysettings';
import { isAppealReply } from '../utils/banappeals';
import { Listener } from './listener';


async function relay(shard: ShardClient, message: Structures.Message): Promise<string> {
  const text = message.content.trim();
  if (!text || text.length > 1800 || message.attachments.size || message.stickerItems?.size) {
    return 'Nothing sent. Reply to the appeal prompt with text only, up to 1,800 characters.';
  }
  const result = await postAppeal({client: shard}, {
    kind: 'message', user_id: message.author.id, message_id: message.id,
    reply_to: message.messageReference!.messageId!, text,
  });
  switch (result.status) {
    case 'submitted': return 'Appeal submitted. Reply to the original prompt or the moderators’ latest message to follow up.';
    case 'delivered': return 'Follow-up delivered.';
    case 'duplicate': return '';
    case 'slow_down': return 'Nothing sent. Wait a couple of seconds and reply to the prompt again.';
    default: return 'This prompt is no longer active. Check your appeals in the dashboard.';
  }
}

class BanAppealsListener extends Listener {
  // Keep ban, leave, rejoin and unban events in gateway order for the same member.
  pending = new Map<string, Promise<void>>();

  record(shard: ShardClient, guildId: string, userId: string, event: AppealEvent) {
    const key = guildId + '.' + userId;
    const next = (this.pending.get(key) || Promise.resolve()).then(async () => {
      if (event === 'join' || event === 'leave') {
        const guild = await CommunitySettingsStore.getOrFetch({client: shard}, guildId);
        if (!guild?.discord?.settings.banAppealsDecay) return;
      }
      await postAppeal({client: shard}, {kind: 'event', guild_id: guildId, user_id: userId, event});
    }).catch(() => log.warn(`Could not record appeal ${event} in ${guildId}`)).finally(() => {
      if (this.pending.get(key) === next) this.pending.delete(key);
    });
    this.pending.set(key, next);
    return next;
  }

  create(cluster: ClusterClient) {
    return [
      cluster.subscribe(ClientEvents.GUILD_BAN_ADD, e => this.record(e.shard, e.guildId, e.user.id, 'ban')),
      cluster.subscribe(ClientEvents.GUILD_BAN_REMOVE, e => this.record(e.shard, e.guildId, e.user.id, 'unban')),
      cluster.subscribe(ClientEvents.GUILD_MEMBER_ADD, e => {
        if (!e.isDuplicate) return this.record(e.shard, e.guildId, e.userId, 'join');
      }),
      cluster.subscribe(ClientEvents.GUILD_MEMBER_REMOVE, e => {
        if (!e.isDuplicate) return this.record(e.shard, e.guildId, e.userId, 'leave');
      }),
      cluster.subscribe(ClientEvents.MESSAGE_CREATE, async ({message, shard}) => {
        if (!isAppealReply(message, shard.userId)) return;
        const feedback = await relay(shard, message).catch(() => 'I couldn’t confirm delivery. Check your appeal before retrying.');
        if (feedback) await message.reply(feedback).catch(() => {});
      }),
    ];
  }
}

export default new BanAppealsListener();
