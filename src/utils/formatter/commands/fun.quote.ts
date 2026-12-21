import { Command, Interaction, Structures } from 'detritus-client';
import { InteractionTypes, MessageEmbedTypes, MessageTypes, StickerFormats } from 'detritus-client/lib/constants';
import moment from 'moment';
import 'moment-timezone';

import { mediaICreateQuote } from '../../../api';
import { RestOptions } from '../../../api/types';
import { MediaQuoteLightThemes, MediaQuoteThemes } from '../../../constants';
import { DefaultParameters, createTimestampMomentFromContext, displayReply, fetchMemberOrUserById, mediaReply } from '../../../utils';
import { getSelectedMessage, markSelectedMediaUsed } from '../../selectedmedia';
import { Translator, getTranslator } from '../../i18n';


export const COMMAND_ID = 'fun.quote';

// discord's limits on what it'd show, the api's too
const MAX_CONTENT_LENGTH = 4000;
const MAX_ATTACHMENTS = 10;
const MAX_MENTIONS = 50;
// users not in the cache are fetched, this many at most
const MAX_FETCHED_MENTIONS = 10;
// images come from discord's media proxy resized to this (the quote is 640px wide at 2x), never the full size original
const MAX_IMAGE_SIDE = 1280;
// discord shows its sprout badge on members who joined this long ago at most
const NEW_MEMBER_TIME = 7 * 24 * 60 * 60 * 1000;
// a reply line shows the start of the replied to message
const MAX_REPLY_LENGTH = 300;
// what the api draws of a message's components at most (it refuses more)
const MAX_COMPONENTS = 60;
const MAX_COMPONENT_DEPTH = 6;
const MAX_COMPONENT_TEXT = 12000;
// how far back `quote @user` looks for their latest message
const RECENT_MESSAGES_LIMIT = 100;
const ERROR_CODE_UNKNOWN_MESSAGE = 10008;
// how discord shows a message's time once it's older than yesterday
const ABSOLUTE_TIME_FORMAT = 'MM/DD/YYYY h:mm A';

