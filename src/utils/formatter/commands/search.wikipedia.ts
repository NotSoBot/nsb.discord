import { Command, Interaction } from 'detritus-client';
import { Markup } from 'detritus-client/lib/utils';

import { searchWikipedia } from '../../../api';
import { RestResponsesRaw } from '../../../api/types';
import { EmbedColors, UserSettingsResponseDisplayTypes } from '../../../constants';
import {
  DefaultParameters, DisplayPayload, createPaginatorMediaCache, displayDetail, displayDetailsLine,
  displayReply, displayTimestamp, getResponseDisplayForReply,
} from '../../../utils';
import { getTranslator, Translator } from '../../i18n';


export const COMMAND_ID = 'search.wikipedia';
export const MAX_QUERY_LENGTH = 300;
const LICENSE = 'CC BY-SA 4.0';
const LICENSE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/';

export interface CommandArgs {
  query: string,
}

const graphemes = new Intl.Segmenter();

// Measure visible columns before Discord escaping adds zero-width characters.
function labelWidth(label: string): number {
  let width = 0;
  for (const {segment} of graphemes.segment(label)) {
    if (/^\p{Cf}+$/u.test(segment)) continue;
    width += /[\p{Script=Han}\p{Script=Hangul}\u3000-\u30ff\uff01-\uff60\p{Emoji_Presentation}]/u.test(segment) ? 2 : 1;
  }
  return width;
}

function factLines(facts: RestResponsesRaw.WikipediaArticle['sections'][number]['facts'], codeBlocks: boolean) {
  const labels = facts.map(({label}) => label.replace(/\s*[:：]$/, ''));
  if (!codeBlocks) {
    return facts.map(({value}, i) => displayDetail(Markup.escape.all(labels[i]), Markup.escape.all(value)));
  }
  const widths = labels.map(labelWidth);
  const widest = Math.max(...widths);
  return facts.map(({value}, i) => {
    const padding = ' '.repeat(widest - widths[i] + 1);
    return Markup.escape.codeblock(`${labels[i]}:${padding}${value}`);
  });
}

function createPayload(
  article: RestResponsesRaw.WikipediaArticle,
  display: UserSettingsResponseDisplayTypes,
  {language, translate}: Translator,
  canAttach: boolean,
): DisplayPayload {
  const {sections, contributors, edited, views_30d} = article;
  const title = Markup.escape.all(article.title, {limit: 240});
  const description = [
    article.description && article.description !== article.summary && Markup.italics(article.description, {limit: 135}),
    Markup.escape.all(article.summary, {limit: 610}),
  ].filter(Boolean).join('\n\n');
  // Embed footers are plain text. Keep the clickable license just above Wikipedia there.
  const embed = display === UserSettingsResponseDisplayTypes.LEGACY;
  const license = Markup.url(LICENSE, `<${LICENSE_URL}>`);
  const note = displayDetailsLine([
    contributors === null ? null : translate('search_wikipedia.contributors', {
      count: contributors.toLocaleString(language) + (article.more_contributors ? '+' : ''),
    }),
    edited && translate('search_wikipedia.edited', {date: displayTimestamp(edited)}),
    views_30d === null ? null : translate('search_wikipedia.views', {count: views_30d.toLocaleString(language)}),
    embed && license,
  ]);
  const footer = displayDetailsLine(['Wikipedia', !embed && license]);
  const payload: DisplayPayload = {
    color: EmbedColors.DEFAULT, title, url: article.url, description, note, footer,
    titleLinkLabel: translate('search_wikipedia.read'),
  };

  // The API splits long groups to fit a photo caption. Discord can expand a whole heading at once.
  const groups = new Map<string, typeof sections[number]['facts']>();
  for (const {heading, facts} of sections) {
    const name = heading || translate('search_wikipedia.facts');
    groups.set(name, [...(groups.get(name) || []), ...facts]);
  }

  // Leave room for the invoker and Markdown. Keep the article inline even for very large infoboxes.
  const limit = display === UserSettingsResponseDisplayTypes.NO_EMBED ? 2000 : 4000;
  const codeBlocks = display !== UserSettingsResponseDisplayTypes.DEFAULT;
  const fence = Markup.Strings.CODEBLOCK;
  let remaining = limit - title.length - article.url.length - description.length - note.length - footer.length - 128;
  payload.details = [];
  for (const [heading, facts] of groups) {
    const name = Markup.escape.all(heading, {limit: 100});
    remaining -= name.length + 8;
    if (codeBlocks) remaining -= 2 * (fence.length + 1);
    // Count the padding and any escaped backticks against the message limit.
    const visible: Array<string> = [];
    for (const line of factLines(facts, codeBlocks)) {
      if (line.length + 1 > remaining) break;
      visible.push(line);
      remaining -= line.length + 1;
    }
    if (visible.length) {
      payload.details.push({name, value: visible.join('\n'), expanded: false});
    }
    if (visible.length < facts.length) {
      const last = payload.details.at(-1);
      if (last) last.value += '\n…';
      if (canAttach) {
        const full = Array.from(groups, ([name, rows]) => [
          name,
          ...rows.map(({label, value}) => label + ' — ' + value),
        ].join('\n'));
        const credit = `Wikipedia • ${LICENSE} • ${LICENSE_URL}`;
        payload.files = [{filename: 'wikipedia.txt', value: [article.title, ...full, article.url, credit].join('\n\n')}];
      }
      break;
    }
  }
  if (codeBlocks && payload.details.length) {
    const blocks = payload.details.map(({name, value}) => [`**${name}**`, fence, value, fence].join('\n'));
    payload.description = [description, ...blocks].filter(Boolean).join('\n\n');
    delete payload.details;
  }
  return payload;
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const translator = await getTranslator(context);
  const language = translator.language.split('-')[0];
  const {article} = await searchWikipedia(context, {
    query: args.query.trim(),
    language: language === 'nb' ? 'no' : language,
  });
  if (!article) {
    return displayReply(context, {description: translator.translate('search_wikipedia.no_article')});
  }
  const display = await getResponseDisplayForReply(context);
  const canAttach = !(context instanceof Command.Context) || context.channel?.canAttachFiles !== false;
  const payload = createPayload(article, display, translator, canAttach);
  if (article.thumbnail && canAttach && display !== UserSettingsResponseDisplayTypes.NO_EMBED) {
    const fetchMedia = createPaginatorMediaCache(context, {safe: DefaultParameters.safe(context)});
    const photo = await fetchMedia(1, article.thumbnail).catch(() => undefined);
    if (photo) {
      const url = `attachment://${photo.filename}`;
      if (display === UserSettingsResponseDisplayTypes.LEGACY) {
        payload.thumbnail = url;
      } else {
        payload.image = url;
      }
      payload.files = [photo, ...(payload.files || [])];
    }
  }
  return displayReply(context, payload);
}
