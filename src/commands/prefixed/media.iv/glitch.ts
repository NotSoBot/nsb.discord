import { Command, CommandClient } from 'detritus-client';

import { CommandCategories } from '../../../constants';
import { Formatter } from '../../../utils';

import { BaseImageOrVideoCommand } from '../basecommand';


export const COMMAND_NAME = 'glitch';

export default class GlitchCommand extends BaseImageOrVideoCommand {
  constructor(client: CommandClient, usePNG = false) {
    // Detritus supplies an options object as the second argument when loading a command.
    const png = usePNG === true;
    const name = png ? 'pngglitch' : COMMAND_NAME;
    super(client, {
      name,
      aliases: png ? ['glitch png', 'glitchpng'] : [],

      args: [
        {name: 'amount', aliases: ['a'], type: Number, metadata: {description: '1 to 99'}},
        {name: 'iterations', aliases: ['i'], type: Number, metadata: {description: '1 to 115'}},
        {name: 'notransparency', aliases: ['nt'], type: Boolean},
        {name: 'seed', aliases: ['s'], type: Number, metadata: {description: '1 to 99'}},
        ...(png ? [] : [{name: 'png', type: Boolean, metadata: {description: 'Glitch PNG scanlines'}}]),
      ],
      metadata: {
        category: CommandCategories.EFFECTS,
        description: png ? 'Glitch PNG scanlines in an image or video' : 'Glitch an Image or Video',
        examples: [
          name,
          name + ' notsobot',
          name + ' -amount 50 -iterations 12 -seed 68',
          ...(png ? [] : ['glitch -png']),
        ],
        id: png ? Formatter.Commands.MediaIVManipulationGlitchPNG.COMMAND_ID : Formatter.Commands.MediaIVManipulationGlitch.COMMAND_ID,
        usage: '?<emoji,user:id|mention|name,url> (-amount <number>) (-iterations <number>) (-notransparency) (-seed <number>)' + (png ? '' : ' (-png)'),
      },
    });
  }

  async run(context: Command.Context, args: Formatter.Commands.MediaIVManipulationGlitch.CommandArgs) {
    return Formatter.Commands.MediaIVManipulationGlitch.createMessage(context, args);
  }
}
