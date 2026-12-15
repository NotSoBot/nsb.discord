import { Command, CommandClient } from 'detritus-client';

import { AppealAction } from '../../../api/banappeals';
import { CommandCategories } from '../../../constants';
import { displayReply } from '../../../utils';
import { handleAppeal, startAppeal } from '../../../utils/banappeals';
import { BaseCommand } from '../basecommand';


export const COMMAND_NAME = 'appeal';

export default class AppealCommand extends BaseCommand {
  constructor(client: CommandClient) {
    super(client, {
      name: COMMAND_NAME,
      label: 'content',
      metadata: {
        category: CommandCategories.MODERATION,
        description: 'Start a ban appeal by DM or handle one in its staff thread',
        examples: ['appeal 300505364032389122', 'appeal reply Can you tell us more?', 'appeal deny'],
        id: 'moderation.appeal',
        usage: '<server ID> or <reply|approve|deny|block> [message]',
      },
    });
  }

  async run(context: Command.Context, args: {content?: string}) {
    if (context.message.isEdited) return;
    const input = (args.content || '').trim();
    const [action] = input.split(/\s+/, 1);
    const description = context.inDm ? await startAppeal(context, input)
      : await handleAppeal(context, action.toLowerCase() as AppealAction, input.slice(action.length).trim());
    if (description) return displayReply(context, {description});
  }
}
