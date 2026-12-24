import { Command, GatewayClientEvents, Structures } from 'detritus-client';
import { ClientEvents } from 'detritus-client/lib/constants';
import { Markup } from 'detritus-client/lib/utils';
import { EventSubscription } from 'detritus-utils';

import { mediaAVToolsTranscribe } from '../../../api';
import { getApiError } from '../../../api/errors';
import { RestResponsesRaw } from '../../../api/types';
import { StatusEmojis } from '../../../constants';
import { log } from '../../../log';
import { CommandRunCancelledError, displayReply, formatTime, isCommandRunCancelled } from '../../../utils';
import { PhaseMachine, TransitionTable, retainProcessState } from '../../statemachine';
import { addExtraResponse, detachReply } from '../../commandresponses';
import VoiceNode, { ListenEndReason, VoiceListenError } from '../../../voicenode';
import { getTranslator } from '../../i18n';

import { isFillerUtterance } from './ai.listen.filler';
import { findVoiceChannel } from './music.play';
import { canControlMusic } from './music.shared';
import * as TagGenerate from './tag.generate';


// Talking to NotSoAI in voice: the node sends each thing they say once they stop (`listen` with `utterances`), it's
// transcribed (vad on, so their silence or the music isn't turned into words), answered like a message (a new reply each
// time, one conversation for the whole session) and its spoken sentences are said back in their Default TTS Voice as
// they're written, over the music if it's playing (ducked under it). Owner only until it's released, so its text isn't
// translated yet
export const COMMAND_ID = 'ai.listen';

// how long a session listens, `ai listen stop` (or us leaving the channel) ends it sooner
const LISTEN_DURATION = 10 * 60 * 1000;
// what's shown of what was heard
const HEARD_MAX_LENGTH = 300;
// its spoken sentences' ids start with this (`VoiceNode.isSpeaking`)
const SPEECH_ID_PREFIX = 'ai-';

export interface CommandArgs {
  // what came after `ai listen`: nothing starts it, `stop` stops it, anything else was a prompt for NotSoAI
  text?: string,
}

type SessionState =
  | { phase: 'starting' }
  | { phase: 'listening' }
  | { phase: 'stopping'; silenced: boolean }
  | { phase: 'ended'; reason: ListenEndReason };

const SESSION_TRANSITIONS: TransitionTable<SessionState['phase']> = {
  starting: ['listening', 'stopping', 'ended'],
  listening: ['stopping', 'ended'],
  stopping: ['stopping', 'ended'],
  ended: [],
};

interface Session {
  busy: boolean,
  // the api keeps the voices it heard under this (a few people can share their mic), so each keeps its number
  id: string,
  // starting → listening → stopping → ended, a session is in `sessions` from starting until ended
  machine: PhaseMachine<SessionState>,
  // the last turn's NotSoAI response, the next one continues it
  parentId: null | string,
  // said while a turn was being answered, the newest one goes next (older ones are dropped)
  pending: null | Buffer,
  speeches: number,
  // the command message's deletes, it ends the session (its replies go with it)
  subscriptions: Array<EventSubscription>,
  // who it's listening to
  userId: string,
}

function isSessionEnded(session: Session): boolean {
  return session.machine.phase === 'ended';
}

function isSessionStopping(session: Session): boolean {
  return session.machine.phase === 'stopping';
}

function isSessionSilenced(session: Session): boolean {
  return session.machine.state.phase === 'stopping' && session.machine.state.silenced;
}

// by guild, one at a time (the node listens to one thing per guild), kept across `.refresh`
const { sessions } = retainProcessState('notsobot.ts:ai.listen', () => ({
  sessions: new Map<string, Session>(),
}));

