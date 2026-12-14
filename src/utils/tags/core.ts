// Platform-neutral TagScript. No bot imports or platform clients in this module.
export const TAGSCRIPT_VERSION = 1;

export const TagSymbols = Object.freeze({
  BRACKET_LEFT: '{',
  BRACKET_RIGHT: '}',
  IGNORE: '\\',
  SPLITTER_ARGUMENT: '|',
  SPLITTER_FUNCTION: ':',
});

export const PRIVATE_VARIABLE_PREFIX = '__';

export const REGEX_ARGUMENT_SPLITTER = new RegExp(`(?<!\\\\)[${TagSymbols.SPLITTER_ARGUMENT}]`, 'g');
export const REGEX_ARGUMENT_SPLITTER_ESCAPE_REPLACEMENT = new RegExp(`\\\\\\${TagSymbols.SPLITTER_ARGUMENT}`, 'g');
export const REGEX_BRACKET_OR_SPLITTER_ESCAPE_REPLACEMENT = /\\([{}|])/g;
// the characters the parse loop acts on inside a function, used with `lastIndex` (one shared instance, `exec` is sync)
const REGEX_SCRIPT_SYMBOL = /[{}\\]/g;

// {newline} inserts this (a unicode noncharacter, reserved for internal use) and it gets replaced with `\n` at the end
// so trimming in between does not eat the newlines
export const NEWLINE_SENTINEL = '\uFDD0';
export const REGEX_NEWLINE_SENTINEL = /\uFDD0/g;

export const PrivateVariables = Object.freeze({
  AI_EXECUTIONS: '__aiExecutions',
  AI_MUSIC_PLAYED: '__aiMusicPlayed',
  AI_PROMPT_UNTRUSTED: '__aiPromptUntrusted',
  AI_CONFIRMATIONS: '__aiConfirmations',
  AI_WRITES_BLOCKED: '__aiWritesBlocked',
  AI_WRITES_DECLINED: '__aiWritesDeclined',
  API_MANIPULATIONS: '__apiManipulations',
  ARGS: '__args',
  ARGS_STRING: '__argsString',
  COMPONENT_EXECUTIONS: '__componentExecutions',
  DEADLINE: '__deadline',
  FILE_SIZE: '__fileSize',
  FILES: '__files',
  FUNCTION_CALLS: '__functionCalls',
  IS_FROM_AI: '__isFromAI',
  IS_FROM_CHILD_PARSING: '__isFromChildParsing',
  ITERATIONS_REMAINING: '__iterationsRemaining',
  NETWORK_REQUESTS: '__networkRequests',
  NETWORK_REQUESTS_ML: '__networkRequestsML',
  NETWORK_REQUESTS_SAFETY: '__networkRequestsSafety',
  PARENT_TAG_ID: '__parentTagId',
  RESULTS: '__results',
  SETTINGS: '__settings',
  SYNC_TIME: '__syncTime',
  TAG_EXECUTIONS: '__tagExecutions',
  VALUES: '__values',
  ERROR: 'error',
  ID_X: 'idx',
  VALUE_X: 'valuex',
} as const);
export type PrivateVariables = typeof PrivateVariables[keyof typeof PrivateVariables];


export const TagIfComparisons = Object.freeze({
  EQUAL: '=',
  EQUAL_NOT: "!=",
  GREATER_THAN: '>',
  GREATER_THAN_OR_EQUAL: '>=',
  LESS_THAN: '<',
  LESS_THAN_OR_EQUAL: '<=',
  REGEX: '?',
  TILDE: '~',
} as const);
export type TagIfComparisons = typeof TagIfComparisons[keyof typeof TagIfComparisons];


export const TAG_IF_COMPARISONS = [
  TagIfComparisons.EQUAL,
  TagIfComparisons.EQUAL_NOT,
  TagIfComparisons.GREATER_THAN,
  TagIfComparisons.GREATER_THAN_OR_EQUAL,
  TagIfComparisons.LESS_THAN,
  TagIfComparisons.LESS_THAN_OR_EQUAL,
  TagIfComparisons.REGEX,
  TagIfComparisons.TILDE,
];


