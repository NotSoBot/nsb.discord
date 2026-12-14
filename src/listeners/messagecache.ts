import type { ClusterClient, ShardClient } from 'detritus-client';
import { Timers } from 'detritus-utils';

import { COMMAND_EDIT_DURATION, GuildLoggerTypes } from '../constants';
import CommunitySettingsStore from '../stores/communitysettings';
import { Listener } from './listener';


// Detritus keeps the six-hour upper bound. Ordinary chat only has to outlive the command edit window.
// Check one shard at a time. The last-use index is oldest first, and peeking into the cache doesn't
// refresh the age of the messages we're trying to expire.
export function trimMessageCache(shard: ShardClient, now = Date.now()): number {
  const messages = shard.messages;
  const retain = new Map<string, boolean>();
  let removed = 0;
  for (const [id, used] of messages.lastUsed) {
    if (now - used <= COMMAND_EDIT_DURATION) break;
    const message = messages.cache.get(id);
    // Editing a public interaction reply after its webhook expires still needs the bot's message.
    if (!message || message.fromMe) continue;
    const guildId = message.guildId;
    if (guildId) {
      if (!retain.has(guildId)) {
        // Do not fetch or extend the lifetime of settings on a maintenance pass. If we haven't
        // seen this server's configuration, preserve delete and edit evidence until we know.
        const communityId = CommunitySettingsStore.discordServerIds.cache.get(guildId);
        const settings = communityId && CommunitySettingsStore.getForUpdateById(communityId);
        retain.set(guildId, !settings || settings.loggers.some(logger => logger.type === GuildLoggerTypes.MESSAGES));
      }
      if (retain.get(guildId)) continue;
    }
    // Also removes the channel and guild index entries.
    if (messages.delete(id)) removed++;
  }
  return removed;
}

class MessageCacheListener extends Listener {
  private interval = new Timers.Interval();

  create(cluster: ClusterClient) {
    let index = 0;
    this.interval.unref();
    this.interval.start(5000, () => {
      const shards = Array.from(cluster.shards.values());
      if (shards.length) trimMessageCache(shards[index++ % shards.length]);
    });
    return [];
  }

  stop(cluster: ClusterClient | ShardClient) {
    this.interval.stop();
    super.stop(cluster);
  }
}

export default new MessageCacheListener();
