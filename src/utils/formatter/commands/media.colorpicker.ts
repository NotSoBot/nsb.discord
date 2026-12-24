import { Command, Interaction } from 'detritus-client';
import { InteractionCallbackTypes, MessageComponentButtonStyles } from 'detritus-client/lib/constants';
import { ComponentActionRow, intToHex } from 'detritus-client/lib/utils';

import { waitForJobRuns } from '../../../commandresults';
import { colorModal } from '../../colorpicker';
import { getCachedTranslator } from '../../i18n';
import { CommandRunCancelledError, getMediaReplyActionsTimeout, MediaReplyActions, renderEphemeralDisplay } from '../../../utils';
import { PhaseMachine, TransitionTable } from '../../statemachine';
import { parseColor } from './tools.color';

type ColorPickerState =
  | { phase: 'idle' }
  | { phase: 'rendering'; stripOnSettle: boolean }
  | { phase: 'closed' };

const COLOR_PICKER_TRANSITIONS: TransitionTable<ColorPickerState['phase']> = {
  idle: ['rendering', 'closed'],
  rendering: ['idle', 'closed'],
  closed: [],
};

// Reuse the original input and arguments, never the reduced or transparent result.
// A replacement job owns its own picker. Retire the old modal if the row expires.
export function mediaColorPicker(
  context: Command.Context | Interaction.InteractionContext,
  colors: Array<number | undefined>,
  render: (hex: string[]) => Promise<unknown>,
): MediaReplyActions {
  const translator = getCachedTranslator(context);
  const title = translator.translate(colors.length === 1 ? 'tools_color.pick' : 'tools_color.pick_gradient');
  const inputs = colors.map((color, i) => ({
    color,
    label: colors.length === 1 ? title : translator.translate('info.role.color') + ' ' + (i + 1),
  }));
  const machine = new PhaseMachine<ColorPickerState>({
    name: 'MediaColorPicker',
    initial: { phase: 'idle' },
    transitions: COLOR_PICKER_TRANSITIONS,
  });
  let pendingStrip: (() => Promise<void>) | null = null;
  const row = new ComponentActionRow();
  row.createButton({
    emoji: '🎨', label: title, style: MessageComponentButtonStyles.SECONDARY,
    run: async ctx => {
      if (!machine.is('idle') || ctx.userId !== context.userId) return ctx.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE);
      return ctx.respond(colorModal(title, inputs, async (submit, values) => {
        if (!machine.is('idle') || submit.userId !== context.userId) return submit.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE);
        if (!machine.transitionFrom('idle', { phase: 'rendering', stripOnSettle: false })) {
          return submit.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE);
        }
        await submit.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE);
        try {
          context.metadata = context.metadata || {};
          context.metadata.started = Date.now();
          await render(values.map(value => intToHex(value, true)));
          await waitForJobRuns(context);
          machine.transitionFrom('rendering', { phase: 'closed' });
        } catch (error) {
          if (error instanceof CommandRunCancelledError) {
            machine.transitionFrom('rendering', { phase: 'closed' });
            return;
          }
          const stripOnSettle = machine.state.phase === 'rendering' && machine.state.stripOnSettle;
          if (stripOnSettle) {
            machine.transitionFrom('rendering', { phase: 'closed' });
            if (pendingStrip) {
              const strip = pendingStrip;
              pendingStrip = null;
              await strip().catch(() => undefined);
            }
          } else {
            machine.transitionFrom('rendering', { phase: 'idle' });
          }
          return submit.createMessage(renderEphemeralDisplay(submit, translator, {description: translator.translate('media.job_failed', {error: translator.translate('common.unknown')})}));
        }
      }));
    },
  });
  return {
    rows: [row],
    timeout: getMediaReplyActionsTimeout(context, 5 * 60 * 1000),
    onTimeout: async strip => {
      if (machine.phase === 'closed') return;
      if (machine.state.phase === 'rendering') {
        machine.state.stripOnSettle = true;
        pendingStrip = strip;
        return;
      }
      if (!machine.transitionFrom('idle', { phase: 'closed' })) return;
      await strip();
    },
  };
}

// The modal can represent up to five opaque stops. Leave complex CSS and alpha
// gradients alone rather than changing their meaning when the user submits.
export function gradientPicker(
  context: Command.Context | Interaction.InteractionContext,
  stops: string,
  render: (stops: string) => Promise<unknown>,
): MediaReplyActions | undefined {
  const tokens = stops.trim().split(/\s+/);
  if (tokens.length < 2 || tokens.length > 5) return;
  const colors: number[] = [];
  const positions: string[] = [];
  for (const token of tokens) {
    const match = token.match(/^(#?[a-z0-9_-]+)(,[0-9.]+)?$/i);
    if (!match || match[1].toLowerCase() === 'random') return;
    const value = parseColor(match[1]);
    if (value === null) return;
    colors.push(value);
    positions.push(match[2] || '');
  }
  return mediaColorPicker(context, colors, hex => render(hex.map((value, i) => value + positions[i]).join(' ')));
}