// maybe make {argattachment}
export const TagFunctions = Object.freeze({
  AI: 'AI',
  AI_KNOWLEDGE_ADD: 'AI_KNOWLEDGE_ADD',
  AI_KNOWLEDGE_DELETE: 'AI_KNOWLEDGE_DELETE',
  AI_KNOWLEDGE_EDIT: 'AI_KNOWLEDGE_EDIT',
  AI_LISTEN_STOP: 'AI_LISTEN_STOP',
  AI_MEMORY_ADD: 'AI_MEMORY_ADD',
  AI_MEMORY_CLEAR: 'AI_MEMORY_CLEAR',
  AI_MEMORY_DELETE: 'AI_MEMORY_DELETE',
  AI_MEMORY_EDIT: 'AI_MEMORY_EDIT',
  API_AUDIO_IDENTIFY: 'API_AUDIO_IDENTIFY',
  API_CREATE_REMINDER: 'API_CREATE_REMINDER',
  API_CREATE_REPORT: 'API_CREATE_REPORT',
  API_DELETE_REMINDER: 'API_DELETE_REMINDER',
  API_EDIT_REMINDER: 'API_EDIT_REMINDER',
  API_FETCH_COMMANDS: 'API_FETCH_COMMANDS',
  API_FETCH_MUSIC: 'API_FETCH_MUSIC',
  API_FETCH_REMINDERS: 'API_FETCH_REMINDERS',
  API_FETCH_TAGS: 'API_FETCH_TAGS',
  API_INFO_INVITE: 'API_INFO_INVITE',
  API_SEARCH_DUCKDUCKGO_IMAGES: 'API_SEARCH_DUCKDUCKGO_IMAGES',
  API_SEARCH_IMAGES: 'API_SEARCH_IMAGES',
  API_SEARCH_IMGUR: 'API_SEARCH_IMGUR',
  API_SEARCH_REDDIT: 'API_SEARCH_REDDIT',
  API_SEARCH_STEAM: 'API_SEARCH_STEAM',
  API_SEARCH_TAGS: 'API_SEARCH_TAGS',
  API_SEARCH_URBAN: 'API_SEARCH_URBAN',
  API_SEARCH_WEB: 'API_SEARCH_WEB',
  API_SEARCH_WIKIHOW: 'API_SEARCH_WIKIHOW',
  API_SEARCH_WOLFRAM_ALPHA: 'API_SEARCH_WOLFRAM_ALPHA',
  API_UTILITIES_EXIF: 'API_UTILITIES_EXIF',
  API_UTILITIES_LOCATIONS: 'API_UTILITIES_LOCATIONS',
  API_UTILITIES_QR_CREATE: 'API_UTILITIES_QR_CREATE',
  API_UTILITIES_QR_SCAN: 'API_UTILITIES_QR_SCAN',
  API_UTILITIES_SCREENSHOT: 'API_UTILITIES_SCREENSHOT',
  API_UTILITIES_WEATHER: 'API_UTILITIES_WEATHER',
  ARG: 'ARG',
  ARG_SAFE: 'ARG_SAFE',
  ARGS: 'ARGS',
  ARGS_LEN: 'ARGS_LEN',
  ARGS_SAFE: 'ARGS_SAFE',
  ATTACHMENT: 'ATTACHMENT',
  ATTACHMENT_LAST: 'ATTACHMENT_LAST',
  ATTACHMENT_SPOILER: 'ATTACHMENT_SPOILER',
  ATTACHMENT_TEXT: 'ATTACHMENT_TEXT',
  ATTACHMENT_VOICE: 'ATTACHMENT_VOICE',
  AVATAR: 'AVATAR',
  CHANNEL: 'CHANNEL',
  CHANNEL_ID: 'CHANNEL_ID',
  CHANNEL_MENTION: 'CHANNEL_MENTION',
  CHANNEL_RANDOM: 'CHANNEL_RANDOM',
  CHANNEL_RANDOM_ID: 'CHANNEL_RANDOM_ID',
  CHANNEL_RANDOM_MENTION: 'CHANNEL_RANDOM_MENTION',
  COMPONENT_JSON: 'COMPONENT_JSON',
  COMPONENTS_ON_TIMEOUT: 'COMPONENTS_ON_TIMEOUT',
  EMBED_JSON: 'EMBED_JSON',
  ERROR: 'ERROR',
  EVAL: 'EVAL',
  EVAL_SILENT: 'EVAL_SILENT',
  EXIT: 'EXIT',
  EXIT_SILENT: 'EXIT_SILENT',
  GUILD: 'GUILD',
  GUILD_COUNT: 'GUILD_COUNT',
  GUILD_ID: 'GUILD_ID',
  IMAGE_INTERROGATE: 'IMAGE_INTERROGATE',
  IMAGE_OCR: 'IMAGE_OCR',
  INSERT_BRACKET_LEFT: 'INSERT_BRACKET_LEFT',
  INSERT_BRACKET_RIGHT: 'INSERT_BRACKET_RIGHT',
  INSERT_NEWLINE: 'INSERT_NEWLINE',
  INSERT_SPLITTER_ARGUMENT: 'INSERT_SPLITTER_ARGUMENT',
  INSERT_SPLITTER_FUNCTION: 'INSERT_SPLITTER_FUNCTION',
  IS_DM: 'IS_DM',
  JSON_CHANNEL: 'JSON_CHANNEL',
  JSON_GUILD: 'JSON_GUILD',
  JSON_MEMBER: 'JSON_MEMBER',
  JSON_MEMBER_OR_USER: 'JSON_MEMBER_OR_USER',
  JSON_MESSAGE: 'JSON_MESSAGE',
  JSON_MESSAGE_REPLY: 'JSON_MESSAGE_REPLY',
  JSON_ROLE: 'JSON_ROLE',
  JSON_USER: 'JSON_USER',
  LIMITS: 'LIMITS',
  LOGICAL_AND: 'LOGICAL_AND',
  LOGICAL_DELETE: 'LOGICAL_DELETE',
  LOGICAL_DELETE_CHANNEL: 'LOGICAL_DELETE_CHANNEL',
  LOGICAL_DELETE_SERVER: 'LOGICAL_DELETE_SERVER',
  LOGICAL_DELETE_USER: 'LOGICAL_DELETE_USER',
  LOGICAL_FOR_EACH: 'LOGICAL_FOR_EACH',
  LOGICAL_GET: 'LOGICAL_GET',
  LOGICAL_GET_CHANNEL: 'LOGICAL_GET_CHANNEL',
  LOGICAL_GET_FILE_NAME: 'LOGICAL_GET_FILE_NAME',
  LOGICAL_GET_GLOBAL: 'LOGICAL_GET_GLOBAL',
  LOGICAL_GET_SERVER: 'LOGICAL_GET_SERVER',
  LOGICAL_GET_USER: 'LOGICAL_GET_USER',
  LOGICAL_INCLUDES: 'LOGICAL_INCLUDES',
  LOGICAL_IF: 'LOGICAL_IF',
  LOGICAL_IF_ERROR: 'LOGICAL_IF_ERROR',
  LOGICAL_IS_FROM_AI: 'LOGICAL_IS_FROM_AI',
  LOGICAL_IS_FROM_COMPONENT: 'LOGICAL_IS_FROM_COMPONENT',
  LOGICAL_IS_MAIN_TAG: 'LOGICAL_IS_MAIN_TAG',
  LOGICAL_OR: 'LOGICAL_OR',
  LOGICAL_SET: 'LOGICAL_SET',
  LOGICAL_SET_CHANNEL: 'LOGICAL_SET_CHANNEL',
  LOGICAL_SET_FILE_NAME: 'LOGICAL_SET_FILE_NAME',
  LOGICAL_SET_GLOBAL: 'LOGICAL_SET_GLOBAL',
  LOGICAL_SET_SERVER: 'LOGICAL_SET_SERVER',
  LOGICAL_SET_USER: 'LOGICAL_SET_USER',
  MATH: 'MATH',
  MATH_ABS: 'MATH_ABS',
  MATH_COS: 'MATH_COS',
  MATH_E: 'MATH_E',
  MATH_MAX: 'MATH_MAX',
  MATH_MIN: 'MATH_MIN',
  MATH_PI: 'MATH_PI',
  MATH_SIN: 'MATH_SIN',
  MATH_TAN: 'MATH_TAN',
  MEDIA: 'MEDIA',
  MEDIA_AUDIO: 'MEDIA_AUDIO',
  MEDIA_AUDIO_OR_VIDEO: 'MEDIA_AUDIO_OR_VIDEO',
  MEDIA_IMAGE: 'MEDIA_IMAGE',
  MEDIA_IMAGE_EDIT: 'MEDIA_IMAGE_EDIT',
  MEDIA_IMAGE_EDIT_URL: 'MEDIA_IMAGE_EDIT_URL',
  MEDIA_IMAGE_IMAGINE: 'MEDIA_IMAGE_IMAGINE',
  MEDIA_IMAGE_IMAGINE_URL: 'MEDIA_IMAGE_IMAGINE_URL',
  MEDIA_IMAGE_OR_VIDEO: 'MEDIA_IMAGE_OR_VIDEO',
  MEDIA_LIST: 'MEDIA_LIST',
  MEDIA_VIDEO: 'MEDIA_VIDEO',
  MEDIASCRIPT: 'MEDIASCRIPT',
  MEDIASCRIPT_MAYBE_URL: 'MEDIASCRIPT_MAYBE_URL',
  MEDIASCRIPT_URL: 'MEDIASCRIPT_URL',
  MESSAGE_CONTENT: 'MESSAGE_CONTENT',
  MESSAGE_LAST_ID: 'MESSAGE_LAST_ID',
  MESSAGE_RANDOM_ID: 'MESSAGE_RANDOM_ID',
  MESSAGE_USER_ID: 'MESSAGE_USER_ID',
  NOTSOSPACE_COMMUNITY_ID: 'NOTSOSPACE_COMMUNITY_ID',
  NOTSOSPACE_USER_ID: 'NOTSOSPACE_USER_ID',
  NOTSOSPACE_COMMUNITY_NAME: 'NOTSOSPACE_COMMUNITY_NAME',
  NOTSOSPACE_COMMUNITY_URL: 'NOTSOSPACE_COMMUNITY_URL',
  NOTSOSPACE_USER_NAME: 'NOTSOSPACE_USER_NAME',
  NOTSOSPACE_USER_HANDLE: 'NOTSOSPACE_USER_HANDLE',
  NOTSOSPACE_USER_URL: 'NOTSOSPACE_USER_URL',
  NSFW: 'NSFW',
  MUSIC_CONTROL: 'MUSIC_CONTROL',
  MUSIC_IDENTIFY: 'MUSIC_IDENTIFY',
  MUSIC_PLAY: 'MUSIC_PLAY',
  NSFW_FILTER: 'NSFW_FILTER',
  PAGE_JSON: 'PAGE_JSON',
  PLATFORM: 'PLATFORM',
  PREFIX: 'PREFIX',
  REPLY_CONTENT: 'REPLY_CONTENT',
  REPLY_USER_ID: 'REPLY_USER_ID',
  REQUEST: 'REQUEST',
  RNG_CHOOSE: 'RNG_CHOOSE',
  RNG_RANGE: 'RNG_RANGE',
  RNG_UUID: 'RNG_UUID',
  SEARCH_DUCKDUCKGO_IMAGES: 'SEARCH_DUCKDUCKGO_IMAGES',
  SEARCH_GOOGLE_IMAGES: 'SEARCH_GOOGLE_IMAGES',
  SEARCH_IMAGES: 'SEARCH_IMAGES',
  SEARCH_WEB: 'SEARCH_WEB',
  SEARCH_YOUTUBE: 'SEARCH_YOUTUBE',
  SETTINGS: 'SETTINGS',
  SETTINGS_SET_SERVER: 'SETTINGS_SET_SERVER',
  SETTINGS_SET_SERVER_AI_PERSONALITY: 'SETTINGS_SET_SERVER_AI_PERSONALITY',
  SETTINGS_SET_USER: 'SETTINGS_SET_USER',
  SETTINGS_SET_USER_AI_PERSONALITY: 'SETTINGS_SET_USER_AI_PERSONALITY',
  SETTINGS_SET_USER_LOCALE: 'SETTINGS_SET_USER_LOCALE',
  SETTINGS_SET_USER_TIMEZONE: 'SETTINGS_SET_USER_TIMEZONE',
  STRING_INDEX_OF: 'STRING_INDEX_OF',
  STRING_JSONIFY: 'STRING_JSONIFY',
  STRING_LENGTH: 'STRING_LENGTH',
  STRING_LOWER: 'STRING_LOWER',
  STRING_MARKUP_BOLD: 'STRING_MARKUP_BOLD',
  STRING_MARKUP_CODEBLOCK: 'STRING_MARKUP_CODEBLOCK',
  STRING_MARKUP_CODESTRING: 'STRING_MARKUP_CODESTRING',
  STRING_MARKUP_ESCAPE: 'STRING_MARKUP_ESCAPE',
  STRING_MARKUP_HEADER_BIG: 'STRING_MARKUP_HEADER_BIG',
  STRING_MARKUP_HEADER_MEDIUM: 'STRING_MARKUP_HEADER_MEDIUM',
  STRING_MARKUP_HEADER_SMALL: 'STRING_MARKUP_HEADER_SMALL',
  STRING_MARKUP_ITALICS: 'STRING_MARKUP_ITALICS',
  STRING_MARKUP_LIST_DOTTED: 'STRING_MARKUP_LIST_DOTTED',
  STRING_MARKUP_LIST_NUMBERED: 'STRING_MARKUP_LIST_NUMBERED',
  STRING_MARKUP_QUOTE: 'STRING_MARKUP_QUOTE',
  STRING_MARKUP_SPOILER: 'STRING_MARKUP_SPOILER',
  STRING_MARKUP_STRIKE: 'STRING_MARKUP_STRIKE',
  STRING_MARKUP_SUBTEXT: 'STRING_MARKUP_SUBTEXT',
  STRING_MARKUP_TIME: 'STRING_MARKUP_TIME',
  STRING_MARKUP_UNDERLINE: 'STRING_MARKUP_UNDERLINE',
  STRING_MARKUP_URL: 'STRING_MARKUP_URL',
  STRING_ONE_OF: 'STRING_ONE_OF',
  STRING_REPEAT: 'STRING_REPEAT',
  STRING_REPLACE: 'STRING_REPLACE',
  STRING_REVERSE: 'STRING_REVERSE',
  STRING_SUB: 'STRING_SUB',
  STRING_TRANSLATE: 'STRING_TRANSLATE',
  STRING_UPPER: 'STRING_UPPER',
  STRING_URL_ENCODE: 'STRING_URL_ENCODE',
  TAG: 'TAG',
  TAG_CONTENT: 'TAG_CONTENT',
  TAG_CREATE: 'TAG_CREATE',
  TAG_DELETE: 'TAG_DELETE',
  TAG_EDIT: 'TAG_EDIT',
  TAG_ID: 'TAG_ID',
  TAG_NAME: 'TAG_NAME',
  TAG_OWNER_ID: 'TAG_OWNER_ID',
  TEXT: 'TEXT',
  TEXT_FROM_HTML: 'TEXT_FROM_HTML',
  TIME_UNIX: 'TIME_UNIX',
  TIME_UNIX_FROM_SNOWFLAKE: 'TIME_UNIX_FROM_SNOWFLAKE',
  TIME_UNIX_SECONDS: 'TIME_UNIX_SECONDS',
  TRANSCRIBE: 'TRANSCRIBE',
  TRAVERSE_JSON: 'TRAVERSE_JSON',
  TYPE: 'TYPE',
  USER_AVATAR: 'USER_AVATAR',
  USER_DISCRIMINATOR: 'USER_DISCRIMINATOR',
  USER_ID: 'USER_ID',
  USER_MENTION: 'USER_MENTION',
  USER_NAME: 'USER_NAME',
  USER_NICK: 'USER_NICK',
  USER_RANDOM: 'USER_RANDOM',
  USER_RANDOM_ID: 'USER_RANDOM_ID',
  USER_RANDOM_ONLINE: 'USER_RANDOM_ONLINE',
  USER_RANDOM_ONLINE_ID: 'USER_RANDOM_ONLINE_ID',
  USER_RANDOM_ONLINE_TAG: 'USER_RANDOM_ONLINE_TAG',
  USER_RANDOM_TAG: 'USER_RANDOM_TAG',
  USER_STATUS: 'USER_STATUS',
  USER_TAG: 'USER_TAG',
  VARIABLES: 'VARIABLES',
  VARIABLES_CHANNEL: 'VARIABLES_CHANNEL',
  VARIABLES_GLOBAL: 'VARIABLES_GLOBAL',
  VARIABLES_SERVER: 'VARIABLES_SERVER',
  VARIABLES_USER: 'VARIABLES_USER',
} as const);
export type TagFunctions = typeof TagFunctions[keyof typeof TagFunctions];