export async function createMessage(context: Command.Context, args: CommandArgs) {
  const text = (args.text || '').trim();
  // not the owner (it isn't released yet), or more after `listen`: it was something to ask NotSoAI
  if (!context.user.isClientOwner || (text && text.toLowerCase() !== 'stop')) {
    return TagGenerate.createMessage(context, {prompt: ['listen', text].filter(Boolean).join(' ')});
  }

  const guildId = context.guildId;
  if (!guildId) {
    return displayReply(context, {description: `${StatusEmojis.WARNING} Talk to NotSoAI in a server's voice channel`});
  }

  if (text) {
    const session = sessions.get(guildId);
    if (!session) {
      return displayReply(context, {description: 'NotSoAI isn\'t listening here'});
    }
    stopSession(guildId, session);
    return displayReply(context, {description: 'NotSoAI stopped listening'});
  }

  const { channel, error } = findVoiceChannel(context);
  if (!channel) {
    const { translate } = await getTranslator(context);
    return displayReply(context, {description: translate(error)});
  }

  // one still starting is in `sessions` too, its listen is taken already
  if (sessions.has(guildId)) {
    const { translate } = await getTranslator(context);
    return displayReply(context, {description: `${StatusEmojis.WARNING} ${translate('music_listen.busy')}`});
  }

  const session: Session = {
    busy: false,
    id: `ai-listen:${guildId}:${context.messageId}`,
    machine: new PhaseMachine<SessionState>({
      name: `AIListenSession:${guildId}`,
      initial: { phase: 'starting' },
      transitions: SESSION_TRANSITIONS,
    }),
    parentId: null,
    pending: null,
    speeches: 0,
    subscriptions: [],
    userId: context.userId,
  };
  // before the node's asked, so `ai listen stop` (or NotSoAI saying goodbye) while it's starting stops it instead of
  // finding nothing and it listening for the whole duration anyway
  sessions.set(guildId, session);
  try {
    await VoiceNode.listen(context.client, guildId, channel.id, context.userId, LISTEN_DURATION, {
      onEnd: (reason) => {
        session.machine.transition({ phase: 'ended', reason });
        session.pending = null;
        unsubscribe(session);
        if (sessions.get(guildId) === session) {
          sessions.delete(guildId);
        }
      },
      onUtterance: (audio) => onUtterance(context, guildId, session, audio),
    }, {utterances: true});
    session.machine.transitionFrom('starting', { phase: 'listening' });
  } catch(error) {
    session.machine.dispose();
    if (sessions.get(guildId) === session) {
      sessions.delete(guildId);
    }
    const { translate } = await getTranslator(context);
    let description: string;
    if (error instanceof VoiceListenError) {
      description = (error.reason === 'busy') ?
        translate('music_listen.busy') :
        translate('music_listen.other_channel', {channel: (error.channelId) ? `<#${error.channelId}>` : translate('common.channel')});
    } else {
      const apiError = await getApiError(error);
      description = (apiError) ? apiError.message : String(error.message || error);
    }
    return displayReply(context, {description: `${StatusEmojis.WARNING} ${description}`});
  }
  // stopped while it was starting (`ai listen stop` said so already, the node's end can still be on its way)
  if ((session.machine.state.phase === 'ended' && session.machine.state.reason === 'stopped') || isSessionStopping(session)) {
    return displayReply(context, {description: 'NotSoAI stopped listening'});
  }
  // it ended before it started (the node couldn't, we left)
  if (session.machine.state.phase === 'ended') {
    return displayReply(context, {description: `${StatusEmojis.WARNING} NotSoAI couldn't start listening (${session.machine.state.reason}), try again`});
  }
  const onDeleted = (channelId: string, messageIds: Array<string>) => {
    if (channelId === context.channelId && messageIds.includes(context.messageId)) {
      stopSession(guildId, session);
    }
  };
  session.subscriptions.push(
    context.client.subscribe(ClientEvents.MESSAGE_DELETE, (event: GatewayClientEvents.MessageDelete) => {
      onDeleted(event.channelId, [event.messageId]);
    }),
    context.client.subscribe(ClientEvents.MESSAGE_DELETE_BULK, (event: GatewayClientEvents.MessageDeleteBulk) => {
      onDeleted(event.channelId, Array.from(event.messages.keys()));
    }),
  );
  // deleted while the node was starting it, before the events above were watched (nothing to reply to)
  if (context.message.deleted) {
    stopSession(guildId, session);
    return;
  }

  return displayReply(context, {
    description: `NotSoAI is listening to ${context.user.mention} in <#${channel.id}> for ${formatTime(LISTEN_DURATION)}, talk to it`,
    note: `${Markup.codestring(`${context.prefix}ai listen stop`)} to stop`,
  });
}

// `ai listen stop`, or the command message that started it got deleted. the node ends it (`onEnd`)
function stopSession(guildId: string, session: Session): void {
  unsubscribe(session);
  if (isSessionEnded(session) || sessions.get(guildId) !== session) {
    return;
  }
  // nothing else is answered, and one still starting says it stopped instead of listening
  session.machine.transition({ phase: 'stopping', silenced: true });
  session.pending = null;
  VoiceNode.stopListening(guildId);
  VoiceNode.stopSpeaking(guildId).catch((error) => log.warn(`ai listen stop speaking ${guildId}`, error));
}

// `{ai.listen.stop}`: NotSoAI ending the conversation (they said goodbye or asked it to stop listening). Only listening
// stops, the answer it's giving still plays out (`ai listen stop` cuts it off). Whoever it's listening to, or a dj
export function stopListeningFor(
  guildId: string,
  member: null | Structures.Member | undefined,
): 'not_allowed' | 'not_listening' | 'stopped' {
  const session = sessions.get(guildId);
  if (!session || isSessionEnded(session) || isSessionStopping(session)) {
    return 'not_listening';
  }
  if (!member || (member.id !== session.userId && !canControlMusic(member))) {
    return 'not_allowed';
  }
  session.machine.transition({ phase: 'stopping', silenced: false });
  session.pending = null;
  unsubscribe(session);
  VoiceNode.stopListening(guildId);
  return 'stopped';
}

