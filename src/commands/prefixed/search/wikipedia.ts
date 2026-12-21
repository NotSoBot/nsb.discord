import { Command, CommandClient } from 'detritus-client';

import { CommandCategories } from '../../../constants';
import { Formatter } from '../../../utils';
import { BaseSearchCommand } from '../basecommand';


export const COMMAND_NAME = 'wikipedia';

export default class WikipediaCommand extends BaseSearchCommand<Formatter.Commands.SearchWikipedia.CommandArgs> {
  constructor(client: CommandClient) {
    super(client, {
      name: COMMAND_NAME,
      aliases: ['wiki', 'search wikipedia'],
      metadata: {
        category: CommandCategories.SEARCH,
        description: 'Look up a Wikipedia article and its key facts',
        examples: ['wikipedia Saturn', 'wiki AMX-32'],
        id: Formatter.Commands.SearchWikipedia.COMMAND_ID,
        usage: '<query>',
      },
    });
  }

  onBeforeRun(context: Command.Context, args: Formatter.Commands.SearchWikipedia.CommandArgs) {
    return !!args.query?.trim() && args.query.length <= Formatter.Commands.SearchWikipedia.MAX_QUERY_LENGTH;
  }

  async run(context: Command.Context, args: Formatter.Commands.SearchWikipedia.CommandArgs) {
    return Formatter.Commands.SearchWikipedia.createMessage(context, args);
  }
}
