import type { Embed } from 'detritus-client/lib/utils';
import type { Translator } from '../i18n';
import { TagError } from './exceptions';


// Each paginator page is a separate message. Nested tags, on the other hand, share the parent's budget.
export function checkEmbedLimits(embeds: Array<Embed>, translate: Translator['translate']): void {
  let total = 0;
  function check(part: string, value: unknown, max: number, required = false) {
    if (!required && value == null) return;
    if (typeof(value) !== 'string' || (required && !value.trim())) {
      throw new TagError(translate('tagscript.invalid_embed_given'));
    }
    const length = value.trim().length;
    if (max < length) {
      throw new TagError(translate('tagscript.embed_text_limit', {part, max}));
    }
    total += length;
  }

  for (const embed of embeds) {
    check('title', embed.title, 256);
    check('description', embed.description, 4096);
    if (embed.author) check('author.name', embed.author.name, 256, true);
    if (embed.footer) check('footer.text', embed.footer.text, 2048, true);
    if (embed.fields) {
      if (25 < embed.fields.length) {
        throw new TagError(translate('tagscript.embed_field_limit'));
      }
      for (const [index, field] of embed.fields) {
        check(`fields[${index}].name`, field?.name, 256, true);
        check(`fields[${index}].value`, field?.value, 1024, true);
      }
    }
    if (6000 < total) {
      throw new TagError(translate('tagscript.embed_total_limit'));
    }
  }
}


export function uploadFilename(file: {filename: string, spoiler?: boolean}): string {
  return (file.spoiler && !file.filename.startsWith('SPOILER_')) ? `SPOILER_${file.filename}` : file.filename;
}

export function checkFilename(file: {filename: string, spoiler?: boolean}, index: number, translate: Translator['translate']): void {
  if (256 < uploadFilename(file).length) {
    throw new TagError(translate('tagscript.filename_limit', {index: index + 1}));
  }
}
