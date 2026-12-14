import { Command, CommandClient } from 'detritus-client';
import { Permissions } from 'detritus-client/lib/constants';

import { CommandCategories } from '../../../constants';
import { Formatter } from '../../../utils';

import { BaseCommand } from '../basecommand';


export class RoleMassCommand extends BaseCommand {
  permissionsIgnoreClientOwner = false;

  constructor(client: CommandClient, readonly action: Formatter.Commands.ModerationRoleMass.Action) {
    const name = `${action}role`;
    super(client, {
      name,
      disableDm: true,
      label: 'text',
      metadata: {
        category: CommandCategories.MODERATION,
        description: action === 'add' ? 'Give a role to multiple members' : 'Remove a role from multiple members',
        examples: [
          `${name} "Game Night" <@300505364032389122> <@439205512425504771>`,
          `${name} <@&300505364032389122> all`,
          `${name} cancel`,
        ],
        id: `moderation.${name}`,
        usage: '<role:id|mention|exact name> <user:id|mention ...|all> or cancel',
      },
      permissions: [Permissions.MANAGE_ROLES],
      permissionsClient: [Permissions.MANAGE_ROLES],
    });
  }

  run(context: Command.Context, args: {text?: string}) {
    return Formatter.Commands.ModerationRoleMass.createMessage(context, this.action, (args.text || '').trim());
  }
}
