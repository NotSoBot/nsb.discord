import { Command, Interaction } from 'detritus-client';

import { mediaAVManipulationAudioPhaser } from '../../../api';
import type { RestOptions } from '../../../api/types';
import { DefaultParameters, editOrReply, jobReply } from '../../../utils';
import * as Mediascript from '../mediascript';


export const COMMAND_ID = 'media.av.manipulation.audio.phaser';
export const IS_PIPEABLE = true;
export const PRESETS = ['Classic Phaser', 'Ramp', 'Sawtooth', 'Square', '16 Segments', 'Excited', '1 minute'];
export const PREVIEW: RestOptions.CommandPreview = {
  example: 'audio phaser',
  inputs: ['voice'],
  script: ['load FILE_1 audio', 'audiophaser audio', 'render audio'].join('\n'),
};

type Context = Command.Context | Interaction.InteractionContext;
export interface CommandArgs extends RestOptions.MediaAVManipulationAudioPhaser {
  list?: boolean,
}

function settings(args: CommandArgs) {
  const {preset, rate, period, bpm, feedback, mix, stages, fscale, gain} = args;
  return {
    preset, rate, period, bpm, sync: args.sync, nosync: args.nosync || undefined,
    feedback, mix, stages, fscale, gain,
  };
}

export function createJob(context: Context, args: CommandArgs) {
  return mediaAVManipulationAudioPhaser(context, {
    ...settings(args), url: args.url, file: args.file, safe: DefaultParameters.safe(context),
  });
}

export function createMediascript(args: CommandArgs, chain: Mediascript.MediascriptChain) {
  if (args.list) return null;
  return Mediascript.line('audiophaser', chain.key, settings(args));
}

export async function createMessage(context: Context, args: CommandArgs) {
  if (args.list) {
    return editOrReply(context, [
      '**Phaser presets**', ...PRESETS.map((name, i) => String(i) + ' · ' + name),
      'Classic Phaser is the default. Square syncs to one beat. 1 minute runs once.',
    ].join('\n'));
  }
  return jobReply(context, await createJob(context, args));
}
