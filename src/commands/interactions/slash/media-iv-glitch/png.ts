import { Interaction } from 'detritus-client';

import { Formatter } from '../../../../utils';
import { MediaIVGlitchCommand } from './glitch';


export class MediaIVGlitchPNGCommand extends MediaIVGlitchCommand {
  name = 'png';
  description = 'Glitch PNG scanlines in an image or video';
  descriptionLocalizations = {
    'es-ES': 'Distorsiona las líneas de un PNG en una imagen o vídeo',
    'es-419': 'Distorsiona las líneas de un PNG en una imagen o video',
    'pt-BR': 'Distorça linhas de PNG em uma imagem ou vídeo',
  };
  metadata = {id: Formatter.Commands.MediaIVManipulationGlitchPNG.COMMAND_ID};

  constructor() {
    super(true);
  }

  async run(context: Interaction.InteractionContext, args: Formatter.Commands.MediaIVManipulationGlitchPNG.CommandArgs) {
    return Formatter.Commands.MediaIVManipulationGlitchPNG.createMessage(context, args);
  }
}
