import { Interaction } from 'detritus-client';
import { Permissions } from 'detritus-client/lib/constants';

import { Formatter, I18n, Parameters } from '../../../../../utils';

import { BaseInteractionCommandOption } from '../../../basecommand';


export class ServerPrefixesChannelCommand extends BaseInteractionCommandOption {
  blockedCommandShouldStillExecute = false;
  permissionsIgnoreClientOwner = false;
  description = 'View or override prefixes in this channel';
  descriptionLocalizations = I18n.localizations('commands.prefixes.prefixes_channel.description');
  metadata = {id: Formatter.Commands.PrefixesChannel.COMMAND_ID};
  name = 'channel';
  nameLocalizations = I18n.localizations('commands.prefixes.prefixes_channel.name');
  permissions = [Permissions.MANAGE_GUILD];

  constructor() {
    super({
      options: [
        {
          name: 'action',
          description: 'Reset to follow server prefixes again',
          ...I18n.optionLocalizations('commands.prefixes.prefixes_channel.action'),
          choices: [
            Parameters.Slash.createChoice('list', 'list', {localizationKey: 'commands.prefixes.prefixes_list.name'}),
            Parameters.Slash.createChoice('set', 'set', {localizationKey: 'prefixes_channel.set'}),
            Parameters.Slash.createChoice('add', 'add', {localizationKey: 'commands.prefixes.prefixes_add.name'}),
            Parameters.Slash.createChoice('remove', 'remove', {localizationKey: 'commands.prefixes.prefixes_remove.name'}),
            Parameters.Slash.createChoice('reset', 'reset', {localizationKey: 'prefixes_channel.reset'}),
          ],
        },
        {
          name: 'prefix',
          description: 'Prefix to set, add or remove',
          ...I18n.optionLocalizations('commands.prefixes.prefixes_channel.prefix'),
          maxLength: 128,
        },
      ],
    });
  }

  async run(context: Interaction.InteractionContext, args: Formatter.Commands.PrefixesChannel.CommandArgs) {
    return Formatter.Commands.PrefixesChannel.createMessage(context, args);
  }
}
