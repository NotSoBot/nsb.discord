import { Command, Interaction } from 'detritus-client';

import type { RestOptions } from '../../../api/types';
import * as Mediascript from '../mediascript';
import * as Glitch from './media.iv.manipulation.glitch';


export const COMMAND_ID = 'media.iv.manipulation.glitch.png';
export const IS_PIPEABLE = true;
export const PREVIEW: RestOptions.CommandPreview = {
  example: 'pngglitch -amount 50 -iterations 12 -seed 68',
  inputs: ['b1'],
  script: 'load FILE_1 img\npngglitch img amount=50 iterations=12 seed=68\nrender img image/png',
};

export interface CommandArgs extends Glitch.CommandArgs {}

type Context = Command.Context | Interaction.InteractionContext;
export function createJob(context: Context, args: Parameters<typeof Glitch.createJob>[1]) {
  return Glitch.createJob(context, {...args, png: true});
}

export function createMediascript(args: CommandArgs, chain: Mediascript.MediascriptChain) {
  return Glitch.createMediascript({...args, png: true}, chain);
}

export function createMessage(context: Context, args: CommandArgs) {
  return Glitch.createMessage(context, {...args, png: true});
}
