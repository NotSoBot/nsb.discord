import { Command, CommandClient } from 'detritus-client';

import { CommandCategories, MediaAudioVocoderEngines, MediaAudioVocoderSides } from '../../../constants';
import { Formatter, Parameters } from '../../../utils';

import { BaseMediasCommand } from '../basecommand';


export const COMMAND_NAME = 'vocoder';

export default class AudioVocoderCommand extends BaseMediasCommand {
  constructor(client: CommandClient) {
    super(client, {
      name: COMMAND_NAME,

      aliases: ['vocode', 'audio vocoder', 'a vocoder'],
      args: [
        {name: 'gain', aliases: ['g', 'carrier-gain', 'carriergain', 'carrier_gain'], type: 'float' as const, metadata: {description: 'Second track gain, 0 to 8 (1 keeps the original level)'}},
        {name: 'engine', aliases: ['e'], type: Parameters.oneOf({choices: MediaAudioVocoderEngines}), metadata: {description: 'Zerius (default) or Audacity'}},
        {name: 'bands', aliases: ['b'], type: Number, metadata: {description: 'Zerius 1 to 512 (default 75), Audacity 10 to 240 (default 40)'}},
        {name: 'distance', type: 'float', metadata: {description: 'Audacity response, 1 to 120 (default 20). Higher is slower'}},
        {name: 'track', type: 'float', metadata: {description: 'Audacity carrier level, 0 to 100% (default 100)'}},
        {name: 'noise', type: 'float', metadata: {description: 'Audacity white noise, 0 to 100% (default 0)'}},
        {name: 'radar', type: 'float', metadata: {description: 'Audacity pulse level, 0 to 100% (default 0)'}},
        {name: 'radar-freq', label: 'radarFreq', aliases: ['radarfreq'], type: 'float', metadata: {description: 'Audacity pulse rate, 1 to 100 Hz (default 30)'}},
        {name: 'side', type: Parameters.oneOf({choices: MediaAudioVocoderSides}), metadata: {description: 'Audacity uses both channels by default. Right keeps the original on the left'}},
      ],
      metadata: {
        category: CommandCategories.AUDIO,
        description: 'Make the voice in the first Audio or Video sing the second one\'s music (the "autotune" vocoder from tags)',
        examples: [
          `${COMMAND_NAME} https://cdn.nsb.gg/assets/samples/voice.mp3 https://cdn.nsb.gg/assets/samples/music.mp3`,
          `${COMMAND_NAME} https://cdn.nsb.gg/assets/samples/voice.mp3 https://cdn.nsb.gg/assets/samples/music.mp3 -gain 0.5 -bands 16`,
          `${COMMAND_NAME} -engine audacity`,
          `${COMMAND_NAME} -engine audacity -bands 32 -distance 8 -track 15 -noise 14 -radar 85 -radar-freq 80 -side right`,
        ],
        id: Formatter.Commands.MediaAVManipulationAudioVocoder.COMMAND_ID,
        usage: '?<emoji,user:id|mention|name,url> ?<emoji,user:id|mention|name,url> (-gain <0-8>) (-engine <zerius|audacity>) (-bands <number>) (-distance <float>) (-track <percent>) (-noise <percent>) (-radar <percent>) (-radar-freq <Hz>) (-side <both|right>)',
      },
      minAmount: 2,
    });
  }

  async run(context: Command.Context, args: Formatter.Commands.MediaAVManipulationAudioVocoder.CommandArgs) {
    return Formatter.Commands.MediaAVManipulationAudioVocoder.createMessage(context, args);
  }
}
