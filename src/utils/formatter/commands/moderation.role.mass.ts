import { Command, Structures } from 'detritus-client';
import { InteractionCallbackTypes, MessageComponentButtonStyles } from 'detritus-client/lib/constants';
import { ComponentContext, Components } from 'detritus-client/lib/utils';

import { EmbedColors } from '../../../constants';
import { Confirmer } from '../../confirmer';
import { I18n, Parameters, displayReply, formatUserForAuditLog, isCommandRunCancelled, isSnowflake, renderDisplay } from '../../../utils';

import { MAX_MEMBERS, MAX_TIME_TO_RESPOND, progressTimeout } from './moderation.nick.mass';


export type Action = 'add' | 'remove';

const RUN_LEASE_STALE = 5 * 60 * 1000;

interface Run {
  action: Action,
  renewedAt: number,
  userId: string,
  stopped: boolean,
}

// Both directions share the same lock, including across a command reload. A stop request
// leaves it in place until the in-flight member edit settles.
interface GuildRuns {
  active: Map<string, Run>,
  generations: WeakMap<Structures.Guild, symbol>,
}

const state = globalThis as typeof globalThis & {notsobotRoleRuns?: GuildRuns};
const runs = state.notsobotRoleRuns ??= {active: new Map<string, Run>(), generations: new WeakMap<Structures.Guild, symbol>()};

function getActiveRun(guildId: string): Run | undefined {
  const run = runs.active.get(guildId);
  if (run && Date.now() - run.renewedAt >= RUN_LEASE_STALE) {
    runs.active.delete(guildId);
    return undefined;
  }
  return run;
}

function resolveRole(guild: Structures.Guild, value: string) {
  const id = /^<@&(\d+)>$/.exec(value)?.[1] || value;
  if (isSnowflake(id)) {
    return guild.roles.get(id);
  }
  // A partial or ambiguous match is too risky for a bulk operation.
  const matches = guild.roles.filter(role => role.name.toLowerCase() === value.toLowerCase());
  return matches.length === 1 ? matches[0] : null;
}

function managers(guild: Structures.Guild, userId: string, roleId: string) {
  const role = guild.roles.get(roleId);
  const user = guild.members.get(userId);
  const bot = guild.me;
  if (!role || role.id === guild.id || role.managed || !user?.canManageRoles || user.left || !bot?.canManageRoles || bot.left ||
    (!user.isOwner && !user.canEditRole(role)) || !bot.canEditRole(role)) {
    return null;
  }
  return {user, bot};
}

function eligible(member: Structures.Member | undefined, {user, bot}: {user: Structures.Member, bot: Structures.Member}, roleId: string, action: Action) {
  return member && !member.left && !member.bot && !member.isOwner && member.id !== user.id &&
    user.canEdit(member) && bot.canEdit(member) && member.roles.has(roleId) === (action === 'remove');
}

