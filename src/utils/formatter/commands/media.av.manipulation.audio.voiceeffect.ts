import { Command, Interaction } from 'detritus-client';

import { mediaAVManipulationAudioVoiceEffect } from '../../../api';
import type { RestOptions } from '../../../api/types';
import { DefaultParameters, jobReply } from '../../../utils';
import * as Mediascript from '../mediascript';
import { REGEX_MIDI_URL } from './media.av.manipulation.audio.vocoder.melody';


type Context = Command.Context | Interaction.InteractionContext;
type Options = RestOptions.MediaAVManipulationAudioVoiceEffect;
const CREDITS = [{id: '1260003107681730642', name: 'supersoup'}];

export interface CommandArgs extends Pick<Options, 'file' | 'gain' | 'notes' | 'preset' | 'melody' | 'bpm' | 'midiUrl' | 'tone' | 'motion' | 'chorus'> {
  urls: Array<string>,
}

function voiceEffect(engine: Options['engine'], description: string, presetHelp: string, example: string) {
  const createJob = (context: Context, args: CommandArgs) => {
    const midiUrl = args.midiUrl || args.urls?.find(url => REGEX_MIDI_URL.test(url));
    const urls = midiUrl ? args.urls?.filter(url => url !== midiUrl) : args.urls;
    return mediaAVManipulationAudioVoiceEffect(context, {
      ...args, engine, urls, midiUrl, safe: DefaultParameters.safe(context),
    });
  };
  const preview: RestOptions.CommandPreview = {
    example: engine, inputs: ['voice'], script: ['load FILE_1 audio', engine + ' audio', 'render audio'].join('\n'),
  };
  return {
    COMMAND_ID: 'media.av.manipulation.audio.' + engine,
    CREDITS,
    IS_PIPEABLE: true,
    PREVIEW: preview,
    engine, description, presetHelp, example, createJob,
    createMediascript(args: CommandArgs, chain: Mediascript.MediascriptChain) {
      if (args.midiUrl || args.urls?.some(url => REGEX_MIDI_URL.test(url))) return null;
      return Mediascript.line(engine, chain.key, {
        preset: args.preset, notes: args.notes, melody: args.melody, bpm: args.bpm, carrier_gain: args.gain,
        tone: args.tone, motion: args.motion, chorus: args.chorus,
        carrier: args.urls?.[1] ? chain.load(args.urls[1]) : undefined,
      });
    },
    async createMessage(context: Context, args: CommandArgs) {
      return jobReply(context, await createJob(context, args));
    },
  };
}

export type VoiceEffect = ReturnType<typeof voiceEffect>;
export const MediaAVManipulationAudio4orm = voiceEffect(
  '4orm', 'Shape audio with 32 rhythmic 4orm effects', 'Effect 1 to 32 (default 1). Only 30 to 32 accept a second track', '17',
);
export const MediaAVManipulationAudioOrangeVocoder = voiceEffect(
  'orangevocoder', 'Make a voice sing with Orange Vocoder or a second track', 'Name or number 0 to 63 (default 0, Indigo)', '4',
);
export const MediaAVManipulationAudioVocodex = voiceEffect(
  'vocodex', 'Make a voice sing with Vocodex. Add your own music as the second track for a custom carrier',
  'Preset 0 to 20 or name (default Power). 0 to 5, 17, 19 and 20 need a tone or carrier', 'Helium',
);
