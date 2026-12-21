import { Interaction } from 'detritus-client';

import { Formatter, I18n } from '../../../../utils';
import { BaseInteractionCommandOption } from '../../basecommand';


export class SearchWikipediaCommand extends BaseInteractionCommandOption {
  description = 'Look up a Wikipedia article and its key facts';
  descriptionLocalizations = I18n.localizations('commands.search.wikipedia.description');
  metadata = {id: Formatter.Commands.SearchWikipedia.COMMAND_ID};
  name = 'wikipedia';

  constructor() {
    super({
      options: [{
        name: 'query',
        description: 'Search Text',
        ...I18n.optionLocalizations('commands.search.web.query'),
        required: true,
        maxLength: Formatter.Commands.SearchWikipedia.MAX_QUERY_LENGTH,
      }],
    });
  }

  async run(context: Interaction.InteractionContext, args: Formatter.Commands.SearchWikipedia.CommandArgs) {
    return Formatter.Commands.SearchWikipedia.createMessage(context, args);
  }
}
