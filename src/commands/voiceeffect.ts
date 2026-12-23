import { Command, CommandClient, Interaction, Structures } from 'detritus-client';
import { ApplicationCommandOptionTypes } from 'detritus-client/lib/constants';

import { CommandCategories } from '../constants';
import { Parameters } from '../utils';
import type { CommandArgs, VoiceEffect } from '../utils/formatter/commands/media.av.manipulation.audio.voiceeffect';

import { BaseInteractionMediasCommandOption } from './interactions/basecommand';
import { BaseAudioOrVideosCommand } from './prefixed/basecommand';


const originalTags = {'4orm': '4ormulator', orangevocoder: 'Orange Vocoder', vocodex: 'Vocodex'};

// Keep the original slot numbers visible, including which patches need a carrier.
const presets = {
  '4orm': Array.from({length: 32}, (_, i) => i >= 29 ? 'Stereo or second track' : i >= 27 ? 'Noise' : 'Effect'),
  orangevocoder: [
    'Default (Indigo)', 'Full Chord', 'Rotating Robot', 'Upset', 'Robot Voice', 'One Note Voc', 'Ethereal Voices',
    'Fmaj Vocoder', 'Weird Talk', 'Jazz Vocoder', 'Ring Mod Vocoder', 'Weird Ring&Sync', 'Talking Voices',
    'Synthtic Speech', 'Narrator II', 'Rubber Tongue', 'AM Radio', 'Synth 1', '1000 Flutes', 'Talking of Flutes...',
    'String Arpeggio', 'Crystal', 'Phat', 'Synth 2', 'Squared Voc', 'Dephectiphe', 'Noise Only', 'Mosquito',
    'Radar Pulse Train', 'On the Bridge', "Sync'n'Ring", 'Prutz', 'Basique', 'Subtle Maxxout', 'Default (slots 34 to 63)',
  ],
  vocodex: [
    'Bark scale', 'Sidechained carrier', 'Sidechained modulator', 'Stereo interlacing', 'Default', 'Autovocoding',
    'Chord', 'Clearer', 'Elderly', 'For drums 2', 'For drums', 'Group', 'Helium', 'More testosterone', 'Old school',
    'Power', 'Robot', 'Backing voices', 'Droplets', 'Reverb 2', 'Reverb',
  ],
};

const notes = {name: 'notes', description: 'Up to eight notes like C3,E3,G3 or MIDI numbers like 48,52,55 instead of a second track'};
const tones = [
  'Bright', 'Car horn', 'Chip', 'Elderly', 'Ensemble', 'Flanged pulse', 'Flanged saw', 'Gargling', 'Growling',
  'Harsh', 'Machine 2', 'Machine', 'Organ', 'PWM', 'Panner', 'Phased 2', 'Phased', 'Power', 'Pulse', 'Robot saw',
  'Saw', 'Scythe', 'Supersaw', 'Tube', 'Weird',
];
const motion = {name: 'motion', description: 'Animate the synth as notes play'};
const chorus = {name: 'chorus', description: 'Widen the synth with stereo chorus'};

const melody = {name: 'melody', description: 'Play notes in order, e.g. C4 E4 G4:2 r C4+E4+G4:2. Use a preset with a built-in synth'};
const tempo = {name: 'bpm', description: 'Tempo for typed melodies, 20 to 400 BPM (default 120). MIDI keeps its own tempo'};
const midiLink = {name: 'midi-url', label: 'midiUrl', description: 'MIDI score URL in place of a melody or a second audio track'};
const gain = {name: 'gain', description: 'Custom carrier volume, 0 to 8 (default 1)'};
const carrierInputs = 'Attach two audio or video files or paste both URLs, voice first and music second.';

