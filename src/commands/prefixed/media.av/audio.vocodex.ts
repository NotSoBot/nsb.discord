import { CommandClient } from 'detritus-client';

import { Formatter } from '../../../utils';
import { VoiceEffectCommand } from '../../voiceeffect';


export const COMMAND_NAME = 'vocodex';

export default class AudioVocodexCommand extends VoiceEffectCommand {
  constructor(client: CommandClient) {
    super(client, Formatter.Commands.MediaAVManipulationAudioVocodex);
  }
}
