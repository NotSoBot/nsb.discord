import { Command, CommandClient } from 'detritus-client';
import { Permissions } from 'detritus-client/lib/constants';

import { CommandCategories } from '../../../constants';
import { Formatter } from '../../../utils';

import { BaseCommand } from '../basecommand';


export const COMMAND_NAME = 'prefixes channel';

export default class PrefixesChannelCommand extends BaseCommand {
  permissionsIgnoreClientOwner = false;

  constructor(client: CommandClient) {
    super(client, {
      name: COMMAND_NAME,
      aliases: ['prefix channel'],
      disableDm: true,
      label: 'value',
      metadata: {
        category: CommandCategories.SERVER,
        description: 'View or override prefixes in this channel. Reset to follow server prefixes again.',
        examples: [COMMAND_NAME, `${COMMAND_NAME} !`, `${COMMAND_NAME} add ?`, `${COMMAND_NAME} reset`],
        id: Formatter.Commands.PrefixesChannel.COMMAND_ID,
        usage: '[set|add|remove|reset|list] [prefix]',
      },
      permissions: [Permissions.MANAGE_GUILD],
    });
  }

  async run(context: Command.Context, args: {value?: string}) {
    return Formatter.Commands.PrefixesChannel.createMessage(context, Formatter.Commands.PrefixesChannel.parse(args.value));
  }
}