export const TagFunctionsToString = Object.freeze({
  IGNORE: ['ignore'],
  NOTE: ['note'],

  [TagFunctions.AI]: ['ai'],
  [TagFunctions.AI_KNOWLEDGE_ADD]: ['ai.knowledge.add'],
  [TagFunctions.AI_KNOWLEDGE_DELETE]: ['ai.knowledge.delete'],
  [TagFunctions.AI_KNOWLEDGE_EDIT]: ['ai.knowledge.edit'],
  [TagFunctions.AI_LISTEN_STOP]: ['ai.listen.stop'],
  [TagFunctions.AI_MEMORY_ADD]: ['ai.memory.add'],
  [TagFunctions.AI_MEMORY_CLEAR]: ['ai.memory.clear'],
  [TagFunctions.AI_MEMORY_DELETE]: ['ai.memory.delete'],
  [TagFunctions.AI_MEMORY_EDIT]: ['ai.memory.edit'],
  [TagFunctions.API_AUDIO_IDENTIFY]: ['api.audio.identify'],
  [TagFunctions.API_CREATE_REMINDER]: ['api.create.reminder'],
  [TagFunctions.API_CREATE_REPORT]: ['api.create.report'],
  [TagFunctions.API_DELETE_REMINDER]: ['api.delete.reminder'],
  [TagFunctions.API_EDIT_REMINDER]: ['api.edit.reminder'],
  [TagFunctions.API_FETCH_COMMANDS]: ['api.fetch.commands'],
  [TagFunctions.API_FETCH_MUSIC]: ['api.fetch.music'],
  [TagFunctions.API_FETCH_REMINDERS]: ['api.fetch.reminders'],
  [TagFunctions.API_FETCH_TAGS]: ['api.fetch.tags'],
  [TagFunctions.API_INFO_INVITE]: ['api.info.invite'],
  [TagFunctions.API_SEARCH_DUCKDUCKGO_IMAGES]: ['api.search.duckduckgo.images'],
  [TagFunctions.API_SEARCH_IMAGES]: ['api.search.images'],
  [TagFunctions.API_SEARCH_IMGUR]: ['api.search.imgur'],
  [TagFunctions.API_SEARCH_REDDIT]: ['api.search.reddit'],
  [TagFunctions.API_SEARCH_STEAM]: ['api.search.steam'],
  [TagFunctions.API_SEARCH_TAGS]: ['api.search.tags'],
  [TagFunctions.API_SEARCH_URBAN]: ['api.search.urban'],
  [TagFunctions.API_SEARCH_WEB]: ['api.search.web'],
  [TagFunctions.API_SEARCH_WIKIHOW]: ['api.search.wikihow'],
  [TagFunctions.API_SEARCH_WOLFRAM_ALPHA]: ['api.search.wolframalpha'],
  [TagFunctions.API_UTILITIES_EXIF]: ['api.utilities.exif'],
  [TagFunctions.API_UTILITIES_LOCATIONS]: ['api.utilities.locations'],
  [TagFunctions.API_UTILITIES_QR_CREATE]: ['api.utilities.qr.create'],
  [TagFunctions.API_UTILITIES_QR_SCAN]: ['api.utilities.qr.scan'],
  [TagFunctions.API_UTILITIES_SCREENSHOT]: ['api.utilities.screenshot'],
  [TagFunctions.API_UTILITIES_WEATHER]: ['api.utilities.weather'],
  [TagFunctions.ARG]: ['arg'],
  [TagFunctions.ARG_SAFE]: ['argsafe'],
  [TagFunctions.ARGS]: ['args'],
  [TagFunctions.ARGS_LEN]: ['argslen'],
  [TagFunctions.ARGS_SAFE]: ['argssafe'],
  [TagFunctions.ATTACHMENT]: ['attachment', 'attach', 'file'],
  [TagFunctions.ATTACHMENT_LAST]: ['last_attachment', 'lastattachment', 'lattachment', 'lattach'],
  [TagFunctions.ATTACHMENT_SPOILER]: ['attachmentspoiler', 'attachspoiler', 'filespoiler'],
  [TagFunctions.ATTACHMENT_TEXT]: ['attachmenttext', 'attachtext', 'filetext'],
  [TagFunctions.ATTACHMENT_VOICE]: ['attachmentvoice', 'attachvoice', 'filevoice'],
  [TagFunctions.AVATAR]: ['avatar'],
  [TagFunctions.CHANNEL]: ['channel'],
  [TagFunctions.CHANNEL_ID]: ['channelid'],
  [TagFunctions.CHANNEL_MENTION]: ['channelmention'],
  [TagFunctions.CHANNEL_RANDOM]: ['randchannel'],
  [TagFunctions.CHANNEL_RANDOM_ID]: ['randchannelid'],
  [TagFunctions.CHANNEL_RANDOM_MENTION]: ['randchannelmention'],
  [TagFunctions.COMPONENT_JSON]: ['componentjson'],
  [TagFunctions.COMPONENTS_ON_TIMEOUT]: ['componentsontimeout'],
  [TagFunctions.EMBED_JSON]: ['embedjson'],
  [TagFunctions.ERROR]: ['error'],
  [TagFunctions.EVAL]: ['eval'],
  [TagFunctions.EVAL_SILENT]: ['evalsilent'],
  [TagFunctions.EXIT]: ['exit'],
  [TagFunctions.EXIT_SILENT]: ['exitsilent'],
  [TagFunctions.GUILD]: ['guild', 'server'],
  [TagFunctions.GUILD_COUNT]: ['guildcount', 'membercount', 'servercount'],
  [TagFunctions.GUILD_ID]: ['guildid', 'serverid', 'sid', 'gid'],
  [TagFunctions.IMAGE_INTERROGATE]: ['identify', 'interrogate'],
  [TagFunctions.IMAGE_OCR]: ['ocr'],
  [TagFunctions.INSERT_BRACKET_LEFT]: ['bracketleft'],
  [TagFunctions.INSERT_BRACKET_RIGHT]: ['bracketright'],
  [TagFunctions.INSERT_NEWLINE]: ['newline'],
  [TagFunctions.INSERT_SPLITTER_ARGUMENT]: ['splitterargument'],
  [TagFunctions.INSERT_SPLITTER_FUNCTION]: ['splitterfunction'],
  [TagFunctions.IS_DM]: ['isdm'],
  [TagFunctions.JSON_CHANNEL]: ['json.channel', 'channeljson'],
  [TagFunctions.JSON_GUILD]: ['json.guild'],
  [TagFunctions.JSON_MEMBER]: ['json.member'],
  [TagFunctions.JSON_MEMBER_OR_USER]: ['json.memberoruser'],
  [TagFunctions.JSON_MESSAGE]: ['json.message'],
  [TagFunctions.JSON_MESSAGE_REPLY]: ['json.messagereply'],
  [TagFunctions.JSON_ROLE]: ['json.role'],
  [TagFunctions.JSON_USER]: ['json.user', 'userjson'],
  [TagFunctions.LIMITS]: ['limits'],
  [TagFunctions.LOGICAL_AND]: ['and'],
  [TagFunctions.LOGICAL_DELETE]: ['delete'],
  [TagFunctions.LOGICAL_DELETE_CHANNEL]: ['deletechannel'],
  [TagFunctions.LOGICAL_DELETE_SERVER]: ['deleteserver'],
  [TagFunctions.LOGICAL_DELETE_USER]: ['deleteuser'],
  [TagFunctions.LOGICAL_FOR_EACH]: ['foreach'],
  [TagFunctions.LOGICAL_GET]: ['get'],
  [TagFunctions.LOGICAL_GET_CHANNEL]: ['getchannel'],
  [TagFunctions.LOGICAL_GET_FILE_NAME]: ['getfilename'],
  [TagFunctions.LOGICAL_GET_GLOBAL]: ['getglobal'],
  [TagFunctions.LOGICAL_GET_SERVER]: ['getserver'],
  [TagFunctions.LOGICAL_GET_USER]: ['getuser'],
  [TagFunctions.LOGICAL_INCLUDES]: ['includes'],
  [TagFunctions.LOGICAL_IF]: ['if'],
  [TagFunctions.LOGICAL_IF_ERROR]: ['iferror'],
  [TagFunctions.LOGICAL_IS_FROM_AI]: ['isfromai'],
  [TagFunctions.LOGICAL_IS_FROM_COMPONENT]: ['isfromcomponent'],
  [TagFunctions.LOGICAL_IS_MAIN_TAG]: ['ismaintag'],
  [TagFunctions.LOGICAL_OR]: ['or'],
  [TagFunctions.LOGICAL_SET]: ['set'],
  [TagFunctions.LOGICAL_SET_CHANNEL]: ['setchannel'],
  [TagFunctions.LOGICAL_SET_FILE_NAME]: ['setfilename'],
  [TagFunctions.LOGICAL_SET_GLOBAL]: ['setglobal'],
  [TagFunctions.LOGICAL_SET_SERVER]: ['setserver'],
  [TagFunctions.LOGICAL_SET_USER]: ['setuser'],
  [TagFunctions.MATH]: ['math'],
  [TagFunctions.MATH_ABS]: ['abs'],
  [TagFunctions.MATH_COS]: ['cos'],
  [TagFunctions.MATH_E]: ['e'],
  [TagFunctions.MATH_MAX]: ['max'],
  [TagFunctions.MATH_MIN]: ['min'],
  [TagFunctions.MATH_PI]: ['pi'],
  [TagFunctions.MATH_SIN]: ['sin'],
  [TagFunctions.MATH_TAN]: ['tan'],
  [TagFunctions.MEDIA]: ['media'],
  [TagFunctions.MEDIA_AUDIO]: ['audio'],
  [TagFunctions.MEDIA_AUDIO_OR_VIDEO]: ['av'],
  [TagFunctions.MEDIA_IMAGE]: ['image'],
  [TagFunctions.MEDIA_IMAGE_EDIT]: ['edit'],
  [TagFunctions.MEDIA_IMAGE_EDIT_URL]: ['editurl'],
  [TagFunctions.MEDIA_IMAGE_IMAGINE]: ['imagine'],
  [TagFunctions.MEDIA_IMAGE_IMAGINE_URL]: ['imagineurl'],
  [TagFunctions.MEDIA_IMAGE_OR_VIDEO]: ['iv'],
  [TagFunctions.MEDIA_LIST]: ['medialist', 'media.list'],
  [TagFunctions.MEDIASCRIPT]: ['mediascript', 'mscript', 'imagescript', 'iscript'],
  [TagFunctions.MEDIASCRIPT_MAYBE_URL]: ['mediascriptmaybeurl', 'mscriptmaybeurl', 'imagescriptmaybeurl', 'iscriptmaybeurl'],
  [TagFunctions.MEDIASCRIPT_URL]: ['mediascripturl', 'mscripturl', 'imagescripturl', 'iscripturl'],
  [TagFunctions.MEDIA_VIDEO]: ['video'],
  [TagFunctions.MESSAGE_CONTENT]: ['messagecontent'],
  [TagFunctions.MESSAGE_LAST_ID]: ['messagelastid'],
  [TagFunctions.MESSAGE_RANDOM_ID]: ['randmessageid'],
  [TagFunctions.MESSAGE_USER_ID]: ['messageuserid'],
  [TagFunctions.NOTSOSPACE_COMMUNITY_ID]: ['notsospace.community.id'],
  [TagFunctions.NOTSOSPACE_USER_ID]: ['notsospace.user.id'],
  [TagFunctions.NOTSOSPACE_COMMUNITY_NAME]: ['notsospace.community.name'],
  [TagFunctions.NOTSOSPACE_COMMUNITY_URL]: ['notsospace.community.url'],
  [TagFunctions.NOTSOSPACE_USER_NAME]: ['notsospace.user.name'],
  [TagFunctions.NOTSOSPACE_USER_HANDLE]: ['notsospace.user.handle'],
  [TagFunctions.NOTSOSPACE_USER_URL]: ['notsospace.user.url'],
  [TagFunctions.NSFW]: ['nsfw'],
  [TagFunctions.MUSIC_CONTROL]: ['music.control'],
  [TagFunctions.MUSIC_IDENTIFY]: ['music.identify'],
  [TagFunctions.MUSIC_PLAY]: ['music.play'],
  [TagFunctions.NSFW_FILTER]: ['nsfwfilter'],
  [TagFunctions.PAGE_JSON]: ['pagejson'],
  [TagFunctions.PLATFORM]: ['platform'],
  [TagFunctions.PREFIX]: ['prefix'],
  [TagFunctions.REPLY_CONTENT]: ['replycontent'],
  [TagFunctions.REPLY_USER_ID]: ['replyuserid'],
  [TagFunctions.REQUEST]: ['request'],
  [TagFunctions.RNG_CHOOSE]: ['choose'],
  [TagFunctions.RNG_RANGE]: ['range', 'random', 'rnd'],
  [TagFunctions.RNG_UUID]: ['uuid'],
  [TagFunctions.SEARCH_DUCKDUCKGO_IMAGES]: ['search.duckduckgo.images', 'search.ddg.images', 's.duckduckgo.images', 's.ddg.images'],
  [TagFunctions.SEARCH_GOOGLE_IMAGES]: ['search.google.images', 'search.g.images', 's.google.images', 's.g.images'],
  [TagFunctions.SEARCH_IMAGES]: ['search.images', 's.images'],
  [TagFunctions.SEARCH_WEB]: ['search.web', 's.web'],
  [TagFunctions.SEARCH_YOUTUBE]: ['search.youtube', 'search.yt', 's.youtube', 's.yt'],
  [TagFunctions.SETTINGS]: ['settings'],
  [TagFunctions.SETTINGS_SET_SERVER]: ['settings.set.server'],
  [TagFunctions.SETTINGS_SET_SERVER_AI_PERSONALITY]: ['settings.set.server.ai.personality'],
  [TagFunctions.SETTINGS_SET_USER]: ['settings.set.user'],
  [TagFunctions.SETTINGS_SET_USER_AI_PERSONALITY]: ['settings.set.user.ai.personality'],
  [TagFunctions.SETTINGS_SET_USER_LOCALE]: ['settings.set.user.locale'],
  [TagFunctions.SETTINGS_SET_USER_TIMEZONE]: ['settings.set.user.timezone'],
  [TagFunctions.STRING_INDEX_OF]: ['indexof'],
  [TagFunctions.STRING_JSONIFY]: ['jsonify'],
  [TagFunctions.STRING_LENGTH]: ['len', 'length'],
  [TagFunctions.STRING_LOWER]: ['lower'],
  [TagFunctions.STRING_MARKUP_BOLD]: ['markupbold'],
  [TagFunctions.STRING_MARKUP_CODEBLOCK]: ['code', 'markupcodeblock'],
  [TagFunctions.STRING_MARKUP_CODESTRING]: ['markupcodestring'],
  [TagFunctions.STRING_MARKUP_ESCAPE]: ['markupescape'],
  [TagFunctions.STRING_MARKUP_HEADER_BIG]: ['markupheaderbig'],
  [TagFunctions.STRING_MARKUP_HEADER_MEDIUM]: ['markupheadermedium'],
  [TagFunctions.STRING_MARKUP_HEADER_SMALL]: ['markupheadersmall'],
  [TagFunctions.STRING_MARKUP_ITALICS]: ['markupitalics'],
  [TagFunctions.STRING_MARKUP_LIST_DOTTED]: ['markuplistdotted'],
  [TagFunctions.STRING_MARKUP_LIST_NUMBERED]: ['markuplistnumbered'],
  [TagFunctions.STRING_MARKUP_QUOTE]: ['markupquote'],
  [TagFunctions.STRING_MARKUP_SPOILER]: ['markupspoiler'],
  [TagFunctions.STRING_MARKUP_STRIKE]: ['markupstrike'],
  [TagFunctions.STRING_MARKUP_SUBTEXT]: ['markupsubtext'],
  [TagFunctions.STRING_MARKUP_TIME]: ['markuptime'],
  [TagFunctions.STRING_MARKUP_UNDERLINE]: ['markupunderline'],
  [TagFunctions.STRING_MARKUP_URL]: ['markupurl'],
  [TagFunctions.STRING_ONE_OF]: ['oneof'],
  [TagFunctions.STRING_REPEAT]: ['repeat'],
  [TagFunctions.STRING_REPLACE]: ['replace', 'replaceregex'],
  [TagFunctions.STRING_REVERSE]: ['reverse'],
  [TagFunctions.STRING_SUB]: ['substring'],
  [TagFunctions.STRING_TRANSLATE]: ['translate'],
  [TagFunctions.STRING_UPPER]: ['upper'],
  [TagFunctions.STRING_URL_ENCODE]: ['url', 'urlencode'],
  [TagFunctions.TAG]: ['tag'],
  [TagFunctions.TAG_CONTENT]: ['tagcontent'],
  [TagFunctions.TAG_CREATE]: ['tag.create'],
  [TagFunctions.TAG_DELETE]: ['tag.delete'],
  [TagFunctions.TAG_EDIT]: ['tag.edit'],
  [TagFunctions.TAG_ID]: ['tagid'],
  [TagFunctions.TAG_NAME]: ['tagname'],
  [TagFunctions.TAG_OWNER_ID]: ['tagownerid'],
  [TagFunctions.TEXT]: ['download', 'text'],
  [TagFunctions.TEXT_FROM_HTML]: ['downloadfromhtml', 'textfromhtml'],
  [TagFunctions.TIME_UNIX]: ['unix'],
  [TagFunctions.TIME_UNIX_FROM_SNOWFLAKE]: ['unixsnowflake'],
  [TagFunctions.TIME_UNIX_SECONDS]: ['unixs'],
  [TagFunctions.TRANSCRIBE]: ['transcribe'],
  [TagFunctions.TRAVERSE_JSON]: ['traversejson'],
  [TagFunctions.TYPE]: ['type'],
  [TagFunctions.USER_AVATAR]: ['useravatar'],
  [TagFunctions.USER_DISCRIMINATOR]: ['userdiscriminator', 'userdiscrim', 'discrim'],
  [TagFunctions.USER_ID]: ['userid', 'id'],
  [TagFunctions.USER_MENTION]: ['usermention', 'mention'],
  [TagFunctions.USER_NAME]: ['username', 'name', 'user'],
  [TagFunctions.USER_NICK]: ['usernick', 'nick'],
  [TagFunctions.USER_RANDOM]: ['randomuser', 'randuser'],
  [TagFunctions.USER_RANDOM_ID]: ['randomuserid', 'randuserid'],
  [TagFunctions.USER_RANDOM_ONLINE]: ['randomonline', 'randonline'],
  [TagFunctions.USER_RANDOM_ONLINE_ID]: ['randomonlineid', 'randonlineid'],
  [TagFunctions.USER_RANDOM_ONLINE_TAG]: ['randomonlinetag', 'randonlinetag'],
  [TagFunctions.USER_RANDOM_TAG]: ['randomusertag', 'randusertag'],
  [TagFunctions.USER_STATUS]: ['userstatus'],
  [TagFunctions.USER_TAG]: ['usertag'],
  [TagFunctions.VARIABLES]: ['variables'],
  [TagFunctions.VARIABLES_CHANNEL]: ['variableschannel'],
  [TagFunctions.VARIABLES_GLOBAL]: ['variablesglobal'],
  [TagFunctions.VARIABLES_SERVER]: ['variablesserver'],
  [TagFunctions.VARIABLES_USER]: ['variablesuser'],
});

