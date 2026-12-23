import { Interaction } from 'detritus-client';

import { MediaAudioVocoderEngines, MediaAudioVocoderSides } from '../../../../constants';
import { Formatter, I18n, Parameters } from '../../../../utils';

import { BaseInteractionMediasCommandOption } from '../../basecommand';


export const COMMAND_NAME = 'vocoder';

export class MediaAVAudioVocoderCommand extends BaseInteractionMediasCommandOption {
  description = 'Make the voice in the first Audio or Video sing the second one\'s music';
  descriptionLocalizations = I18n.localizations('commands.media_av.audio.vocoder.description');
  metadata = {
    id: Formatter.Commands.MediaAVManipulationAudioVocoder.COMMAND_ID,
  };
  name = COMMAND_NAME;
  nameLocalizations = I18n.localizations('commands.media_av.audio.vocoder.name');

  constructor() {
    super({
      options: [
        {name: 'gain', description: 'Second track gain, 0 to 8 (1 keeps the original level)', type: 'number' as const, minValue: 0, maxValue: 8},
        {
          name: 'engine', description: 'Vocoder engine (default Zerius)',
          ...I18n.optionLocalizations('commands.media_av.audio.vocoder.engine'),
          choices: Parameters.Slash.oneOf({choices: MediaAudioVocoderEngines, defaultChoice: MediaAudioVocoderEngines.ZERIUS}),
        },
        {name: 'bands', description: 'Frequency bands, Zerius 1 to 512 (default 75), Audacity 10 to 240 (default 40)', ...I18n.optionLocalizations('commands.media_av.audio.vocoder.bands'), type: Number, minValue: 1, maxValue: 512},
        {name: 'distance', description: 'Audacity response, 1 to 120 (default 20). Higher is slower', ...I18n.optionLocalizations('commands.media_av.audio.vocoder.distance'), type: 'number', minValue: 1, maxValue: 120},
        {name: 'track', description: 'Audacity carrier level, 0 to 100% (default 100)', ...I18n.optionLocalizations('commands.media_av.audio.vocoder.track'), type: 'number', minValue: 0, maxValue: 100},
        {name: 'noise', description: 'Audacity white noise, 0 to 100% (default 0)', ...I18n.optionLocalizations('commands.media_av.audio.vocoder.noise'), type: 'number', minValue: 0, maxValue: 100},
        {name: 'radar', description: 'Audacity pulse level, 0 to 100% (default 0)', ...I18n.optionLocalizations('commands.media_av.audio.vocoder.radar'), type: 'number', minValue: 0, maxValue: 100},
        {name: 'radar-freq', label: 'radarFreq', description: 'Audacity pulse rate, 1 to 100 Hz (default 30)', ...I18n.optionLocalizations('commands.media_av.audio.vocoder.radar_freq'), type: 'number', minValue: 1, maxValue: 100},
        {
          name: 'side', description: 'Audacity uses both channels by default. Right keeps the original on the left',
          ...I18n.optionLocalizations('commands.media_av.audio.vocoder.side'),
          choices: Parameters.Slash.oneOf({choices: MediaAudioVocoderSides, defaultChoice: MediaAudioVocoderSides.BOTH}),
        },
      ],
      minAmount: 2,
    });
  }

  async run(context: Interaction.InteractionContext, args: Formatter.Commands.MediaAVManipulationAudioVocoder.CommandArgs) {
    return Formatter.Commands.MediaAVManipulationAudioVocoder.createMessage(context, args);
  }
}
