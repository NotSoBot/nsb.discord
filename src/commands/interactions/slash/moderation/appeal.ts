import { Interaction } from 'detritus-client';
import { Permissions } from 'detritus-client/lib/constants';

import { AppealAction } from '../../../../api/banappeals';
import { displayReply } from '../../../../utils';
import { handleAppeal } from '../../../../utils/banappeals';
import { BaseInteractionCommandOption } from '../../basecommand';


export class ModerationAppealCommand extends BaseInteractionCommandOption {
  permissionsIgnoreClientOwner = false;
  description = 'Handle a ban appeal in its staff thread';
  name = 'appeal';
  metadata = {id: 'moderation.appeal'};

  constructor() {
    super({
      permissions: [Permissions.BAN_MEMBERS],
      options: [
        {name: 'action', description: 'What to do with this appeal', required: true, choices: [
          {name: 'Reply by DM', value: 'reply'},
          {name: 'Deny this attempt', value: 'deny'},
          {name: 'Deny and block further appeals', value: 'block'},
          {name: 'Approve and lift the ban', value: 'approve'},
        ]},
        {name: 'message', description: 'Message sent to the appellant by DM', maxLength: 1800},
      ],
    });
  }

  async run(context: Interaction.InteractionContext, args: {action: AppealAction, message?: string}) {
    const description = await handleAppeal(context, args.action, (args.message || '').trim());
    return displayReply(context, {description});
  }
}
