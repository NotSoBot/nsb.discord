import { ClusterClient, Structures } from 'detritus-client';
import { SocketStates } from 'detritus-client/lib/constants';
import { guildIdToShardId } from 'detritus-client/lib/utils';

import { isSnowflakeString } from './ids';
import { getClusterStartup } from './utils/clusterstartup';


export const ClusterCalls = {
  EMOJIS: 'search.emojis',
  GUILD_COUNTS: 'guild.counts',
  INFORMATION: 'cluster.information',
  MEMORY: 'cluster.memory',
  REFRESH: 'commands.refresh',
  SHARED_GUILDS: 'user.sharedGuilds',
} as const;


// Register before the first shard connects. A command refresh replaces the handlers on the same client.
export function registerClusterCalls(cluster: ClusterClient): void {
  cluster.calls.set(ClusterCalls.INFORMATION, getInformation);
  cluster.calls.set(ClusterCalls.MEMORY, () => process.memoryUsage());
  cluster.calls.set(ClusterCalls.EMOJIS, findEmojis);
  cluster.calls.set(ClusterCalls.SHARED_GUILDS, sharedGuilds);
  cluster.calls.set(ClusterCalls.GUILD_COUNTS, guildCounts);
  cluster.calls.set(ClusterCalls.REFRESH, (worker, voice: boolean, ...extra) => {
    if (typeof voice !== 'boolean' || extra.length) {
      throw new TypeError('Expected a boolean voice option');
    }
    const startup = getClusterStartup();
    if (startup && startup.phase !== 'ready') {
      return {clusterId: worker.clusterId, phase: startup.phase, skipped: true, stage: startup.stage};
    }
    // Resolve the current implementation locally. Callers can only choose whether to reload voice.
    const refresh: typeof import('./utils/formatter/commands/owner.refresh') = require('./utils/formatter/commands/owner.refresh');
    return refresh.refreshCommands(worker, voice);
  });
}


function guildCounts(cluster: ClusterClient, guildId: string) {
  if (!isSnowflakeString(guildId)) {
    throw new TypeError('Expected a guild ID');
  }
  const shard = cluster.shards.get(guildIdToShardId(guildId, cluster.shardCount));
  const guild = shard?.guilds.get(guildId);
  return guild ? {
    memberCount: guild.memberCount,
    presenceCount: guild.presences.length,
    soundboardSoundCount: guild.soundboardSounds.length,
    voiceStateCount: guild.voiceStates.length,
  } : null;
}

export type GuildCounts = NonNullable<ReturnType<typeof guildCounts>>;


function findEmojis(cluster: ClusterClient, name: string, isSnowflake: boolean) {
  if (typeof name !== 'string' || name.length <= 2 || typeof isSnowflake !== 'boolean') {
    throw new TypeError('Expected an emoji name or ID');
  }
  const emojis: Array<Structures.Emoji> = [];
  for (const shard of cluster.shards.values()) {
    if (isSnowflake) {
      const emoji = shard.emojis.get(null, name);
      if (emoji) {
        emojis.push(emoji);
      }
    } else {
      for (const emoji of shard.emojis.values()) {
        if (emoji.name && emoji.name.toLowerCase().includes(name)) {
          emojis.push(emoji);
        }
      }
    }
  }
  return emojis;
}


function sharedGuilds(cluster: ClusterClient, userId: string) {
  if (!isSnowflakeString(userId)) {
    throw new TypeError('Expected a user ID');
  }
  return Array.from(cluster.shards.values()).flatMap((shard) => {
    return shard.guilds.filter((guild) => guild.members.has(userId)).map((guild) => {
      // counted instead of sorting every member of every shared server, this runs on each cluster's event loop
      const member = guild.members.get(userId)!;
      let joinPosition = 1;
      for (const other of guild.members.values()) {
        if (other.joinedAtUnix < member.joinedAtUnix) {
          joinPosition++;
        }
      }
      return {
        guild: {
          description: guild.description,
          features: guild.features,
          icon: guild.icon,
          id: guild.id,
          member_count: guild.memberCount,
          name: guild.name,
          owner_id: guild.ownerId,
          preferred_locale: guild.preferredLocale,
          premium_subscription_count: guild.premiumSubscriptionCount,
          premium_tier: guild.premiumTier,
          region: guild.region,
          roles: guild.roles,
          vanity_url_code: guild.vanityUrlCode,
        },
        joinPosition,
        member,
        owner: guild.owner || {id: guild.ownerId},
      };
    });
  });
}