// name -> function, built once. this used to scan every function's names on every call
const TAG_FUNCTION_BY_NAME: Map<string, TagFunctions> = (() => {
  const map = new Map<string, TagFunctions>();
  for (let TAG_FUNCTION of Object.values(TagFunctions)) {
    for (let name of TagFunctionsToString[TAG_FUNCTION]) {
      if (!map.has(name)) {
        map.set(name, TAG_FUNCTION);
      }
    }
  }
  return map;
})();

export function getTagFunctionByName(name: string): TagFunctions | undefined {
  return TAG_FUNCTION_BY_NAME.get(name);
}

// functions that get their argument unparsed and parse (only the parts they need of) it themselves, like {if}'s
// branches. the parser used to check every one of these by name before looking a function up
const RAW_ARGUMENT_FUNCTIONS: ReadonlySet<TagFunctions> = new Set([
  TagFunctions.COMPONENT_JSON,
  TagFunctions.COMPONENTS_ON_TIMEOUT,
  TagFunctions.EVAL_SILENT,
  TagFunctions.LOGICAL_AND,
  TagFunctions.LOGICAL_FOR_EACH,
  TagFunctions.LOGICAL_GET,
  TagFunctions.LOGICAL_GET_CHANNEL,
  TagFunctions.LOGICAL_GET_GLOBAL,
  TagFunctions.LOGICAL_GET_SERVER,
  TagFunctions.LOGICAL_GET_USER,
  TagFunctions.LOGICAL_IF,
  TagFunctions.LOGICAL_IF_ERROR,
  TagFunctions.LOGICAL_INCLUDES,
  TagFunctions.LOGICAL_OR,
  TagFunctions.LOGICAL_SET,
  TagFunctions.LOGICAL_SET_CHANNEL,
  TagFunctions.LOGICAL_SET_FILE_NAME,
  TagFunctions.LOGICAL_SET_GLOBAL,
  TagFunctions.LOGICAL_SET_SERVER,
  TagFunctions.LOGICAL_SET_USER,
  TagFunctions.RNG_CHOOSE,
  TagFunctions.STRING_INDEX_OF,
  TagFunctions.STRING_SUB,
]);


