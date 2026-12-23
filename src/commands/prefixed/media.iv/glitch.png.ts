import { Command, CommandClient } from 'detritus-client';

import { Formatter } from '../../../utils';
import GlitchCommand from './glitch';


export default class PNGGlitchCommand extends GlitchCommand {
  constructor(client: CommandClient) {
    super(client, true);
  }

  async run(context: Command.Context, args: Formatter.Commands.MediaIVManipulationGlitchPNG.CommandArgs) {
    return Formatter.Commands.MediaIVManipulationGlitchPNG.createMessage(context, args);
  }
}