const REGEX_TOKEN = /<(?:@!?|@&|#)\d{15,21}>|<t:-?\d{1,13}(?::[tTdDfFR])?>/g;

// the APP tag after a name: a plain one, a verified app's (with the check), or none on an app's message
export const APP_TAGS = ['app', 'verified', 'none'] as const;
export type AppTag = typeof APP_TAGS[number];

export const MAX_NAME_LENGTH = 80;
// the most colors a display name style's effect has (the api takes this many)
const MAX_NAME_STYLE_COLORS = 8;
export const MAX_COLOR_LENGTH = 32;

// what can be put over a quote's own details, each one only when it's set. they work on a real message too
export interface QuoteOverrides {
  app?: null | AppTag,
  // the name's color: a color name, `#hex` or `r,g,b` (the api reads it like every other color)
  color?: null | string,
  edited?: boolean,
  // one image under the text in place of the message's own, any url
  image?: null | string,
  imageSpoiler?: boolean,
  // the display name, a mention is that user's name
  name?: null | string,
  // the avatar, any url
  portrait?: null | string,
  reactions?: null | Array<RestOptions.MediaICreateQuoteReaction>,
  theme?: MediaQuoteThemes,
  time?: null | Date,
}

export interface CommandArgs extends QuoteOverrides {
  // discord's compact mode, no avatar and the name inline with the text
  compact?: boolean,
  light?: boolean,
  // a real message (a reply, a link/id, the context menu's): its author, text, embeds and media
  message?: null | Structures.Message,
  // what it says (as `user`, or whoever used the command)
  text?: null | string,
  // whose message it is: with text it's said as them, without it it's their latest message in the channel
  user?: null | Structures.Member | Structures.User,
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const translator = await getTranslator(context);
  const { translate } = translator;

  let message = args.message || null;
  const text = (args.text || '').trim();
  if (!message && args.user && !text) {
    message = await findLatestMessageFrom(context, args.user.id);
    if (!message) {
      return displayReply(context, {
        description: translate('fun.quote.no_recent_message', {count: RECENT_MESSAGES_LIMIT, user: args.user.mention}),
      });
    }
  }
  if (!message && !text && !args.user && !args.image && !firstImageUrl(context)) {
    const selected = getSelectedMessage(context);
    if (selected) {
      message = selected.message;
      markSelectedMediaUsed(context, selected.selection);
    }
  }

  const options = await createQuoteOptions(context, translator, message, {
    app: args.app,
    author: args.user,
    color: args.color,
    compact: args.compact,
    edited: args.edited,
    // an image sent with the command goes under typed text (a real message keeps its own unless one was named)
    image: args.image || ((message) ? null : firstImageUrl(context)),
    imageSpoiler: args.imageSpoiler,
    light: args.light,
    name: args.name,
    portrait: args.portrait,
    reactions: args.reactions,
    text,
    theme: args.theme,
    time: args.time,
  });
  if (!options) {
    return displayReply(context, {description: translate('fun.quote.nothing_to_quote')});
  }

  const response = await mediaICreateQuote(context, options);
  return mediaReply(context, response, {filename: 'quote'});
}


// what the api draws: a real message (its author, text, embeds and media), or `text` said as `author` (whoever used
// the command without one). null when there's nothing to draw. the server reports keep an image of the reported message
// drawn the same way
export async function createQuoteOptions(
  context: Command.Context | Interaction.InteractionContext,
  translator: Translator,
  message: null | Structures.Message,
  args: QuoteOverrides & {
    // the date and time instead of "Today at", for an image that's looked at later
    absoluteTime?: boolean,
    author?: null | Structures.Member | Structures.User,
    compact?: boolean,
    light?: boolean,
    text?: string,
  },
): Promise<RestOptions.MediaICreateQuote | null> {
  const text = args.text || '';
  const author = (message) ? (message.member || findMember(context, message.author.id) || message.author) : (args.author || context.member || context.user);
  const parts: QuoteContent = message ? await quoteContent(context, translator, message) : {content: text.slice(0, MAX_CONTENT_LENGTH)};
  const snapshot = message?.messageSnapshots?.values().next().value?.message;
  const forwarded = snapshot ? await quoteContent(context, translator, snapshot) : undefined;
  if (forwarded && snapshot?.timestampUnix) {
    forwarded.timestamp = createTimestampMomentFromContext(snapshot.timestampUnix, context).format(ABSOLUTE_TIME_FORMAT);
  }
  if (!parts.content && !parts.embeds?.length && !parts.media?.length && !parts.components?.length &&
      !parts.poll && !forwarded && !args.image) return null;

  const reply = (message) ? await quoteReply(context, translator, message) : null;
  const timestamp = (args.time) ? args.time.getTime() : ((message) ? message.createdAtUnix : Date.now());
  const time = createTimestampMomentFromContext(timestamp, {guildId: context.guildId, userId: context.userId});
  const quoted = quoteAuthor(author, true);
  if (args.name) {
    // a mention there is that user's name, without the sign
    const replaceMentions = await createMentionsReplacer(context, [args.name]);
    quoted.name = replaceMentions(args.name, true).slice(0, MAX_NAME_LENGTH) || quoted.name;
  }
  if (args.app) {
    quoted.bot = args.app !== 'none';
    quoted.verified = args.app === 'verified';
  }
  const image = args.image;
  const uploads = message?.attachments || (context instanceof Command.Context ? context.message.attachments : []);
  const upload = image && uploads.find(attachment =>
    [mediaKey(attachment.url), mediaKey(attachment.proxyUrl)].includes(mediaKey(image))
  );
  const theme = args.theme ?? (args.light ? MediaQuoteThemes.LIGHT : MediaQuoteThemes.ASH);
  return {
    ...parts,
    author: quoted,
    compact: !!args.compact,
    edited: !!args.edited || !!message?.editedTimestamp,
    forwarded,
    imageUrl: image || undefined,
    imageSpoiler: !!args.imageSpoiler || !!(upload && upload.hasSpoiler) || spoilerUrl(image || undefined),
    invocation: message ? quoteInvocation(context, message) : undefined,
    light: MediaQuoteLightThemes.has(theme),
    theme,
    nameColor: args.color || undefined,
    portraitUrl: args.portrait || undefined,
    reactions: args.reactions?.length ? args.reactions : message ? quoteReactions(message) : undefined,
    mentions: await quoteMentions(context, message, [
      ...quoteTexts(parts),
      ...(forwarded ? quoteTexts(forwarded) : []),
      (reply && reply.content && !reply.attachment && !reply.deleted) ? reply.content : '',
    ]),
    reply,
    safe: DefaultParameters.safe(context),
    timestamp: (args.absoluteTime) ? time.format(ABSOLUTE_TIME_FORMAT) : messageTimeText(translator, time, !!args.compact),
  };
}


// a server report's reported member drawn as they look: their avatar, name and badges over their username
export function createQuoteMemberOptions(author: Structures.Member | Structures.User): RestOptions.MediaICreateQuoteMember {
  const user = (author instanceof Structures.Member) ? author.user : author;
  // bots keep their discriminator
  const username = (user.discriminator && user.discriminator !== '0') ? `${user.username}#${user.discriminator}` : user.username;
  return {author: quoteAuthor(author, true), username};
}


// their name (with the font and effect of their display name style), top role color and avatar, with `details` the
// frame around their avatar, their server tag, their top role's icon and the new member sprout too (a reply line only
// shows the name and a small avatar)
function quoteAuthor(author: Structures.Member | Structures.User, details: boolean): RestOptions.MediaICreateQuoteAuthor {
  const member = (author instanceof Structures.Member) ? author : null;
  const user = (member) ? member.user : author as Structures.User;
  const options: RestOptions.MediaICreateQuoteAuthor = {
    avatarUrl: author.avatarUrlFormat('png', {size: (details) ? 128 : 32}),
    bot: author.bot,
    color: (member && member.color) ? `#${member.color.toString(16).padStart(6, '0')}` : null,
    name: author.name,
    verified: author.bot && author.hasVerifiedBot,
  };
  // their server one, or their own (the same for everything of theirs below)
  const nameStyles = (member && member.displayNameStyles) || user.displayNameStyles;
  if (nameStyles) {
    options.displayNameStyles = {
      colors: (nameStyles.colors || []).filter((color) => Number.isInteger(color) && 0 <= color && color <= 0xffffff).slice(0, MAX_NAME_STYLE_COLORS),
      effectId: nameStyles.effectId || 0,
      fontId: nameStyles.fontId || 0,
    };
  }
  if (!details) {
    return options;
  }

  const decoration = (member && member.avatarDecorationData) || user.avatarDecorationData;
  if (decoration && decoration.asset) {
    options.decorationUrl = `https://cdn.discordapp.com/avatar-decoration-presets/${decoration.asset}.png?size=96&passthrough=false`;
  }
  // the server tag they show beside their name, with its badge
  const guildTag = user.primaryGuild || user.clan;
  if (guildTag && guildTag.identityEnabled && guildTag.tag) {
    options.guildTag = guildTag.tag;
    if (guildTag.badge && guildTag.identityGuildId) {
      options.guildTagBadgeUrl = `https://cdn.discordapp.com/guild-tag-badges/${guildTag.identityGuildId}/${guildTag.badge}.png?size=32`;
    }
  }
  if (member) {
    // the highest role with an icon, like discord picks
    const role = member.roles.toArray()
      .filter((role): role is Structures.Role => !!role && !!(role.icon || role.unicodeEmoji))
      .sort((x, y) => y.position - x.position)[0];
    if (role) {
      if (role.icon) {
        options.roleIconUrl = role.iconUrlFormat('png', {size: 64});
      } else {
        options.roleIconEmoji = role.unicodeEmoji;
      }
    }
    options.newMember = !!member.joinedAtUnix && Date.now() - member.joinedAtUnix < NEW_MEMBER_TIME;
  }
  return options;
}


// the line above a reply: who it replied to and the first line of what they said (`Click to see attachment` with only
// files), or that it's gone
async function quoteReply(
  context: Command.Context | Interaction.InteractionContext,
  translator: Translator,
  message: Structures.Message,
): Promise<RestOptions.MediaICreateQuote['reply']> {
  const reference = message.messageReference;
  if (message.type !== MessageTypes.REPLY || !reference || !reference.messageId) {
    return null;
  }
  let replied = message.referencedMessage || reference.message || null;
  if (!replied) {
    // discord only nests the replied to message one deep, a quoted reply's own one is fetched
    try {
      replied = await context.rest.fetchMessage(reference.channelId, reference.messageId);
    } catch(error) {
      if (isUnknownMessageError(error)) {
        return {content: translator.translate('fun.quote.reply_deleted'), deleted: true};
      }
      // the bot can't read it (no permissions, a user install), no reply line then
      return null;
    }
  }
  const author = replied.member || findMember(context, replied.author.id) || replied.author;
  const parts = await quoteContent(context, translator, replied);
  const snapshot = replied.messageSnapshots?.values().next().value?.message;
  const preview = parts.content || componentTexts(parts.components || [])[0] || parts.poll?.question || snapshot?.content || '';
  // Do not cut a spoiler's closing delimiter off the reply preview and reveal the first line.
  let content = preview.split('\n')[0].slice(0, MAX_REPLY_LENGTH);
  if ((content.match(/\|\|/g)?.length || 0) % 2) content = content.slice(0, content.lastIndexOf('||')) + '…';
  if (!content && hasQuoteContent(replied)) {
    return {attachment: true, author: quoteAuthor(author, false), content: translator.translate('fun.quote.click_to_see_attachment')};
  }
  return {author: quoteAuthor(author, false), content};
}


function isUnknownMessageError(error: any): boolean {
  return !!error && !!error.response && (error.response.statusCode === 404 || error.code === ERROR_CODE_UNKNOWN_MESSAGE);
}


function findMember(context: Command.Context | Interaction.InteractionContext, userId: string): null | Structures.Member {
  const guild = context.guild;
  return (guild && guild.members.get(userId)) || null;
}


// their newest message in the channel (before the command's), from the last `RECENT_MESSAGES_LIMIT`
async function findLatestMessageFrom(
  context: Command.Context | Interaction.InteractionContext,
  userId: string,
): Promise<null | Structures.Message> {
  const before = (context instanceof Command.Context) ? context.message.id : undefined;
  try {
    const messages = await context.rest.fetchMessages(context.channelId!, {before, limit: RECENT_MESSAGES_LIMIT});
    return messages.find((message: Structures.Message) => message.author.id === userId && hasQuoteContent(message)) || null;
  } catch(error) {
    // the bot can't read the channel's history (a user install, no permissions)
    return null;
  }
}


type QuoteContext = Command.Context | Interaction.InteractionContext;
type QuoteContent = RestOptions.MediaICreateQuoteContent;
type QuoteComponent = RestOptions.MediaICreateQuoteComponent;
type QuoteMedia = RestOptions.MediaICreateQuoteMedia;

function hasQuoteContent(message: Structures.Message): boolean {
  return !!(message.content || message.attachments.length || message.embeds.length || message.components?.length ||
    message.poll || message.stickerItems?.length || message.messageSnapshots?.length);
}

function quoteEmoji(emoji?: {id?: string | null, animated?: boolean, name?: string | null}): string | null {
  if (!emoji) return null;
  return emoji.id ? `<${emoji.animated ? 'a' : ''}:${emoji.name || 'emoji'}:${emoji.id}>` : emoji.name || null;
}

function quoteReactions(message: Structures.Message): RestOptions.MediaICreateQuoteReaction[] {
  const reactions: RestOptions.MediaICreateQuoteReaction[] = [];
  for (const reaction of message.reactions?.values() || []) {
    const emoji = quoteEmoji(reaction.emoji);
    if (emoji && reaction.count > 0) {
      reactions.push({
        emoji, count: Math.min(reaction.count, 999_999_999), me: reaction.me || reaction.meBurst,
        burst: !!(reaction.burstCount || reaction.countDetails?.burst),
      });
      if (reactions.length === 20) break;
    }
  }
  return reactions;
}

function quoteInvocation(context: QuoteContext, message: Structures.Message): RestOptions.MediaICreateQuote['invocation'] {
  const meta = message.interactionMetadata;
  const origin = meta?.triggeringInteractionMetadata || meta;
  const interaction = origin?.type === InteractionTypes.APPLICATION_COMMAND ? origin : message.interaction;
  if (!interaction?.user || interaction.type !== InteractionTypes.APPLICATION_COMMAND) return;
  const author = findMember(context, interaction.user.id) || interaction.user;
  // Earlier Detritus versions only expose a command name on the legacy interaction.
  const command = ('name' in interaction && typeof interaction.name === 'string' && interaction.name) || message.interaction?.name;
  return {
    name: author.name.slice(0, 100),
    avatarUrl: author.avatarUrlFormat('png', {size: 32}),
    command: command?.replace(/^\//, '').slice(0, 128),
  };
}

function quotePoll(context: QuoteContext, poll: Structures.MessagePoll): QuoteContent['poll'] {
  const results = poll.results;
  const answers = Array.from(poll.answers.values()).slice(0, 10).map(answer => {
    const votes = results?.answerCounts.get(Number(answer.answerId));
    return {
      emoji: quoteEmoji(answer.pollMedia.emoji),
      text: (answer.pollMedia.text || '').slice(0, 300),
      count: results ? Math.min(votes?.count || 0, 999_999_999) : undefined,
      me: votes?.meVoted,
    };
  });
  if (!answers.length) return;
  return {
    answers,
    question: (poll.question.text || '').slice(0, 512),
    multiple: poll.allowMultiselect,
    finalized: results?.isFinalized || poll.expired,
    total: results ? Math.min(answers.reduce((sum, answer) => sum + (answer.count || 0), 0), 999_999_999) : undefined,
    expiry: poll.expiryUnix ? createTimestampMomentFromContext(poll.expiryUnix, context).format(ABSOLUTE_TIME_FORMAT) : undefined,
  };
}

function quoteEmbed(context: QuoteContext, embed: Structures.MessageEmbed): RestOptions.MediaICreateQuoteEmbed {
  return {
    author: embed.author?.name,
    authorIconUrl: embed.author?.proxyIconUrl || embed.author?.iconUrl,
    color: embed.color,
    description: embed.description,
    fields: embed.fields?.map(field => ({inline: !!field.inline, name: field.name, value: field.value})).slice(0, 25),
    footer: embed.footer?.text,
    footerIconUrl: embed.footer?.proxyIconUrl || embed.footer?.iconUrl,
    imageUrl: embed.image && resizedProxyUrl(embed.image.proxyUrl || embed.image.url, embed.image.width, embed.image.height),
    thumbnailUrl: embed.thumbnail && resizedProxyUrl(embed.thumbnail.proxyUrl || embed.thumbnail.url, embed.thumbnail.width, embed.thumbnail.height),
    timestamp: embed.timestamp && createTimestampMomentFromContext(embed.timestamp.getTime(), context).format(ABSOLUTE_TIME_FORMAT),
    title: embed.title,
    url: embed.url,
  };
}

// A posted image or gif link is displayed like an image attachment.
function isMediaEmbed(embed: Structures.MessageEmbed): boolean {
  return (embed.type === MessageEmbedTypes.IMAGE || embed.type === MessageEmbedTypes.GIFV) && !!embed.thumbnail?.proxyUrl;
}

// Strip signatures and resizing options. Discord may return the same upload on its CDN and media proxy.
function mediaKey(url?: string): string | undefined {
  return url?.split(/[?#]/)[0].replace(/^https:\/\/(?:cdn\.discordapp\.com|media\.discordapp\.net)\//, '/');
}

function spoilerUrl(url?: string): boolean {
  return !!url && /\/SPOILER_/i.test(mediaKey(url) || '');
}

function quoteAttachment(attachment: Structures.Attachment, voice: boolean): QuoteMedia {
  const kind = voice ? 'voice' : attachment.isAudio || attachment.contentType?.startsWith('audio/') ? 'audio' :
    attachment.isImage ? 'image' : attachment.isVideo ? 'video' : 'file';
  const visual = kind === 'image' || kind === 'video';
  return {
    kind,
    filename: attachment.filename?.slice(0, 256),
    size: attachment.size,
    spoiler: !!attachment.hasSpoiler || spoilerUrl(attachment.url) || spoilerUrl(attachment.proxyUrl),
    duration: attachment.durationSecs,
    waveform: attachment.waveform?.slice(0, 4096),
    url: visual ? resizedProxyUrl(attachment.proxyUrl || attachment.url, attachment.width, attachment.height, kind === 'video') : undefined,
  };
}

async function quoteContent(context: QuoteContext, translator: Translator, message: Structures.Message): Promise<QuoteContent> {
  const attachments = Array.from(message.attachments.values()).slice(0, MAX_ATTACHMENTS);
  const claimed = new Set<Structures.Attachment>();
  const resolve = (item: {url?: string, proxy_url?: string, attachment_id?: string}) => {
    const url = mediaKey(item.url);
    const proxy = mediaKey(item.proxy_url);
    const match = attachments.find(attachment =>
      (item.attachment_id && attachment.id === item.attachment_id) ||
      (item.url && item.url === 'attachment://' + attachment.filename) ||
      [mediaKey(attachment.url), mediaKey(attachment.proxyUrl)].some(key => key && (key === url || key === proxy))
    );
    if (match) claimed.add(match);
    return match;
  };
  const components = await quoteComponents(context, translator, message, resolve);
  const media: QuoteMedia[] = [];
  const embeds: RestOptions.MediaICreateQuoteEmbed[] = [];
  let content = (message.content || '').slice(0, MAX_CONTENT_LENGTH);
  for (const embed of message.embeds.values()) {
    if (isMediaEmbed(embed)) {
      const thumb = embed.thumbnail!;
      const attachment = resolve({url: thumb.url, proxy_url: thumb.proxyUrl});
      const url = resizedProxyUrl(thumb.proxyUrl, thumb.width, thumb.height);
      media.push({kind: 'image', url, spoiler: !!attachment?.hasSpoiler || spoilerUrl(thumb.proxyUrl)});
      if (embed.url === content.trim()) content = '';
    } else {
      const rendered = quoteEmbed(context, embed);
      for (const field of ['imageUrl', 'thumbnailUrl', 'authorIconUrl', 'footerIconUrl'] as const) {
        const url = rendered[field];
        if (url && (resolve({url})?.hasSpoiler || spoilerUrl(url))) rendered[field] = null;
      }
      embeds.push(rendered);
    }
  }
  // V2 attachments only appear where the layout places them. Never promote hidden media
  // (including collapsed items, thumbnail accessories or spoiler containers) to a second gallery.
  const ordinary = message.hasFlagComponentsV2 ? [] : attachments.filter(item => !claimed.has(item))
    .map(item => quoteAttachment(item, !!message.hasFlagIsVoiceMessage));
  for (const sticker of message.stickerItems?.values() || []) {
    const url = sticker.formatType === StickerFormats.LOTTIE ? sticker.assetUrlFormat('png') : sticker.assetUrl;
    media.push({kind: 'sticker', url, filename: sticker.name});
  }
  return {
    content,
    components,
    media: [...ordinary, ...media].slice(0, MAX_ATTACHMENTS),
    embeds: embeds.slice(0, 10),
    poll: message.poll && quotePoll(context, message.poll),
  };
}

// rc.1 only retains type/id for unknown components and drops thumbnail sizes.
// Recover a missing layout only from the same version of the same message.
// Never look up a forward's source or refresh a stored selection.
async function componentData(context: QuoteContext, message: Structures.Message): Promise<Array<Record<string, any>>> {
  const raw = JSON.parse(JSON.stringify(message.components || []));
  if (!Array.isArray(raw)) return [];
  const needsLayout = (value: any): boolean => !!value && (
    (value.type === 24 && !value.items) || (value.type === 29 && !value.components) ||
    (value.type === 11 && !('ComponentCollapsible' in Structures)) ||
    value.components?.some(needsLayout) || needsLayout(value.accessory)
  );
  if (!message.isClone && message.author?.id && message.id && message.channelId && raw.some(needsLayout) && context.rest?.raw) {
    try {
      const fresh = await context.rest.raw.fetchMessage(message.channelId, message.id);
      const edited = fresh.edited_timestamp ? Date.parse(fresh.edited_timestamp) : 0;
      if (fresh.id === message.id && fresh.author?.id === message.author?.id &&
          edited === (message.editedTimestampUnix || 0) && Array.isArray(fresh.components)) return fresh.components;
    } catch {
      // User-installed commands may be able to see just the supplied message.
    }
  }
  return raw;
}

function selectLabels(context: QuoteContext, value: Record<string, any>): string[] {
  const labels: string[] = [];
  for (const option of value.options || []) {
    if (option.default || value.values?.includes(option.value)) labels.push(option.label);
  }
  for (const {type, id} of value.default_values || []) {
    if (type === 'channel') labels.push('#' + (context.channels.get(id)?.name || id));
    if (type === 'role') labels.push('@' + (context.guild?.roles.get(id)?.name || id));
    if (type === 'user') labels.push('@' + (findMember(context, id)?.name || context.users.get(id)?.name || id));
  }
  return labels;
}

function componentFilename(url?: string): string {
  const tail = mediaKey(url)?.split('/').pop() || 'file';
  try {
    return decodeURIComponent(tail);
  } catch {
    return tail;
  }
}

// Only the visible data crosses the API boundary. Button ids, menu actions and their URLs stay out.
async function quoteComponents(
  context: QuoteContext, translator: Translator, message: Structures.Message,
  resolve: (item: Record<string, any>) => Structures.Attachment | undefined,
): Promise<QuoteComponent[]> {
  const raw = await componentData(context, message);
  let count = 0;
  let text = MAX_COMPONENT_TEXT;
  const take = (value: unknown, limit: number): string | undefined => {
    if (typeof value !== 'string' || text <= 0) return undefined;
    const taken = value.slice(0, Math.min(limit, text));
    text -= taken.length;
    return taken;
  };
  const media = (value: any, spoiler: boolean) => {
    const attachment = resolve(value || {});
    const video = value?.content_type?.startsWith('video/') || attachment?.isVideo;
    const proxy = value?.proxy_url || attachment?.proxyUrl || value?.url;
    const url = resizedProxyUrl(proxy, value?.width, value?.height, video);
    return {spoiler: spoiler || !!attachment?.hasSpoiler || spoilerUrl(proxy) || spoilerUrl(value?.url), url};
  };
  const convert = (value: any, depth: number): null | QuoteComponent => {
    if (!value || typeof value !== 'object' || MAX_COMPONENTS <= count || MAX_COMPONENT_DEPTH < depth) return null;
    count++;
    const children = (list: unknown) => Array.isArray(list) ? list.slice(0, 40)
      .map(child => convert(child, depth + 1)).filter((child): child is QuoteComponent => !!child) : [];
    const spoiler = !!value.spoiler;
    const {type} = value;
    switch (type) {
      case 1: return {type, components: children(value.components)};
      case 2: return {
        type, disabled: !!value.disabled, emoji: quoteEmoji(value.emoji), label: take(value.label, 80), style: value.style,
      };
      case 3: case 5: case 6: case 7: case 8: return {
        type, disabled: !!value.disabled, placeholder: take(value.placeholder, 150),
        selected: selectLabels(context, value).slice(0, 25).map(label => take(label, 150) || '').filter(Boolean),
      };
      case 9: return {type, accessory: convert(value.accessory, depth + 1), components: children(value.components)};
      case 10: return {type, content: take(value.content, 4000) || ''};
      case 11: return {type, ...media(value.media, spoiler), size: value.size};
      case 12: {
        const items = (Array.isArray(value.items) ? value.items.slice(0, 10) : [])
          .map((item: any) => media(item.media, !!item.spoiler))
          .filter((item: {spoiler: boolean, url: null | string}): item is {spoiler: boolean, url: string} => !!item.url);
        return {type, items};
      }
      case 13: {
        const attachment = resolve(value.file || {});
        const filename = value.name || attachment?.filename || componentFilename(value.file?.url);
        return {
          type, filename: take(filename, 256), size: value.size ?? attachment?.size,
          spoiler: spoiler || !!attachment?.hasSpoiler || spoilerUrl(value.file?.url), duration: attachment?.durationSecs,
        };
      }
      case 14: return {type, divider: value.divider !== false, spacing: value.spacing === 2 ? 2 : 1};
      case 17: return {type, accent_color: value.accent_color, components: children(value.components), spoiler};
      case 24: {
        if (!Array.isArray(value.items)) break;
        const items: NonNullable<QuoteComponent['items']> = [];
        for (const item of value.items.slice(0, 10)) {
          const label = take(item.label, 100);
          if (!label) break;
          items.push({label, description: take(item.description, 100), expanded: !!item.expanded, components: children(item.components)});
        }
        return {type, items};
      }
      case 25: return {type};
      case 29: {
        if (!Array.isArray(value.components)) break;
        return {
          type, components: children(value.components),
          leading_accessory: convert(value.leading_accessory, depth + 1),
          trailing_accessory: convert(value.trailing_accessory, depth + 1),
        };
      }
    }
    return {type: 10, content: take(translator.translate('common.unknown_value', {value: String(type)}), 100)};
  };
  return raw.slice(0, 40).map(component => convert(component, 1)).filter((component): component is QuoteComponent => !!component);
}

// Only visible text needs mention resolution. A reply preview must never reveal a closed or spoilered item.
function componentTexts(components: QuoteComponent[]): string[] {
  const texts: string[] = [];
  for (const component of components) {
    if (component.spoiler) continue;
    if (component.content || component.label) texts.push(component.content || component.label!);
    if (component.type === 24) {
      for (const item of component.items || []) {
        if (!('components' in item)) continue;
        texts.push(item.label);
        if (item.expanded) texts.push(...componentTexts(item.components));
      }
    }
    texts.push(...componentTexts(component.components || []));
    for (const child of [component.accessory, component.leading_accessory, component.trailing_accessory]) {
      if (child) texts.push(...componentTexts([child]));
    }
  }
  return texts;
}

function quoteTexts(parts: QuoteContent): string[] {
  return [
    parts.content || '',
    ...(parts.embeds || []).flatMap(embed => [
      embed.description || '', embed.title || '', ...(embed.fields || []).map(field => `${field.name} ${field.value}`),
    ]),
    ...componentTexts(parts.components || []),
  ];
}


// discord's media proxy url for an image, resized to fit `MAX_IMAGE_SIDE` (its original size when it doesn't say). a
// video's is its thumbnail (`format=png` makes the proxy give its first frame), drawn like discord shows the player
export function resizedProxyUrl(proxyUrl?: null | string, width?: number, height?: number, video: boolean = false): null | string {
  if (!proxyUrl) {
    return null;
  }
  const params: Array<string> = [];
  if (video) {
    params.push('format=png');
  }
  if (width && height) {
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(width, height));
    params.push(`width=${Math.max(1, Math.round(width * scale))}`, `height=${Math.max(1, Math.round(height * scale))}`);
  }
  if (!params.length) {
    return proxyUrl;
  }
  const separator = (proxyUrl.includes('?')) ? '&' : '?';
  return `${proxyUrl}${separator}${params.join('&')}`;
}


// the first image (or a video's first frame) attached to a message, as discord's media proxy gives it resized
export function firstAttachmentImageUrl(message: Structures.Message): null | string {
  for (let attachment of message.attachments.values()) {
    if (attachment.isImage || attachment.isVideo) {
      const url = resizedProxyUrl(attachment.proxyUrl || attachment.url, attachment.width, attachment.height, attachment.isVideo);
      if (url) {
        return url;
      }
    }
  }
  return null;
}


// the image sent along with a prefixed command, there's none on a slash command (its options carry it)
export function firstImageUrl(context: Command.Context | Interaction.InteractionContext): null | string {
  return (context instanceof Command.Context) ? firstAttachmentImageUrl(context.message) : null;
}


// what every mention and timestamp in the texts shows as: `@name`, `@Role`, `#channel`, and timestamps in their
// timezone. Users not cached are fetched (a few), the rest show as discord would without them (`@unknown-user`)
async function quoteMentions(
  context: Command.Context | Interaction.InteractionContext,
  message: null | Structures.Message,
  texts: Array<string>,
): Promise<Record<string, string>> {
  const mentions: Record<string, string> = {};
  const unknownUsers = new Map<string, string>();
  const guild = context.guild;
  for (let token of texts.join(' ').match(REGEX_TOKEN) || []) {
    if (MAX_MENTIONS <= Object.keys(mentions).length + unknownUsers.size) {
      break;
    }
    if (token in mentions) {
      continue;
    }
    if (token.startsWith('<t:')) {
      const [ , unix, style ] = token.slice(1, -1).split(':');
      const time = createTimestampMomentFromContext(parseInt(unix) * 1000, {guildId: context.guildId, userId: context.userId});
      mentions[token] = discordTimestampText(time, style);
      continue;
    }
    const id = token.replace(/\D/g, '');
    if (token.startsWith('<@&')) {
      const role = guild && guild.roles.get(id);
      if (role) {
        mentions[token] = `@${role.name}`.slice(0, 100);
      }
    } else if (token.startsWith('<#')) {
      const channel = context.channels.get(id);
      if (channel) {
        mentions[token] = `#${channel.name}`.slice(0, 100);
      }
    } else {
      const user = findMember(context, id) || (message && message.mentions.get(id)) || context.users.get(id);
      if (user) {
        mentions[token] = `@${user.name}`;
      } else if (unknownUsers.size < MAX_FETCHED_MENTIONS) {
        unknownUsers.set(token, id);
      }
    }
  }
  await Promise.all(Array.from(unknownUsers).map(async ([ token, id ]) => {
    try {
      const user = await fetchMemberOrUserById(context, id);
      if (user) {
        mentions[token] = `@${user.name}`;
      }
    } catch(error) {
      // a deleted user, `@unknown-user` like discord shows
    }
  }));
  return mentions;
}


// writes the mentions and timestamps of the texts out like that, for text that's drawn into an image (`.lucia`). what
// nothing was found for reads like discord shows it. `bare` leaves the sign off (`<@123>` is `name`, not `@name`), for
// where a name goes by itself
export async function createMentionsReplacer(
  context: Command.Context | Interaction.InteractionContext,
  texts: Array<string>,
): Promise<(text: string, bare?: boolean) => string> {
  const message = (context instanceof Command.Context) ? context.message : null;
  const mentions = await quoteMentions(context, message, texts);
  return (text: string, bare: boolean = false) => text.replace(REGEX_TOKEN, (token) => {
    if (token.startsWith('<t:')) {
      return mentions[token] || token;
    }
    let name: string;
    if (token in mentions) {
      name = mentions[token];
    } else if (token.startsWith('<@&')) {
      name = '@deleted-role';
    } else {
      name = (token.startsWith('<#')) ? '#unknown' : '@unknown-user';
    }
    return (bare) ? name.slice(1) : name;
  });
}


// like discord shows them: `Today at 3:41 PM`, `Yesterday at 11:02 PM`, `10/24/2026 3:41 PM`, compact only the time
function messageTimeText(translator: Translator, time: moment.Moment, compact: boolean): string {
  const clock = time.format('h:mm A');
  if (compact) {
    return clock;
  }
  const now = moment.tz(time.tz() || 'UTC');
  if (time.isSame(now, 'day')) {
    return translator.translate('fun.quote.today_at', {time: clock});
  }
  if (time.isSame(now.clone().subtract(1, 'day'), 'day')) {
    return translator.translate('fun.quote.yesterday_at', {time: clock});
  }
  return time.format(ABSOLUTE_TIME_FORMAT);
}


// `<t:123:R>` and friends, how discord shows each style
function discordTimestampText(time: moment.Moment, style?: string): string {
  switch (style) {
    case 't': return time.format('h:mm A');
    case 'T': return time.format('h:mm:ss A');
    case 'd': return time.format('MM/DD/YYYY');
    case 'D': return time.format('MMMM D, YYYY');
    case 'F': return time.format('dddd, MMMM D, YYYY h:mm A');
    case 'R': return time.fromNow();
  }
  return time.format('MMMM D, YYYY h:mm A');
}
