import { Interaction } from 'detritus-client';

import { displayReply } from '../../../../utils';
import { startAppeal } from '../../../../utils/banappeals';
import { BaseInteractionCommandOption } from '../../basecommand';


export class BotAppealCommand extends BaseInteractionCommandOption {
  description = 'Ask NotSoBot to DM you a prompt for a server ban appeal';
  name = 'appeal';
  metadata = {id: 'bot.appeal'};
  triggerLoadingAsEphemeral = true;

  constructor() {
    super({
      options: [
        {name: 'server', description: 'Discord server ID from the ban notice', required: true, minLength: 16, maxLength: 19},
      ],
    });
  }

  async run(context: Interaction.InteractionContext, args: {server: string}) {
    const message = await startAppeal(context, args.server.trim());
    return displayReply(context, {description: message || 'Check your Discord DMs and reply to the appeal prompt.', ephemeral: true});
  }
}
