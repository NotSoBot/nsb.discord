import { Command, Interaction, Structures } from 'detritus-client';
import { Colors, MarkupTimestampStyles } from 'detritus-client/lib/constants';
import { Markup, guildIdToShardId } from 'detritus-client/lib/utils';
import { Endpoints } from 'detritus-client-rest';

import { ClusterCalls, SharedGuild } from '../../../clustercalls';
import { getTranslator } from '../../i18n';
import {
  DisplayPayload,
  Paginator,
  Parameters,
} from '../../../utils';


export interface CommandArgsBefore {
  payload: SharedGuildPayload,
}

export interface CommandArgs {
  payload: {
    results: Array<GuildResult>,
    user: Structures.Member | Structures.User,
  },
}

export interface GuildResult {
  guild: Structures.Guild,
  joinPosition: number,
  member: Structures.Member,
  owner: Structures.User,
}

export interface SharedGuildPayload {
  results: Array<GuildResult>,
  user: Structures.Member | Structures.User | null,
}

export async function getSharedGuilds(value: string, context: Command.Context | Interaction.InteractionContext): Promise<SharedGuildPayload> {
  // value will be our userId if they didnt send anything in
  const findMemberOrUser = Parameters.memberOrUser();
  const user = await findMemberOrUser(value, context);

  if (!user || user.bot || !context.manager) {
    return {results: [], user};
  }
  const entries = await context.manager.broadcastCall<Array<SharedGuild>>(ClusterCalls.SHARED_GUILDS, {
    args: [user.id],
  });
  const results = entries.flatMap((entry) => entry.ok ? entry.result : []).sort((a, b) => {
    return a.guild.id.length - b.guild.id.length || a.guild.id.localeCompare(b.guild.id);
  }).map(({guild, joinPosition, member, owner}) => ({
    guild: new Structures.Guild(context.client, guild),
    joinPosition,
    member: new Structures.Member(context.client, member),
    owner: new Structures.User(context.client, owner),
  }));
  return {results, user};
}


export const COMMAND_ID = 'owner.seenon';

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { language, translate } = await getTranslator(context);
  const { results, user } = args.payload;

  const pageLimit = results.length || 1;

  const paginator = new Paginator(context, {
    pageLimit,
    onPage: (page) => {
      const display: DisplayPayload = {fields: []};
      display.title = user.toString();
      display.url = user.jumpLink;
      display.color = Colors.BLURPLE;

      const resultNumber = page - 1;
      if (resultNumber in results) {
        const { guild, joinPosition, owner } = results[resultNumber];

        if (guild.description) {
          display.description = `**${Markup.escape.all(guild.name)}**\n${guild.description}`;
        } else {
          display.description = `**${Markup.escape.all(guild.name)}**`;
        }

        if (guild.icon) {
          display.thumbnail = <string> guild.iconUrlFormat(null, {size: 1024});
        }

        {
          const description: Array<string> = [];
          description.push(translate('owner_seenon.acronym', {acronym: guild.acronym}));
          description.push(translate('owner_seenon.created', {timestamp: Markup.timestamp(guild.createdAtUnix, MarkupTimestampStyles.RELATIVE)}));
          description.push(`**->** ${Markup.spoiler(`(${Markup.timestamp(guild.createdAtUnix, MarkupTimestampStyles.BOTH_SHORT)})`)}`);
          description.push(translate('owner_seenon.id', {guild: guild.id}));
          description.push(translate('owner_seenon.join_position', {joinPosition: joinPosition.toLocaleString(language), memberCount: guild.memberCount.toLocaleString(language)}));
          description.push(translate('owner_seenon.locale', {preferredLocale: guild.preferredLocaleText || guild.preferredLocale}));
          description.push(translate('owner_seenon.nitro_boosts', {premiumSubscriptionCount: guild.premiumSubscriptionCount.toLocaleString(language)}));
          description.push(translate('owner_seenon.nitro_tier', {premiumTier: (guild.premiumTier) ? translate('info.guild.nitro_level', {level: guild.premiumTier}) : translate('common.none')}));
          if (guild.id === context.guildId) {
            description.push(translate('owner_seenon.owner', {ownerId: guild.ownerId}));
          } else {
            description.push(translate('owner_seenon.owner_2', {owner: owner}));
            description.push(translate('owner_seenon.owner_id', {owner: owner.id}));
          }
          description.push(translate('owner_seenon.region', {region: guild.region}));
          description.push(translate('owner_seenon.server_type', {isPublic: (guild.isPublic) ? translate('info.guild.server_type_public') : translate('info.guild.server_type_private')}));

          if (context.client.shardCount !== 1) {
            description.push(translate('owner_seenon.shard', {guildIdToShardId: guildIdToShardId(guild.id, context.client.shardCount), shardCount: context.client.shardCount}));
          }

          if (guild.vanityUrlCode) {
            description.push(translate('owner_seenon.vanity', {Invite: Endpoints.Invite.SHORT(guild.vanityUrlCode)})); 
          }
          display.fields!.push({inline: true, name: translate('owner_seenon.information'), value: description.join('\n')});
        }
      }
      display.footer = translate('owner_seenon.guild_of', {page: page, pageLimit: pageLimit});

      return {display: display};
    },
  });
  return await paginator.start();
}