const PLAIN_DECIMAL_REGEX = /^([+-]?)(\d*)(?:\.(\d*))?$/;

// turns a number into a canonical plain decimal string (no exponent, no leading/trailing zeros) so huge integers and
// decimals compare exactly, or null if it isn't a number. empty strings are 0 like they were with BigInt('')
export function toPlainDecimal(value: string): string | null {
  let text = value.trim();
  if (!PLAIN_DECIMAL_REGEX.test(text) || text === '.' || /^[+-]\.?$/.test(text)) {
    const number = Number(text);
    if (!text || !Number.isFinite(number)) {
      return (text) ? null : '0';
    }
    if (Number.isInteger(number) && 1e21 <= Math.abs(number)) {
      text = BigInt(number).toString();
    } else {
      text = (String(number).includes('e')) ? number.toFixed(20) : String(number);
    }
  }
  const [ , sign, integer, fraction ] = text.match(PLAIN_DECIMAL_REGEX)!;
  const integerPart = integer.replace(/^0+/, '') || '0';
  // trimmed by hand, `/0+$/` retries from every zero and was quadratic (`0.` + 100k zeros + `1` took 4.5s)
  let fractionEnd = (fraction || '').length;
  while (fractionEnd && fraction[fractionEnd - 1] === '0') {
    fractionEnd--;
  }
  const fractionPart = (fraction || '').slice(0, fractionEnd);
  const isZero = integerPart === '0' && !fractionPart;
  return ((sign === '-' && !isZero) ? '-' : '') + integerPart + ((fractionPart) ? `.${fractionPart}` : '');
}

// compares two strings from `toPlainDecimal`
export function compareDecimals(x: string, y: string): number {
  const xNegative = x.startsWith('-'), yNegative = y.startsWith('-');
  if (xNegative !== yNegative) {
    return (xNegative) ? -1 : 1;
  }
  const direction = (xNegative) ? -1 : 1;
  const [ xInteger, xFraction = '' ] = x.replace('-', '').split('.');
  const [ yInteger, yFraction = '' ] = y.replace('-', '').split('.');
  if (xInteger.length !== yInteger.length) {
    return (xInteger.length < yInteger.length) ? -direction : direction;
  }
  const length = Math.max(xFraction.length, yFraction.length);
  const xDigits = xInteger + xFraction.padEnd(length, '0');
  const yDigits = yInteger + yFraction.padEnd(length, '0');
  if (xDigits === yDigits) {
    return 0;
  }
  return (xDigits < yDigits) ? -direction : direction;
}


