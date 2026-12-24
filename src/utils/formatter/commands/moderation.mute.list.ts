import { Command } from 'detritus-client';
import { AuditLogActions, AuditLogChangeKeys, InteractionCallbackTypes, MessageFlags, Permissions } from 'detritus-client/lib/constants';
import { ComponentContext, Markup } from 'detritus-client/lib/utils';

import { EmbedColors } from '../../../constants';
import { Translator, getTranslator } from '../../i18n';
import { Paginator, chunkArray, displayReply, displayTimestamp } from '../../../utils';

import { formatReasonLine } from './moderation.warnings';


export const COMMAND_ID = 'moderation.mute.list';
export const MUTES_PER_PAGE = 5;

interface Mute {
  id: string,
  until: number,
}

// Keep only active timeouts. The raw endpoint avoids filling the member cache with a large guild.
async function scanMembers(context: Command.Context): Promise<Array<Mute>> {
  const guild = context.guild;
  const mutes: Array<Mute> = [];
  if (guild?.isReady && guild.memberCount === guild.members.length) {
    const now = Date.now();
    for (const member of guild.members.values()) {
      if (member.communicationDisabledUntilUnix > now) {
        mutes.push({id: member.id, until: member.communicationDisabledUntilUnix});
      }
    }
    return mutes;
  }

  let after: string | undefined;
  while (true) {
    const page: Array<{user: {id: string}, communication_disabled_until?: string | null}> =
      await context.rest.raw.fetchGuildMembers(context.guildId!, {after, limit: 1000});
    for (const member of page) {
      if (member.communication_disabled_until) {
        const until = Date.parse(member.communication_disabled_until);
        if (until > Date.now()) {
          mutes.push({id: member.user.id, until});
        }
      }
    }
    if (page.length < 1000) {
      return mutes;
    }
    const last = page[page.length - 1].user.id;
    if (after && BigInt(last) <= BigInt(after)) {
      throw new Error('Discord did not advance the member list cursor');
    }
    after = last;
  }
}

// Share concurrent scans without caching results across a mute or unmute.
const { retainProcessState }: typeof import('../../statemachine') = require('../../statemachine');
const { scans } = retainProcessState('notsobot.ts:moderation.mute.list', () => ({
  scans: new Map<string, Promise<Array<Mute>>>(),
}));

export function fetchMutes(context: Command.Context): Promise<Array<Mute>> {
  const guildId = context.guildId!;
  let scan = scans.get(guildId);
  if (!scan) {
    scan = scanMembers(context).finally(() => scans.delete(guildId));
    scans.set(guildId, scan);
  }
  return scan;
}

function canViewDetails(context: Command.Context | ComponentContext) {
  return context.me?.canViewAuditLogs && context.member?.canViewAuditLogs && context.member.can(Permissions.MODERATE_MEMBERS);
}

async function fetchDetails(context: Command.Context, mutes: Array<Mute>, translate: Translator['translate']) {
  const details = new Map<string, string>();
  if (!mutes.length || !canViewDetails(context)) {
    return details;
  }
  // One request for the whole list. Older timeouts may have no matching entry.
  const logs = await context.rest.fetchGuildAuditLogs(context.guildId!, {
    actionType: AuditLogActions.MEMBER_UPDATE, limit: 100,
  }).catch(() => null);
  if (logs) {
    const ends = new Map(mutes.map(({id, until}) => [id, until]));
    for (const log of logs.values()) {
      const id = log.targetId;
      const value = log.changes.get(AuditLogChangeKeys.COMMUNICATION_DISABLED_UNTIL)?.newValue;
      if (id && value && !details.has(id) && ends.get(id) === Date.parse(value)) {
        const line = [`<@${id}>`, displayTimestamp(log.createdAtUnix)];
        if (log.userId) {
          line.push(translate('moderation_warnings.by', {user: `<@${log.userId}>`}));
        }
        if (log.reason) {
          // Our mute reason starts with moderator, date and duration. Keep the moderator
          // and the actual reason, even when the timestamp lines alone would fill the row.
          const parts = log.reason.split('\n');
          const reason = log.userId === context.me?.id && parts.length >= 4
            ? [parts[0], ...parts.slice(3)].join(' • ')
            : log.reason;
          line.push(formatReasonLine(reason, 125));
        }
        details.set(id, line.join(' • '));
      }
    }
  }
  return details;
}

export async function createMessage(context: Command.Context) {
  const { language, translate } = await getTranslator(context);
  const mutes = await fetchMutes(context);
  const details = await fetchDetails(context, mutes, translate);
  const now = Date.now();
  const active = mutes.filter(({until}) => until > now).sort((a, b) => a.until - b.until);
  const title = translate('moderation_mute.list');
  if (!active.length) {
    return displayReply(context, {title, description: translate('common.none')});
  }

  const pages = chunkArray<Mute>(active, MUTES_PER_PAGE);
  // Use the paginator's own controls so the private details button expires with them.
  class MutePaginator extends Paginator {
    get components() {
      const components = super.components;
      const lines = pages[this.page - 1].map(({id}) => details.get(id)).filter(Boolean);
      if (details.size && !this.stopped) {
        components.createActionRow().createButton({
          disabled: !lines.length,
          label: translate('permissions.view_audit_logs'),
          run: async (ctx: ComponentContext) => {
            if (this.stopped || !lines.length || ctx.userId !== context.userId || !canViewDetails(ctx)) {
              return ctx.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE);
            }
            return ctx.respond(InteractionCallbackTypes.CHANNEL_MESSAGE_WITH_SOURCE, {
              allowedMentions: {parse: []},
              content: lines.join('\n'),
              flags: MessageFlags.EPHEMERAL,
            });
          },
        });
      }
      return components;
    }
  }

  const paginator = new MutePaginator(context, {
    pageLimit: pages.length,
    onPage: (page) => {
      const description = pages[page - 1].map(({id, until}) =>
        `<@${id}> • ${Markup.codestring(id)} • <t:${Math.floor(until / 1000)}:f> (${displayTimestamp(until)})`
      ).join('\n');
      return {display: {
        color: EmbedColors.DEFAULT,
        title: `${title} (${active.length.toLocaleString(language)})`,
        description,
        footer: translate('common.page_of', {page, total: pages.length}),
      }};
    },
  });
  return paginator.start();
}