export class VoiceEffectCommand extends BaseAudioOrVideosCommand {
  constructor(client: CommandClient, readonly effect: VoiceEffect) {
    const {engine, presetHelp, example, COMMAND_ID} = effect;
    const fourm = engine === '4orm';
    const vocodex = engine === 'vocodex';
    const carrier = engine + ' https://cdn.nsb.gg/assets/samples/voice.mp3 https://cdn.nsb.gg/assets/samples/music.mp3';
    super(client, {
      name: engine,
      aliases: ['audio ' + engine, 'a ' + engine],
      minAmount: 1,
      maxAmount: 2,
      type: Parameters.mediaUrls({
        audio: true, video: true, image: false, minAmount: 1, maxAmount: 2, skipFiles: Parameters.MIDI_FILE_EXTENSIONS,
      }),
      args: [
        {name: 'preset', aliases: fourm ? ['p', 'effect', 'e'] : ['p'], metadata: {description: presetHelp}},
        ...(fourm ? [] : [{name: gain.name, aliases: ['g', 'carrier-gain', 'carriergain', 'carrier_gain'], type: 'float' as const, metadata: {description: gain.description}}]),
        ...(vocodex ? [
          {name: 'tone', type: (value: string) => value.replace(/^(['"])(.*)\1$/, '$2'),
            metadata: {description: 'Synth sounds include ' + tones.join(', ')}},
          ...[motion, chorus].map(({name, description}) => ({name, type: Boolean, metadata: {description}})),
        ] : []),
        ...(fourm ? [] : [{name: notes.name, aliases: ['n', 'chord'], metadata: {description: notes.description}}]),
        {name: melody.name, aliases: ['m'], metadata: {description: melody.description}},
        {name: tempo.name, aliases: ['t'], type: 'float' as const, metadata: {description: tempo.description}},
        {name: midiLink.name, label: midiLink.label, aliases: ['midi', 'midiurl'], metadata: {description: midiLink.description}},
      ],
      metadata: {
        category: CommandCategories.AUDIO,
        credits: effect.CREDITS,
        creditsFor: `original ${originalTags[engine]} tag`,
        description: fourm
          ? `Shape audio with 32 rhythmic effects. Only presets 30, 31 and 32 accept a custom carrier. ${carrierInputs}`
          : `Make a voice sing with the built-in synth or a custom carrier. ${carrierInputs} Adjust the music volume with -gain.`,
        // Show the two URLs first, then use attachments to keep plain-text help in one message.
        examples: [
          carrier + (fourm ? ' -preset 31' : ''),
          engine + (fourm ? ' -preset 31' : ' -gain 0.5'),
          engine + ' -preset ' + example + (vocodex ? ' -tone Flanged saw -motion -chorus' : ''),
          ...(fourm ? [] : [engine + ' -notes C3,E3,G3']),
          engine + ' -melody C4 E4 G4:2 r C4+E4+G4:2 -bpm 160',
        ],
        id: COMMAND_ID,
        usage: [
          engine === 'orangevocoder' ? '<voice> [carrier]' : '<voice> [custom carrier]',
          ...(fourm ? [
            'With music, use -preset 30 to 32',
            '',
            'Without a second track',
            '(-preset <1-32>)',
          ] : [
            '(-gain <0-8>) (-preset <name|#>)',
            '',
            'Synth only (no second track)',
          ]),
          ...(vocodex ? ['(-tone name) (-motion) (-chorus)'] : []),
          ...(fourm ? [] : ['(-notes <C3,E3,G3>) |']),
          '(-melody <notes> -bpm <20-400>) |',
          '(-midi-url <URL> | attach .mid)',
        ].join('\n'),
      },
    });
    // Detritus defaults prefix switches to false. Keep omitted synth options
    // absent just like slash options, including when forwarding old pipes.
    for (const arg of this.argParser.args) {
      if (arg.name === motion.name || arg.name === chorus.name) arg.default = undefined;
    }
  }

  async run(context: Command.Context, args: CommandArgs) {
    if (!args.midiUrl) {
      const midiUrl = await Parameters.findFileUrl(context, Parameters.MIDI_FILE_EXTENSIONS);
      if (midiUrl) return this.effect.createMessage(context, {...args, midiUrl});
    }
    return this.effect.createMessage(context, args);
  }
}

export class VoiceEffectOption extends BaseInteractionMediasCommandOption {
  constructor(readonly effect: VoiceEffect) {
    const fourm = effect.engine === '4orm';
    super({
      name: effect.engine,
      description: effect.description,
      metadata: {id: effect.COMMAND_ID, credits: effect.CREDITS},
      minAmount: 1,
      maxAmount: 2,
      options: [
        {
          name: 'preset', description: effect.presetHelp,
          onAutoComplete: async (context) => {
            const search = String(context.value ?? '').trim().toLowerCase();
            const choices = presets[effect.engine].map((label, i) => {
              const value = String(effect.engine === '4orm' ? i + 1 : i);
              const external = effect.engine === 'vocodex' && (i < 6 || [17, 19, 20].includes(i));
              return {name: value + ' · ' + label + (external ? ' (tone or second track required)' : ''), value};
            }).filter(choice => choice.name.toLowerCase().includes(search));
            return context.respond({choices: choices.slice(0, 25)});
          },
        },
        ...(fourm ? [] : [{...notes}]),
        ...(effect.engine === 'vocodex' ? [
          {name: 'tone', description: 'Synth sound instead of a second track', choices: tones.map(name => ({name, value: name}))},
          {...motion, type: Boolean}, {...chorus, type: Boolean},
        ] : []),
        {...melody}, {...tempo, type: 'number' as const, minValue: 20, maxValue: 400},
        {name: 'midi', description: 'MIDI file (.mid or .midi) to play with the built-in synth', type: ApplicationCommandOptionTypes.ATTACHMENT as const},
        {...midiLink},
        ...(fourm ? [] : [{...gain, type: 'number' as const, minValue: 0, maxValue: 8}]),
      ],
    }, {skipFiles: Parameters.MIDI_FILE_EXTENSIONS, audio: true, video: true, image: false});
  }

  async run(context: Interaction.InteractionContext, args: CommandArgs & {midi?: Structures.Attachment}) {
    const attachment = args.midi || context.data.resolved?.attachments?.find(
      a => Parameters.MIDI_FILE_EXTENSIONS.some(ext => a.filename?.toLowerCase().endsWith(ext)),
    );
    if (attachment) {
      const midiUrl = attachment.url || attachment.proxyUrl;
      return this.effect.createMessage(context, {...args, midiUrl, urls: args.urls.filter(url => url !== midiUrl)});
    }
    return this.effect.createMessage(context, args);
  }
}
