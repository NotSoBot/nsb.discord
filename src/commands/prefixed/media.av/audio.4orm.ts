import { CommandClient } from 'detritus-client';

import { Formatter } from '../../../utils';
import { VoiceEffectCommand } from '../../voiceeffect';


export const COMMAND_NAME = '4orm';

export default class Audio4ormCommand extends VoiceEffectCommand {
  constructor(client: CommandClient) {
    super(client, Formatter.Commands.MediaAVManipulationAudio4orm);
  }
}