export function split(value: string, amount: number = 0): Array<string> {
  if (!value.includes(TagSymbols.SPLITTER_ARGUMENT)) {
    return [value];
  }

  let depth = 0;
  let position = 0;
  let text = '';
  // the value ended right after a splitter, that's an empty last argument. only the regex path below kept it, so
  // `{set:x|}` set `x` to nothing but `{set:{get:k}|}` had no value at all and crashed
  let endsWithEmpty = false;

  const args: Array<string> = [];
  while (position < value.length) {
    // the last argument (when there's a limit) is always the raw rest of the value, escapes and all. functions like
    // {if}/{foreach} parse it again as code. it used to be unescaped when nothing came after it and raw otherwise, so
    // `{set:x|a\|b}` and `{set:x|a\|b|c}` stored `a\|b` differently
    if (amount && args.length === amount - 1 && !text) {
      args.push(value.slice(position));
      endsWithEmpty = false;
      position = value.length;
      break;
    }
    if (amount && amount <= args.length) {
      if (args.length) {
        args[args.length - 1] += value.slice(position - 1);
      }
      break;
    }

    if (depth === 0 && !text) {
      // find next left bracket
      const nextLeftBracket = value.indexOf(TagSymbols.BRACKET_LEFT, position);
      if (nextLeftBracket === -1) {
        const remaining = value.slice(position);
        const parts = remaining.split(REGEX_ARGUMENT_SPLITTER);
        if (amount && parts.length > amount - args.length) {
          const headCount = amount - args.length - 1;
          let consumed = 0;
          for (let i = 0; i < headCount; i++) {
            args.push(parts[i].replace(REGEX_ARGUMENT_SPLITTER_ESCAPE_REPLACEMENT, TagSymbols.SPLITTER_ARGUMENT));
            consumed += parts[i].length + TagSymbols.SPLITTER_ARGUMENT.length;
          }
          args.push(remaining.slice(consumed)); // raw tail, splitters preserved
        } else {
          for (let i = 0; i < parts.length; i++) {
            if (amount && args.length === amount - 1) {
              // the last argument stays raw, see above
              args.push(parts.slice(i).join(TagSymbols.SPLITTER_ARGUMENT));
              break;
            }
            args.push(parts[i].replace(REGEX_ARGUMENT_SPLITTER_ESCAPE_REPLACEMENT, TagSymbols.SPLITTER_ARGUMENT));
          }
        }
        endsWithEmpty = false;
        position = value.length;
        continue;
      }
    }

    let result = value.slice(position, ++position);
    text += result;
    endsWithEmpty = false;
    switch (result) {
      case TagSymbols.SPLITTER_ARGUMENT: {
        if (depth <= 0) {
          // use the arg, we arent in the function anymore
          args.push(text.slice(0, -1));
          text = '';
          endsWithEmpty = true;
        }
      }; break;
      case TagSymbols.IGNORE: {
        const nextValue = value.slice(position, position + 1);
        if (nextValue === TagSymbols.BRACKET_LEFT) {
          depth--;
        } else if (nextValue === TagSymbols.BRACKET_RIGHT) {
          depth++;
        } else if (nextValue === TagSymbols.SPLITTER_ARGUMENT) {
          if (depth <= 0) {
            // `\|` is a literal `|`, same as the regex path above
            text = text.slice(0, -1) + TagSymbols.SPLITTER_ARGUMENT;
          } else {
            // inside a nested function keep the escape, that function splits its own arguments
            // (unescaping here turned `{choose:{choose:a\|b}|c}` into `{choose:a|b}`)
            text += TagSymbols.SPLITTER_ARGUMENT;
          }
          position++;
        }
      }; break;
      case TagSymbols.BRACKET_LEFT: {
        // start of the script
        depth++;
      }; break;
      case TagSymbols.BRACKET_RIGHT: {
        // end of the script. a stray `}` (from a variable or json) can't go below 0, `a}|{b|c}` split at the `|`
        // inside of `{b|c}` once the next `{` only brought it back to 0
        if (0 < depth) {
          depth--;
        }
      }; break;
    }
  }

  if (text) {
    args.push(text);
  } else if (endsWithEmpty && (!amount || args.length < amount)) {
    args.push('');
  }
  return args;
}


function parseInnerScript(value: string, shouldTrim: boolean = true): [string, string] {
  let scriptName: string;
  let arg: string;

  // remove the brackets from both sides of the value
  value = value.slice(1, value.length - 1);
  if (shouldTrim) {
    value = value.trim();
  }

  const firstSplitter = value.indexOf(TagSymbols.SPLITTER_FUNCTION);
  if (firstSplitter === -1) {
    scriptName = value;
    arg = '';
  } else {
    scriptName = value.slice(0, firstSplitter);
    arg = value.slice(firstSplitter + 1);
  }

  return [scriptName.toLowerCase(), arg];
}


// how many brackets/escapes the parse loop goes through between checking if it should give the event loop back
const PARSE_STEPS_PER_YIELD_CHECK = 4096;

const QuotesAll = {
  '"': '"',
  '\'': '\'',
  '’': '’',
  '‚': '‛',
  '“': '”',
  '„': '‟',
  '「': '」',
  '『': '』',
  '〝': '〞',
  '﹁': '﹂',
  '﹃': '﹄',
  '＂': '＂',
  '｢': '｣',
  '«': '»',
  '《': '》',
  '〈': '〉',
};

const Quotes = {
  END: Object.values(QuotesAll),
  START: Object.keys(QuotesAll),
};

// `anyWhitespace`: newlines/tabs split too (media urls pasted one per line), tags keep splitting on spaces only, their
// `{args}` would change otherwise
export function stringArguments(value: string, anyWhitespace: boolean = false): Array<string> {
  const results: Array<string> = [];
  while (value.length) {
    let result = value.slice(0, 1);
    value = value.slice(1);

    // check to see if this word starts with any of the quote starts
    // if yes, then continue onto the next word
    if (Quotes.START.includes(result)) {
      let index = value.indexOf((QuotesAll as any)[result], 1);
      if (index !== -1) {
        result = value.slice(0, index);
        value = value.slice(index + 1).trim();
        results.push(result);
        continue;
      }
    }
    // check for the next space, if not then we consume the whole thing
    let index = (anyWhitespace) ? value.search(/\s/) : value.indexOf(' ');
    if (index === -1) {
      result += value.slice(0, value.length);
      value = '';
    } else {
      result += value.slice(0, index);
      value = value.slice(index).trim();
    }
    results.push(result);
  }
  return results;
}


interface ScriptHost<Code> {
  isFirstParse: boolean;
  shouldTrim: boolean;
  check(): void;
  checkLimits(): void;
  yieldIfBlocking(): Promise<boolean>;
  exhausted(): boolean;
  onCall(name: string): Promise<void>;
  codeLanguage(name: string): Code | null;
  parseArgument(arg: string, code: Code | null): Promise<string>;
  run(fn: TagFunctions | undefined, arg: string, code: Code | null): Promise<boolean> | boolean;
  onExit(error: unknown): void;
}

// The host supplies effects, cancellation and limits. Both bots use the same
// scanner, alias resolution, lazy arguments, nested evaluation and escaping.
export async function evaluateScript<Code>(
  value: string,
  tag: {text: string; unescapesText: boolean},
  host: ScriptHost<Code>,
) {
  const {isFirstParse, shouldTrim} = host;
  let depth = 0;
  let scriptBuffer = '';
  let position = 0;
  let steps = 0;
  while (position < value.length) {
    host.check();
    // a huge argument full of brackets that never close a function (`{eval:{repeat:5000000|{bracketleft}}}`, and again for
    // every level it's nested in) is scanned without a single function call, so the yield in those never happened
    if (++steps % PARSE_STEPS_PER_YIELD_CHECK === 0 && await host.yieldIfBlocking()) {
      host.check();
    }

    if (host.exhausted()) {
      tag.text += value.slice(position);
      position = value.length;
      continue;
    }

    if (depth === 0) {
      // in the main tag's own text (not inside a function), `\{`, `\}` and `\|` output the literal character and `\{` does not start a function
      // arguments keep their escapes as-is since `split()` and functions like {replace} rely on them
      const shouldUnescape = tag.unescapesText;

      // find next left bracket
      let nextLeftBracket = value.indexOf(TagSymbols.BRACKET_LEFT, position);
      if (shouldUnescape) {
        while (nextLeftBracket !== -1 && position < nextLeftBracket && value[nextLeftBracket - 1] === TagSymbols.IGNORE) {
          nextLeftBracket = value.indexOf(TagSymbols.BRACKET_LEFT, nextLeftBracket + 1);
        }
      }

      let text = (nextLeftBracket === -1) ? value.slice(position) : value.slice(position, nextLeftBracket);
      if (shouldUnescape && text.includes(TagSymbols.IGNORE)) {
        text = text.replace(REGEX_BRACKET_OR_SPLITTER_ESCAPE_REPLACEMENT, '$1');
      }
      tag.text += text;

      if (nextLeftBracket === -1) {
        position = value.length;
        continue;
      }
      position = nextLeftBracket;

      // a function that swallowed a limit error (like inside {iferror}) can't let the next one run. the counters only
      // change inside functions, so once per function is enough (this ran for every character of every function)
      host.checkLimits();
    } else {
      // inside a function only brackets and escapes matter, take everything before the next one at once instead of
      // going through it a character at a time
      REGEX_SCRIPT_SYMBOL.lastIndex = position;
      const nextSymbol = (REGEX_SCRIPT_SYMBOL.exec(value) || {index: value.length}).index;
      if (position < nextSymbol) {
        scriptBuffer += value.slice(position, nextSymbol);
        position = nextSymbol;
        if (position === value.length) {
          continue;
        }
      }
    }

    try {
      let result = value.slice(position, ++position);
      scriptBuffer += result;
      switch (result) {
        case TagSymbols.IGNORE: {
          const nextValue = value.slice(position, position + 1);
          if (nextValue === TagSymbols.BRACKET_LEFT) {
            depth--;
          } else if (nextValue === TagSymbols.BRACKET_RIGHT) {
            depth++;
          }
        }; break;
        case TagSymbols.BRACKET_LEFT: {
          // start of the script
          depth++;
        }; break;
        case TagSymbols.BRACKET_RIGHT: {
          // end of the script
          depth--;
          if (depth <= 0) {
            let [name, arg] = parseInnerScript(scriptBuffer, shouldTrim);
            await host.onCall(name);
            const fn = getTagFunctionByName(name);
            if (TagFunctionsToString.IGNORE.includes(name)) {
              tag.text += arg;
            } else if (!TagFunctionsToString.NOTE.includes(name)) {
              const raw = fn && RAW_ARGUMENT_FUNCTIONS.has(fn);
              const code = raw ? null : host.codeLanguage(name);
              if (!raw) {
                const text = await host.parseArgument(arg, code);
                if (arg !== text) {
                  arg = text;
                  const colon = scriptBuffer.indexOf(TagSymbols.SPLITTER_FUNCTION);
                  if (colon !== -1) scriptBuffer = scriptBuffer.slice(0, colon + 1) + arg + TagSymbols.BRACKET_RIGHT;
                }
              }
              if (!await host.run(fn, arg, code)) tag.text += scriptBuffer;
            }
            scriptBuffer = '';
          }
        }; break;
      }
    } catch(error) {
      if (!isFirstParse) throw error;
      host.onExit(error);
      scriptBuffer = '';
      break;
    }
  }

  tag.text += scriptBuffer;
  host.check();
  if (isFirstParse) {
    tag.text = tag.text.replace(REGEX_NEWLINE_SENTINEL, '\n');
  }
}

