import { Command, CommandClient } from 'detritus-client';
import type { CommandAttributes } from 'detritus-client/lib/commandclient';

import { CommandCategories } from '../../../constants';
import { Formatter, I18n, Parameters } from '../../../utils';
import { UserError } from '../../../utils/errors';

import { BaseAudioOrVideoCommand } from '../basecommand';


export const COMMAND_NAME = 'audio phaser';

// Reject trailing text instead of accepting just its leading number.
function decimal(value: string, context: Command.Context) {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) || !Number.isFinite(Number(value))) {
    throw new UserError(I18n.getCachedTranslator(context).translate('params.invalid_float'));
  }
  return Number(value);
}

export default class AudioPhaserCommand extends BaseAudioOrVideoCommand {
  constructor(client: CommandClient) {
    const phaser = Formatter.Commands.MediaAVManipulationAudioPhaser;
    super(client, {
      name: COMMAND_NAME,
      aliases: ['a phaser', 'phaser'],
      args: [
        {name: 'preset', aliases: ['p'], type: (value: string) => value.replace(/^(['"])(.*)\1$/, '$2'),
          metadata: {description: 'Name or number from 0 to 6 in order, ' + phaser.PRESETS.join(', ')}},
        {name: 'rate', type: decimal, metadata: {description: 'Speed multiplier, default 1'}},
        {name: 'period', type: decimal, metadata: {description: 'Seconds per cycle, overrides rate and tempo'}},
        {name: 'bpm', type: decimal, metadata: {description: 'Tempo for synced sweeps, default 120'}},
        // Preserve the preset's sync setting when the switch is absent.
        {name: 'sync', type: Boolean, default: () => undefined, metadata: {description: 'Sync to one beat for Square or four beats otherwise'}},
        {name: 'nosync', type: Boolean, metadata: {description: 'Use the free running sweep even for Square'}},
        {name: 'feedback', type: decimal, metadata: {description: 'Feedback from 0 to 10'}},
        {name: 'mix', type: decimal, metadata: {description: 'Original (0) to fully phased (10)'}},
        {name: 'stages', type: Parameters.number({min: 1, max: 64}), metadata: {description: '1 to 64 all-pass stages'}},
        {name: 'fscale', type: decimal, metadata: {description: 'Frequency in Hz at full sweep, default 5000'}},
        {name: 'gain', type: decimal, metadata: {description: 'Output gain in dB, default 0'}},
        {name: 'list', type: Boolean, metadata: {description: 'List the seven presets without rendering media'}},
      ],
      metadata: {
        category: CommandCategories.AUDIO,
        description: 'Apply a sweeping phaser to audio or a video soundtrack',
        examples: [
          COMMAND_NAME,
          COMMAND_NAME + ' -list',
          COMMAND_NAME + ' -preset "16 Segments" -rate 2 -feedback 7 -mix 8',
          COMMAND_NAME + ' -p Square -bpm 140 -sync -gain -3',
        ],
        id: phaser.COMMAND_ID,
        usage: '?<emoji,user:id|mention|name,url> (-preset <name|0-6>) (-rate <float>) (-period <seconds>) (-bpm <float>) (-sync|-nosync) (-feedback <0-10>) (-mix <0-10>) (-stages <1-64>) (-fscale <Hz>) (-gain <dB>) (-list)',
      },
    });
  }

  async getArgs(attributes: CommandAttributes, context: Command.Context) {
    if (/^--?list$/i.test(attributes.content.trim())) {
      return {errors: {}, parsed: {list: true}};
    }
    return super.getArgs(attributes, context);
  }

  onBeforeRun(context: Command.Context, args: {url?: string | null, list?: boolean}) {
    return !!args.list || super.onBeforeRun(context, args);
  }

  async run(context: Command.Context, args: Formatter.Commands.MediaAVManipulationAudioPhaser.CommandArgs) {
    return Formatter.Commands.MediaAVManipulationAudioPhaser.createMessage(context, args);
  }
}
