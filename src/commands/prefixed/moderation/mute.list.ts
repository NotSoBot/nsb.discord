import { Command, CommandClient } from 'detritus-client';
import { Permissions } from 'detritus-client/lib/constants';

import { CommandCategories } from '../../../constants';
import { Formatter } from '../../../utils';

import { BaseCommand } from '../basecommand';


export const COMMAND_NAME = 'mute list';

export default class MuteListCommand extends BaseCommand {
  permissionsIgnoreClientOwner = false;

  constructor(client: CommandClient) {
    super(client, {
      name: COMMAND_NAME,
      aliases: ['timeout list'],
      disableDm: true,
      metadata: {
        category: CommandCategories.MODERATION,
        description: 'List active timeouts, soonest to expire first, with private details from recent audit logs',
        examples: [COMMAND_NAME],
        id: Formatter.Commands.ModerationMuteList.COMMAND_ID,
      },
      permissions: [Permissions.MODERATE_MEMBERS],
    });
  }

  async run(context: Command.Context) {
    return Formatter.Commands.ModerationMuteList.createMessage(context);
  }
}