function unsubscribe(session: Session): void {
  for (let subscription of session.subscriptions) {
    subscription.remove();
  }
  session.subscriptions = [];
}

function onUtterance(context: Command.Context, guildId: string, session: Session, audio: Buffer) {
  if (isSessionEnded(session) || isSessionStopping(session)) {
    return;
  }
  // the command message was edited (only a delete stopped it): this run's replies are cancelled, each heard turn was
  // still paid for and said, and its reply moved the newer run's reply into this one's extras
  if (isCommandRunCancelled(context)) {
    stopSession(guildId, session);
    return;
  }
  if (session.busy) {
    session.pending = audio;
    return;
  }
  runTurn(context, guildId, session, audio).catch((error) => log.warn(`ai listen ${guildId}`, error));
}

// what NotSoAI is asked and what's shown as heard. Once the session has heard more than one voice through their mic,
// each line says which voice it was ("Voice 2: ..."), the same number being the same person the whole session
function getHeard(transcription: RestResponsesRaw.MediaAVToolsTranscribe): {heard: string, prompt: string} {
  const text = transcription.text.trim();
  const speakers = transcription.speakers;
  if (!speakers || speakers.voices < 2 || !speakers.turns.length) {
    return {heard: text, prompt: text};
  }
  const lines = speakers.turns.map((turn) => `Voice ${turn.voice}: ${turn.text}`);
  return {heard: lines.join(' • '), prompt: lines.join('\n')};
}

async function runTurn(context: Command.Context, guildId: string, session: Session, audio: Buffer) {
  session.busy = true;
  try {
    const transcription = await mediaAVToolsTranscribe(context, {
      file: {filename: 'speech.ogg', value: audio},
      speakers: session.id,
      vad: true,
    });
    const { heard, prompt } = getHeard(transcription);
    if (!prompt || isSessionEnded(session) || isSessionStopping(session)) {
      return;
    }
    // "uh", "hmm", a cough whisper made a word of: every turn is a charged NotSoAI message, and it shouldn't stop what
    // it's saying for one either
    if (isFillerUtterance(transcription.text)) {
      log.debug(`ai listen ${guildId} skipped filler (${transcription.text.trim().length} characters)`);
      return;
    }
    // they talked over it: what it was still saying stops, like a person would ("be quiet" needs nothing more). Only
    // while its own sentences are playing, `tts play` alone isn't interrupted (one queued behind them goes with them)
    if (VoiceNode.isSpeaking(guildId, SPEECH_ID_PREFIX)) {
      await VoiceNode.stopSpeaking(guildId).catch((error) => log.warn(`ai listen interrupt ${guildId}`, error));
    }
    log.debug(`ai listen ${guildId} heard ${prompt.length} characters`);
    const turn: TagGenerate.AIVoiceTurn = {
      heard: heard.slice(0, HEARD_MAX_LENGTH),
      onSpeech: (speech) => {
        if (speech && !isSessionEnded(session) && !isSessionSilenced(session)) {
          const id = `${SPEECH_ID_PREFIX}${Date.now().toString(36)}-${++session.speeches}`;
          VoiceNode.speak(guildId, id, speech, {turn: true}).catch((error) => log.warn(`ai listen speak ${guildId}`, error));
        }
      },
      parentId: session.parentId,
    };
    await TagGenerate.createVoiceMessage(context, prompt.slice(0, 2000), turn);
    // grouped with the command now, detritus forgets it once the next turn replies (or after its edit window)
    if (context.response) {
      addExtraResponse(context, context.response);
    }
    if (turn.responseId) {
      session.parentId = turn.responseId;
    }
  } catch(error) {
    // the command message was edited or deleted while it answered (its generation was aborted), like `onUtterance`
    if (error instanceof CommandRunCancelledError || isCommandRunCancelled(context)) {
      stopSession(guildId, session);
      return;
    }
    const apiError = await getApiError(error);
    const description = (apiError) ? apiError.message : String(error.message || error);
    // its own reply, the listening one stays as it is
    detachReply(context);
    const reply = await displayReply(context, {description: `${StatusEmojis.WARNING} ${description}`}).catch(() => null);
    if (reply) {
      addExtraResponse(context, reply);
    }
  } finally {
    // its sentences have all been sent, speech held for them (`tts play`) goes after them
    VoiceNode.endSpeechTurn(guildId);
    session.busy = false;
    const next = session.pending;
    session.pending = null;
    if (next && !isSessionEnded(session) && !isSessionStopping(session)) {
      runTurn(context, guildId, session, next).catch((error) => log.warn(`ai listen ${guildId}`, error));
    }
  }
}
