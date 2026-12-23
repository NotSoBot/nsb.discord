import { CommandClient } from 'detritus-client';

import { Formatter } from '../../../utils';
import { VoiceEffectCommand } from '../../voiceeffect';


export const COMMAND_NAME = 'orangevocoder';

export default class AudioOrangeVocoderCommand extends VoiceEffectCommand {
  constructor(client: CommandClient) {
    super(client, Formatter.Commands.MediaAVManipulationAudioOrangeVocoder);
  }
}
