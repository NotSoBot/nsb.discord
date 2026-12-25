import { Interaction } from 'detritus-client';

import { DefaultParameters, Formatter } from '../../../../utils';

import { BaseInteractionAudioOrVideoCommandOption } from '../../basecommand';


export const COMMAND_NAME = 'phaser';

export class MediaAVAudioPhaserCommand extends BaseInteractionAudioOrVideoCommandOption {
  description = 'Apply a phaser to audio or a video soundtrack';
  metadata = {id: Formatter.Commands.MediaAVManipulationAudioPhaser.COMMAND_ID};
  name = COMMAND_NAME;

  constructor() {
    super({
      options: [
        {name: 'preset', description: 'Name or number from 0 to 6 (default Classic Phaser)',
          onAutoComplete: async context => {
            const query = String(context.value ?? '').trim().toLowerCase();
            const choices = Formatter.Commands.MediaAVManipulationAudioPhaser.PRESETS
              .map((name, i) => ({name: i + ' · ' + name, value: String(i)}))
              .filter(choice => choice.name.toLowerCase().includes(query));
            return context.respond({choices});
          }},
        {name: 'rate', description: 'Speed multiplier', type: 'number'},
        {name: 'period', description: 'Seconds per cycle, overrides rate and tempo', type: 'number'},
        {name: 'bpm', description: 'Tempo (default 120)', type: 'number'},
        {name: 'sync', description: 'Sync to tempo', type: Boolean},
        {name: 'nosync', description: 'Ignore tempo', type: Boolean},
        {name: 'feedback', description: 'Feedback (0–10)', type: 'number', minValue: 0, maxValue: 10},
        {name: 'mix', description: 'Dry (0) to wet (10)', type: 'number', minValue: 0, maxValue: 10},
        {name: 'stages', description: 'All-pass stages', type: Number, minValue: 1, maxValue: 64},
        {name: 'fscale', description: 'Full sweep in Hz (default 5000)', type: 'number'},
        {name: 'gain', description: 'Output gain in dB', type: 'number'},
        {name: 'list', description: 'List presets', type: Boolean},
      ],
    });
    const url = this.options!.find(option => option.name === 'url')!;
    const lastMedia = DefaultParameters.lastMediaUrl({image: false});
    url.default = (ctx: Interaction.InteractionContext) =>
      ctx.options?.get(COMMAND_NAME)?.options?.get('list')?.value ? undefined : lastMedia(ctx);
  }

  onBeforeRun(context: Interaction.InteractionContext, args: {url?: string | null, list?: boolean}) {
    return !!args.list || super.onBeforeRun(context, args);
  }

  async run(context: Interaction.InteractionContext, args: Formatter.Commands.MediaAVManipulationAudioPhaser.CommandArgs) {
    return Formatter.Commands.MediaAVManipulationAudioPhaser.createMessage(context, args);
  }
}