export async function createMessage(context: Command.Context, action: Action, text: string) {
  const {language, translate} = await I18n.getTranslator(context);
  const guild = context.guild!;
  const {userId} = context;
  const number = (count: number) => count.toLocaleString(language);
  const active = getActiveRun(guild.id);
  if (text.toLowerCase() === 'cancel') {
    const isAdmin = Boolean(context.member?.isOwner || context.member?.canAdministrator);
    if (!active || (!isAdmin && (active.action !== action || active.userId !== userId))) {
      return displayReply(context, {description: translate('rolemass.idle')});
    }
    active.stopped = true;
    return displayReply(context, {description: translate('rolemass.stopping')});
  }
  if (active) {
    return displayReply(context, {description: translate('rolemass.busy')});
  }

  const [name, ...targets] = Parameters.stringArguments(text, true);
  const all = targets.length === 1 && targets[0].toLowerCase() === 'all';
  const ids = new Set<string>();
  if (!targets.length) {
    return displayReply(context, {description: translate('rolemass.usage')});
  }
  if (all) {
    if (guild.memberCount > MAX_MEMBERS || !guild.isReady || guild.memberCount !== guild.members.length) {
      return displayReply(context, {description: translate('rolemass.incomplete', {max: number(MAX_MEMBERS)})});
    }
    for (const id of guild.members.keys()) {
      ids.add(id);
    }
  } else {
    for (const target of targets) {
      const id = /^<@!?(\d+)>$/.exec(target)?.[1] || target;
      if (!isSnowflake(id) || !guild.members.has(id)) {
        return displayReply(context, {description: translate('rolemass.usage')});
      }
      ids.add(id);
    }
  }

  const role = resolveRole(guild, name);
  if (!role) {
    return displayReply(context, {description: translate('rolemass.unknown')});
  }
  const {id: roleId, permissions, name: roleName} = role;
  const initial = managers(guild, userId, roleId);
  if (!initial) {
    return displayReply(context, {description: translate('rolemass.forbidden')});
  }
  // Only these IDs can ever be edited by this prompt, even if more members qualify later.
  const members = [...ids].filter(id => eligible(guild.members.get(id), initial, roleId, action));
  if (!members.length) {
    return displayReply(context, {description: translate('rolemass.none')});
  }

  const title = translate(action === 'add' ? 'rolemass.add' : 'rolemass.remove', {count: number(members.length)});
  const scope = translate(all ? 'rolemass.all' : 'rolemass.selected', {role: role.mention, total: number(ids.size)});
  const preview = all ? scope : [scope, members.slice(0, 10).map(id => `<@${id}>`).join(' ') + (members.length > 10 ? ' …' : '')].join('\n');
  const confirmer = new Confirmer(context);
  const prompt = new Components({timeout: MAX_TIME_TO_RESPOND});
  const acknowledge = (ctx: ComponentContext) => ctx.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE);
  const generation = runs.generations.get(guild);
  const deadline = Date.now() + MAX_TIME_TO_RESPOND;

  prompt.createButton({
    label: translate('common.continue'),
    style: MessageComponentButtonStyles.DANGER,
    run: async (ctx: ComponentContext) => {
      if (ctx.userId !== userId) {
        return acknowledge(ctx);
      }
      return confirmer.run(ctx, async () => {
        const edit = async (description: string, components?: Components) => message.edit(await renderDisplay(context, {title, description, components}));
        if (getActiveRun(guild.id)) {
          return edit(translate('rolemass.busy'));
        }
        if (generation !== runs.generations.get(guild) || Date.now() >= deadline ||
          message.deleted || isCommandRunCancelled(context)) {
          return edit(translate('rolemass.expired'));
        }

        const run: Run = {action, renewedAt: Date.now(), userId, stopped: false};
        // Other confirmations from before this run are stale, even once it ends.
        runs.generations.set(guild, Symbol());
        runs.active.set(guild.id, run);
        try {
          const controls = new Components({timeout: progressTimeout(members.length)});
          controls.createButton({
            label: translate('common.stop'),
            style: MessageComponentButtonStyles.DANGER,
            run: (press: ComponentContext) => {
              if (press.userId === userId && runs.active.get(guild.id) === run) {
                run.stopped = true;
              }
              return acknowledge(press);
            },
          });
          const reason = I18n.getCachedGuildTranslator(context).translate('rolemass.audit', {user: formatUserForAuditLog(context.user)});
          let changed = 0, skipped = 0, failed = 0;
          const progress = () => translate('rolemass.progress', {
            count: number(changed + skipped + failed), total: number(members.length),
            changed: number(changed), skipped: number(skipped), failed: number(failed),
          });
          let nextUpdate = 0;
          let result: I18n.TranslationKey = 'rolemass.finished';
          for (const id of members) {
            run.renewedAt = Date.now();
            if (!run.stopped && Date.now() >= nextUpdate) {
              await edit([scope, progress()].join('\n'), controls).catch(() => null);
              nextUpdate = Date.now() + 5000;
            }
            if (run.stopped || message.deleted || isCommandRunCancelled(context)) {
              result = 'rolemass.stopped';
              break;
            }
            const current = managers(guild, userId, roleId);
            const currentRole = guild.roles.get(roleId);
            if (!current || context.guild !== guild || currentRole?.permissions !== permissions || currentRole.name !== roleName) {
              result = 'rolemass.interrupted';
              break;
            }
            const member = guild.members.get(id);
            if (!member || !eligible(member, current, roleId, action)) {
              skipped++;
              continue;
            }
            try {
              if (action === 'add') {
                await member.addRole(roleId, {reason});
              } else {
                await member.removeRole(roleId, {reason});
              }
              changed++;
            } catch(error) {
              failed++;
              // A member may have left. Stop on permission errors or service failures.
              if (error.response?.statusCode !== 404) {
                result = 'rolemass.interrupted';
                break;
              }
            }
          }
          return await edit([scope, translate(result), progress()].join('\n'));
        } finally {
          if (runs.active.get(guild.id) === run) {
            runs.active.delete(guild.id);
          }
        }
      });
    },
  });
  prompt.createButton({
    label: translate('common.cancel'),
    style: MessageComponentButtonStyles.SECONDARY,
    run: (ctx: ComponentContext) => ctx.userId === userId ?
      confirmer.cancel(ctx, () => displayReply(context, {description: translate('rolemass.cancelled')}, {replyTo: ctx})) :
      acknowledge(ctx),
  });
  let message: Structures.Message;
  prompt.onTimeout = () => confirmer.expire(async () => {
    if (message && message.canEdit) {
      await message.edit(await renderDisplay(context, {description: translate('rolemass.expired')}));
    }
  });
  message = await context.reply(await renderDisplay(context, {
    title, color: EmbedColors.DEFAULT, description: preview, components: prompt,
  }));
  return message;
}
