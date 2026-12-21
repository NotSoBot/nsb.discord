import { Command, Interaction } from 'detritus-client';
import { Markup } from 'detritus-client/lib/utils';

import { MediaQuoteThemes } from '../../constants';
import { UserError } from '../errors';
import { getCachedTranslator } from '../i18n';
import { toTitleCase } from '../tools';


const basic = new Set([
  MediaQuoteThemes.ASH, MediaQuoteThemes.DARK, MediaQuoteThemes.ONYX,
  MediaQuoteThemes.MIDNIGHT, MediaQuoteThemes.LIGHT, MediaQuoteThemes.DUSK,
]);
const labels: Partial<Record<MediaQuoteThemes, string>> = {
  [MediaQuoteThemes.ASH]: 'Ash (Default)',
  [MediaQuoteThemes.DUSK]: 'Dusk (Violet)',
  [MediaQuoteThemes.NITRO_DUSK]: 'Dusk (Nitro)',
  [MediaQuoteThemes.LOFI_VIBES]: 'LoFi Vibes',
  [MediaQuoteThemes.UNDER_THE_SEA]: 'Under the Sea',
};

function normalize(value: string): string {
  return value.toLowerCase().replace(/[\s_()-]+/g, '').replace('sherbet', 'sherbert');
}

const themes = Object.values(MediaQuoteThemes).map(value => {
  const name = labels[value] || toTitleCase(value.replace(/-/g, ' '));
  const keys = [normalize(value), normalize(name)];
  return {value, name, keys};
});

// Autocomplete values can also be typed by hand. Only accept complete names on either command.
export function quoteTheme(value: string, context?: Command.Context | Interaction.InteractionContext): MediaQuoteThemes {
  const key = normalize(value);
  const theme = themes.find(item => item.keys.includes(key) || (!basic.has(item.value) && key === 'nitro' + item.keys[0]));
  if (theme) return theme.value;
  const choices = themes.map(item => Markup.codestring(item.value)).join(', ');
  throw new UserError(getCachedTranslator(context).translate('params.must_be_one_of', {choices}));
}

Object.assign(quoteTheme, {
  choices: themes.map(({value, name}) => ({value, description: name})),
});

// Discord only shows 25 choices. Searching "nitro" brings up the entire gradient catalog.
export function autocompleteQuoteTheme(context: Interaction.InteractionAutoCompleteContext) {
  const key = normalize(context.value || '');
  const nitro = key.startsWith('nitro');
  const query = nitro ? key.slice(5) : key;
  const choices = themes
    .filter(item => (!nitro || !basic.has(item.value)) && item.keys.some(alias => alias.includes(query)))
    .slice(0, 25).map(({name, value}) => ({name, value}));
  return context.respond({choices});
}