export type SharedGuild = ReturnType<typeof sharedGuilds>[number];


export interface ClusterInformation {
  memory: {
    external: number,
    heapTotal: number,
    heapUsed: number,
    rss: number,
  },
  objects: ClusterObjectInformation,
  ramUsage: number,
  shardsIdentified: number,
}

export interface ClusterObjectInformation {
  applicationEmojis: number,
  applications: number,
  channels: number,
  channelThreads: number,
  emojis: number,
  events: number,
  guilds: number,
  guildScheduledEvents: number,
  members: number,
  memberCount: number,
  messages: number,
  permissionOverwrites: number,
  presences: number,
  presenceActivities: number,
  relationships: number,
  roles: number,
  sessions: number,
  stageInstances: number,
  typings: number,
  users: number,
  voiceCalls: number,
  voiceConnections: number,
  voiceStates: number,
}

function getInformation(cluster: ClusterClient): ClusterInformation {
  const usage = process.memoryUsage();
  const information: ClusterInformation = {
    memory: usage,
    objects: {
      applicationEmojis: 0,
      applications: 0,
      channels: 0,
      channelThreads: 0,
      emojis: 0,
      events: 0,
      guilds: 0,
      guildScheduledEvents: 0,
      members: 0,
      memberCount: 0,
      messages: 0,
      permissionOverwrites: 0,
      presences: 0,
      presenceActivities: 0,
      relationships: 0,
      roles: 0,
      sessions: 0,
      stageInstances: 0,
      typings: 0,
      users: 0,
      voiceCalls: 0,
      voiceConnections: 0,
      voiceStates: 0,
    },
    // rss is what the os actually charges the process; external already includes arrayBuffers so summing heap fields double counts buffers
    ramUsage: usage.rss,
    shardsIdentified: 0,
  };
  for (const shard of cluster.shards.values()) {
    if (shard.gateway.state === SocketStates.READY) {
      information.shardsIdentified += 1;
    }
    information.objects.applicationEmojis += shard.applicationEmojis.length;
    information.objects.applications += shard.applications.length;
    information.objects.channels += shard.channels.length;
    information.objects.channelThreads += shard.channels.filter((channel) => channel.isGuildThread).length;
    information.objects.emojis += shard.emojis.length;
    information.objects.events += shard.gateway.sequence;
    information.objects.guilds += shard.guilds.length;
    information.objects.guildScheduledEvents += shard.guildScheduledEvents.length;
    information.objects.members += shard.members.length;
    information.objects.memberCount += shard.guilds.reduce((x, guild) => x + guild.memberCount, 0);
    information.objects.messages += shard.messages.length;
    information.objects.permissionOverwrites += shard.channels.reduce((x, channel) => x + channel.permissionOverwrites.length, 0);
    information.objects.presences += shard.presences.length;
    information.objects.presenceActivities += shard.presences.reduce((x, presence) => x + presence.activities.length, 0);
    information.objects.relationships += shard.relationships.length;
    information.objects.roles += shard.roles.length;
    information.objects.sessions += shard.sessions.length;
    information.objects.stageInstances += shard.stageInstances.length;
    information.objects.typings += shard.typings.length;
    information.objects.users += shard.users.length;
    information.objects.voiceCalls += shard.voiceCalls.length;
    information.objects.voiceConnections += shard.voiceConnections.length;
    information.objects.voiceStates += shard.voiceStates.length;
  }
  return information;
}
