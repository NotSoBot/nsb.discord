import { HTTPMethods } from 'detritus-rest/lib/constants';

import { Api } from './endpoints';
import { request, RequestContext } from './raw';


export type AppealEvent = 'ban' | 'unban' | 'join' | 'leave' | 'override';
export type AppealAction = 'reply' | 'deny' | 'block' | 'approve';
export interface BanOptions {
  appealable?: boolean,
  appealwait?: number,
}

type AppealRequest =
  | {kind: 'event', event: AppealEvent, guild_id: string, user_id: string, appealable?: boolean, wait_seconds?: number}
  | {kind: 'start', guild_id: string, user_id: string}
  | {kind: 'message', user_id: string, message_id: string, reply_to: string, text: string}
  | {kind: 'action', guild_id: string, thread_id: string, moderator_id: string, action: AppealAction, text: string};

export function postAppeal(context: RequestContext, options: AppealRequest): Promise<{status: string, sent?: boolean, opens_at?: number}> {
  const {kind, ...body} = options;
  return request(context, {
    body,
    route: {method: HTTPMethods.POST, path: Api.BAN_APPEALS, params: {kind}},
  });
}
