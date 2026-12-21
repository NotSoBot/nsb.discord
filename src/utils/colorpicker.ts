import { InteractionCallbackTypes, MessageComponentInputTextStyles, MessageFlags } from 'detritus-client/lib/constants';
import { InteractionModal, InteractionModalContext, intToHex } from 'detritus-client/lib/utils';

export interface ColorInput {
  label: string,
  color?: number,
}

// Discord submits an integer (including zero). Older Detritus builds accept the
// same choice as a six-digit hex code through a text input until upgraded.
export function colorModal(
  title: string,
  inputs: ColorInput[],
  onPick: (ctx: InteractionModalContext, colors: number[]) => Promise<unknown>,
): InteractionModal {
  const modal = new InteractionModal({
    title: title.slice(0, 45),
    run(ctx, args) {
      const colors = inputs.map((_, i) => {
        const value = args['color' + i];
        return (typeof value === 'string' && /^#?[0-9a-f]{6}$/i.test(value)) ? parseInt(value.replace('#', ''), 16) : value;
      });
      if (!colors.every(color => Number.isInteger(color) && color >= 0 && color <= 0xffffff)) {
        return ctx.respond(InteractionCallbackTypes.CHANNEL_MESSAGE_WITH_SOURCE, {flags: MessageFlags.EPHEMERAL, content: '#RRGGBB'});
      }
      return onPick(ctx, colors);
    },
  });
  for (const [i, input] of inputs.entries()) {
    const label = {label: input.label.slice(0, 45)};
    const customId = 'color' + i;
    if ('createColorPicker' in modal && typeof modal.createColorPicker === 'function') {
      modal.createColorPicker(label, {customId, default: input.color, required: true});
    } else {
      modal.createLabel(label).createInputText({
        customId, required: true, style: MessageComponentInputTextStyles.SHORT,
        minLength: 6, maxLength: 7, placeholder: '#RRGGBB',
        value: input.color === undefined ? undefined : intToHex(input.color, true),
      });
    }
  }
  return modal;
}