type TextErrorKey =
  'tagscript.tried_to_delete_a_private_variable_cannot'
  | 'tagscript.variable_cannot_be_more_than_characters'
  | 'tagscript.tried_to_set_a_private_variable_cannot'
  | 'tagscript.reached_max_variable_amount_max_variables'
  | 'tagscript.if_statement_must_have_only_one_then'
  | 'tagscript.if_statement_must_have_only_one_else'
  | 'tagscript.if_statement_must_have_only_one_finally'
  | 'tagscript.cannot_repeat_character_less_than_0_or';

export interface TextState {
  text: string;
  variables: {
    __args: string[];
    __argsString: string;
    [key: string]: string | number | string[] | Record<string, unknown>;
  };
  files: Array<{filename: string; description?: string}>;
  limits: {
    MAX_VARIABLES: number;
    MAX_VARIABLE_LENGTH: number;
    MAX_VARIABLE_KEY_LENGTH: number;
  };
}

export function textFunctions<C, T extends TextState>(host: {
  parseValue(context: C, tag: T, arg: string): Promise<string>;
  regex(context: C, tag: T, source: string, regex: string): Promise<boolean>;
  fatal(error: unknown): boolean;
  error(message: string): Error;
  translate(tag: T, key: TextErrorKey, params?: Record<string, string | number>): string;
  choose(values: string[]): string;
}) {
  const {parseValue} = host;
  return {
    [TagFunctions.ARG]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {arg} (defaults to the first one)
      // {arg:0}

      let index = parseInt(arg || '0');
      if (isNaN(index)) {
        return false;
      }

      const args = tag.variables[PrivateVariables.ARGS];
      if (index < 0) {
        index = args.length + index;
      }

      if (index in args) {
        tag.text += args[index];
      }

      return true;
    },

    [TagFunctions.ARG_SAFE]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {argsafe} (defaults to the first one)
      // {argsafe:0}

      let index = parseInt(arg || '0');
      if (isNaN(index)) {
        return false;
      }

      const args = tag.variables[PrivateVariables.ARGS];
      if (index < 0) {
        index = args.length + index;
      }

      if (index in args) {
        tag.text += args[index].replace(/(?<!\\)\|/g, '\\|');
      }

      return true;
    },

    [TagFunctions.ARGS]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {args}
      // {args:INDEX|INDEX2} (slice which amount of args you want)

      if (arg) {
        const args = tag.variables[PrivateVariables.ARGS];

        let [ indexStartString, indexStopString ] = split(arg, 2);

        let index = parseInt(indexStartString || '0');
        if (isNaN(index)) {
          return false;
        }

        if (index < 0) {
          index = args.length + index;
        }

        let indexStop = parseInt(indexStopString || String(tag.variables[PrivateVariables.ARGS].length));
        // this checked `index` again, so `{args:0|x}` sliced with NaN and gave nothing
        if (isNaN(indexStop)) {
          return false;
        }

        if (indexStop < 0) {
          indexStop = args.length + indexStop;
        }

        tag.text += args.slice(index, indexStop).join(' ');
      } else {
        tag.text += tag.variables[PrivateVariables.ARGS_STRING]
      }

      return true;
    },

    [TagFunctions.ARGS_LEN]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {argslen}

      tag.text += tag.variables[PrivateVariables.ARGS].length;
      return true;
    },

    [TagFunctions.ARGS_SAFE]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {argssafe}
      // {argssafe:INDEX|INDEX2} (slice which amount of args you want)

      if (arg) {
        const args = tag.variables[PrivateVariables.ARGS];

        let [ indexStartString, indexStopString ] = split(arg, 2);

        let index = parseInt(indexStartString || '0');
        if (isNaN(index)) {
          return false;
        }

        if (index < 0) {
          index = args.length + index;
        }

        let indexStop = parseInt(indexStopString || String(tag.variables[PrivateVariables.ARGS].length));
        // this checked `index` again, so `{args:0|x}` sliced with NaN and gave nothing
        if (isNaN(indexStop)) {
          return false;
        }

        if (indexStop < 0) {
          indexStop = args.length + indexStop;
        }

        tag.text += args.slice(index, indexStop).join(' ').replace(/(?<!\\)\|/g, '\\|');
      } else {
        tag.text += tag.variables[PrivateVariables.ARGS_STRING].replace(/(?<!\\)\|/g, '\\|');
      }

      return true;
    },

    [TagFunctions.LOGICAL_DELETE]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      arg = arg.trim();
      if (arg.startsWith(PRIVATE_VARIABLE_PREFIX)) {
        throw host.error(host.translate(tag, 'tagscript.tried_to_delete_a_private_variable_cannot', {prefix: PRIVATE_VARIABLE_PREFIX}));
      }
      if (tag.limits.MAX_VARIABLE_KEY_LENGTH < arg.length) {
        throw host.error(host.translate(tag, 'tagscript.variable_cannot_be_more_than_characters', {max: tag.limits.MAX_VARIABLE_KEY_LENGTH}));
      }
      delete tag.variables[arg];

      return true;
    },

    [TagFunctions.LOGICAL_GET]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {get:variable-name}
      // {get:variable-name|DEFAULT VALUE HERE}

      let [ key, defaultValue ] = split(arg, 2);
      if (key === undefined) {
        return false;
      }

      key = (await parseValue(context, tag, key)).trim();
      if (tag.limits.MAX_VARIABLE_KEY_LENGTH < key.length) {
        throw host.error(host.translate(tag, 'tagscript.variable_cannot_be_more_than_characters', {max: tag.limits.MAX_VARIABLE_KEY_LENGTH}));
      }

      if (key === PrivateVariables.FILES) {
        const files = tag.files.map((file) => {
          return {description: file.description, filename: file.filename};
        });
        tag.text += JSON.stringify(files);
      } else if (key in tag.variables) {
        let value = tag.variables[key];
        if (typeof(value) === 'object') {
          value = JSON.stringify(value);
        }
        tag.text += value;
      } else if (defaultValue) {
        tag.text += await parseValue(context, tag, defaultValue);
      }

      return true;
    },

    [TagFunctions.LOGICAL_SET]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {set:variable|value}
      // {set:channel|123}

      if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
        return false;
      }

      let [ key, value ] = split(arg, 2);

      key = await parseValue(context, tag, key);
      if (key.startsWith(PRIVATE_VARIABLE_PREFIX)) {
        throw host.error(host.translate(tag, 'tagscript.tried_to_set_a_private_variable_cannot', {prefix: PRIVATE_VARIABLE_PREFIX}));
      }

      if (tag.limits.MAX_VARIABLE_KEY_LENGTH < key.length) {
        throw host.error(host.translate(tag, 'tagscript.variable_cannot_be_more_than_characters', {max: tag.limits.MAX_VARIABLE_KEY_LENGTH}));
      }

      if (!(key in tag.variables)) {
        if (tag.limits.MAX_VARIABLES <= Object.keys(tag.variables).filter((key) => !key.startsWith(PRIVATE_VARIABLE_PREFIX)).length) {
          throw host.error(host.translate(tag, 'tagscript.reached_max_variable_amount_max_variables', {max: tag.limits.MAX_VARIABLES.toLocaleString()}));
        }
      }

      value = await parseValue(context, tag, value);
      tag.variables[key] = value.slice(0, tag.limits.MAX_VARIABLE_LENGTH).trim();

      return true;
    },

    [TagFunctions.LOGICAL_IF]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {if:statement|comparison|value|then:action|else:action|finally:action}
      // {if:statement|comparison|value|else:action|then:action|finally:action}

      if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
        return false;
      }

      let [ value1, comparison, value2, conditional1, conditional2, conditional3 ] = split(arg, 6);
      if (
        value1 === undefined ||
        comparison === undefined ||
        value2 === undefined ||
        (conditional1 === undefined && conditional2 === undefined && conditional3 === undefined)
      ) {
        return false;
      }

      let then = ''
      let elseValue = '';
      let finallyValue = '';
      for (let x of [conditional1, conditional2, conditional3]) {
        if (!x) {
          continue;
        }
        if (x.startsWith('then:')) {
          if (then) {
            throw host.error(host.translate(tag, 'tagscript.if_statement_must_have_only_one_then'));
          }
          then = x;
        } else if (x.startsWith('else:')) {
          if (elseValue) {
            throw host.error(host.translate(tag, 'tagscript.if_statement_must_have_only_one_else'));
          }
          elseValue = x;
        } else if (x.startsWith('finally:')) {
          if (finallyValue) {
            throw host.error(host.translate(tag, 'tagscript.if_statement_must_have_only_one_finally'));
          }
          finallyValue = x;
        } else {
          return false;
        }
      }

      if (!TAG_IF_COMPARISONS.includes(comparison as TagIfComparisons)) {
        return false;
      }

      const values: [string, string] = [value1, value2];
      for (let i in values) {
        values[i] = await parseValue(context, tag, values[i]);
      }

      let compared: boolean | undefined;
      switch (comparison) {
        case TagIfComparisons.EQUAL: {
          compared = values[0] === values[1];
        }; break;
        case TagIfComparisons.EQUAL_NOT: {
          compared = values[0] !== values[1];
        }; break;
        case TagIfComparisons.REGEX: {
          // {if:text|?|regex|then:...}, case-insensitive like {replace}
          const [ source, regex ] = values;
          compared = await host.regex(context, tag, source, regex);
        }; break;
        case TagIfComparisons.GREATER_THAN:
        case TagIfComparisons.GREATER_THAN_OR_EQUAL:
        case TagIfComparisons.LESS_THAN:
        case TagIfComparisons.LESS_THAN_OR_EQUAL:
        case TagIfComparisons.TILDE: {
          // the same exact comparison as {max}/{min}, this used `BigInt` which threw on `1e3` (so `{if:1e3|>|5}` was
          // false while `{max:1e3|5}` gave 1000) and cut decimals past 10 places
          const decimal1 = toPlainDecimal(values[0]);
          const decimal2 = toPlainDecimal(values[1]);
          if (decimal1 === null || decimal2 === null) {
            if (comparison === TagIfComparisons.TILDE) {
              compared = values[0].toLowerCase() === values[1].toLowerCase();
            } else {
              compared = false;
            }
          } else {
            const difference = compareDecimals(decimal1, decimal2);
            switch (comparison) {
              case TagIfComparisons.GREATER_THAN: compared = 0 < difference; break;
              case TagIfComparisons.GREATER_THAN_OR_EQUAL: compared = 0 <= difference; break;
              case TagIfComparisons.LESS_THAN: compared = difference < 0; break;
              case TagIfComparisons.LESS_THAN_OR_EQUAL: compared = difference <= 0; break;
              case TagIfComparisons.TILDE: compared = difference === 0; break;
            }
          }
        }; break;
      }

      if (compared === undefined) {
        return false;
      }

      {
        const text = (compared) ? then.slice(5) : (elseValue || '').slice(5);
        tag.text += await parseValue(context, tag, text);
      }

      if (finallyValue) {
        tag.text += await parseValue(context, tag, finallyValue.slice(8));
      }

      return true;
    },

    [TagFunctions.LOGICAL_IF_ERROR]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {iferror:action|action}, unlimited actions
      // {get:error} inside an action is the message of the previous action's error

      const conditionals = split(arg);
      const previousError = tag.variables[PrivateVariables.ERROR];
      try {
        for (let conditional of conditionals) {
          try {
            tag.text += await parseValue(context, tag, conditional);
          } catch(error) {
            // the trigger was edited or deleted (an aborted `{ai}`, a cancelled job), the next action would still spend
            if (host.fatal(error)) {
              throw error;
            }
            // go to the next one if it errors
            tag.variables[PrivateVariables.ERROR] = String((error instanceof Error) ? error.message : error).slice(0, tag.limits.MAX_VARIABLE_LENGTH);
            continue;
          }
          return true;
        }
      } finally {
        // scoped like idx/valuex in {foreach}, so nested {iferror}s don't leak their error outwards
        if (previousError === undefined) {
          delete tag.variables[PrivateVariables.ERROR];
        } else {
          tag.variables[PrivateVariables.ERROR] = previousError;
        }
      }

      return true;
    },

    [TagFunctions.INSERT_BRACKET_LEFT]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {bracketleft}
      // {bracketleft:5}

      if (arg) {
        const amount = parseInt(arg);
        if (isNaN(amount)) {
          return false;
        }
        if (amount <= 0 || tag.limits.MAX_VARIABLE_LENGTH < amount) {
          throw host.error(host.translate(tag, 'tagscript.cannot_repeat_character_less_than_0_or', {max: tag.limits.MAX_VARIABLE_LENGTH}));
        }
        tag.text += TagSymbols.BRACKET_LEFT.repeat(amount);
      } else {
        tag.text += TagSymbols.BRACKET_LEFT;
      }

      return true;
    },

    [TagFunctions.INSERT_BRACKET_RIGHT]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {bracketright}
      // {bracketright:5}

      if (arg) {
        const amount = parseInt(arg);
        if (isNaN(amount)) {
          return false;
        }
        if (amount <= 0 || tag.limits.MAX_VARIABLE_LENGTH < amount) {
          throw host.error(host.translate(tag, 'tagscript.cannot_repeat_character_less_than_0_or', {max: tag.limits.MAX_VARIABLE_LENGTH}));
        }
        tag.text += TagSymbols.BRACKET_RIGHT.repeat(amount);
      } else {
        tag.text += TagSymbols.BRACKET_RIGHT;
      }

      return true;
    },

    [TagFunctions.INSERT_NEWLINE]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {newline}
      // {newline:5} (5 newlines)

      if (arg) {
        const amount = parseInt(arg);
        if (isNaN(amount)) {
          return false;
        }
        if (amount <= 0 || tag.limits.MAX_VARIABLE_LENGTH < amount) {
          throw host.error(host.translate(tag, 'tagscript.cannot_repeat_character_less_than_0_or', {max: tag.limits.MAX_VARIABLE_LENGTH}));
        }
        tag.text += NEWLINE_SENTINEL.repeat(amount);
      } else {
        tag.text += NEWLINE_SENTINEL;
      }

      return true;
    },

    [TagFunctions.INSERT_SPLITTER_ARGUMENT]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {splitterargument}
      // {splitterargument:5}

      if (arg) {
        const amount = parseInt(arg);
        if (isNaN(amount)) {
          return false;
        }
        if (amount <= 0 || tag.limits.MAX_VARIABLE_LENGTH < amount) {
          throw host.error(host.translate(tag, 'tagscript.cannot_repeat_character_less_than_0_or', {max: tag.limits.MAX_VARIABLE_LENGTH}));
        }
        tag.text += TagSymbols.SPLITTER_ARGUMENT.repeat(amount);
      } else {
        tag.text += TagSymbols.SPLITTER_ARGUMENT;
      }

      return true;
    },

    [TagFunctions.INSERT_SPLITTER_FUNCTION]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {splitterfunction}
      // {splitterfunction:5}

      if (arg) {
        const amount = parseInt(arg);
        if (isNaN(amount)) {
          return false;
        }
        if (amount <= 0 || tag.limits.MAX_VARIABLE_LENGTH < amount) {
          throw host.error(host.translate(tag, 'tagscript.cannot_repeat_character_less_than_0_or', {max: tag.limits.MAX_VARIABLE_LENGTH}));
        }
        tag.text += TagSymbols.SPLITTER_FUNCTION.repeat(amount);
      } else {
        tag.text += TagSymbols.SPLITTER_FUNCTION;
      }

      return true;
    },

    [TagFunctions.RNG_CHOOSE]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {choose:50|100}
      // {choose:most frags|least frags}

      if (!arg) {
        return false;
      }

      let value: string;
      if (arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
        const choices = split(arg);
        value = host.choose(choices);
      } else {
        value = arg;
      }

      tag.text += await parseValue(context, tag, value);

      return true;
    },

    [TagFunctions.STRING_LENGTH]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {len:text}

      tag.text += arg.length;
      return true;
    },

    [TagFunctions.STRING_LOWER]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {lower:text}

      tag.text += arg.toLowerCase();
      return true;
    },

    [TagFunctions.STRING_REVERSE]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {reverse:text}

      // by code point, `split('')` cut emojis (surrogate pairs) in half
      tag.text += Array.from(arg).reverse().join('');
      return true;
    },

    [TagFunctions.STRING_UPPER]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {upper:text}

      tag.text += arg.toUpperCase();
      return true;
    },

    [TagFunctions.STRING_URL_ENCODE]: async (context: C, arg: string, tag: T): Promise<boolean> => {
      // {url:text}

      tag.text += encodeURIComponent(arg);
      return true;
    },
  };
}
