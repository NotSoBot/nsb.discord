import { ClusterClient, Collections, Command, Interaction } from 'detritus-client';
import { EventSubscription } from 'detritus-utils';

import { Store } from './store';
import UserStore from './users';

import { RequestContext, fetchDiscordPremium } from '../api';
import { UserFull } from '../api/structures/user';
import { RestResponsesRaw } from '../api/types';
import { RedisChannels } from '../constants';
import { ApiEventsSpewer, ApiEventsSpewerEvents } from '../apievents';
import { RedisPayloads } from '../types';
import { LoadOnce } from '../utils/loadonce';
import { retainProcessState } from '../utils/statemachine';


const RETRY_LOAD_AFTER = 30 * 1000;

const sharedPremiumState = retainProcessState('notsobot.ts:stores.discordPremium.shared', () => ({
  promise: null as Promise<RestResponsesRaw.FetchDiscordPremium> | null,
  onUsers: null as ((data: RestResponsesRaw.FetchDiscordPremium) => void) | null,
  onServers: null as ((data: RestResponsesRaw.FetchDiscordPremium) => void) | null,
}));

export function registerPremiumServersSnapshot(apply: (data: RestResponsesRaw.FetchDiscordPremium) => void, onlyIfUnset: boolean = false): void {
  if (!onlyIfUnset || !sharedPremiumState.onServers) {
    sharedPremiumState.onServers = apply;
  }
}

export function loadSharedDiscordPremium(context: RequestContext): Promise<RestResponsesRaw.FetchDiscordPremium> {
  if (!sharedPremiumState.promise) {
    sharedPremiumState.promise = fetchDiscordPremium(context)
      .then((data) => {
        if (sharedPremiumState.onUsers) {
          sharedPremiumState.onUsers(data);
        }
        if (sharedPremiumState.onServers) {
          sharedPremiumState.onServers(data);
        }
        return data;
      })
      .finally(() => {
        sharedPremiumState.promise = null;
      });
  }
  return sharedPremiumState.promise;
}


// Every Discord user with premium (owners count as free premium), keyed by Discord user ID.
class PremiumUsersStore extends Store<string, true> {
  loader = new LoadOnce<string>(RETRY_LOAD_AFTER);

  bindSnapshot(): void {
    sharedPremiumState.onUsers = (data) => {
      this.loader.hydrate(data, (snapshot, updated) => {
        this.applySnapshot(snapshot.discord_user_ids, updated);
      });
    };
  }

  private applySnapshot(discordUserIds: Array<string>, updatedWhileLoading: ReadonlySet<string>): void {
    const loaded = new Set(discordUserIds);
    for (let userId of Array.from(this.keys())) {
      if (!loaded.has(userId) && !updatedWhileLoading.has(userId)) {
        this.delete(userId);
      }
    }
    for (let userId of loaded) {
      if (!updatedWhileLoading.has(userId)) {
        this.set(userId, true);
      }
    }
  }

  async isPremium(context: RequestContext, discordUserId: string): Promise<boolean | undefined> {
    if (!(await this.load(context))) {
      return undefined;
    }
    return this.has(discordUserId);
  }

  async load(context: RequestContext | Command.Context | Interaction.InteractionContext): Promise<boolean> {
    return this.loader.load(
      () => loadSharedDiscordPremium(context),
      (data, updatedWhileLoading) => this.applySnapshot(data.discord_user_ids, updatedWhileLoading),
    );
  }

  create(cluster: ClusterClient, apiEvents: ApiEventsSpewer) {
    this.bindSnapshot();
    const subscriptions: Array<EventSubscription> = [];
    if (typeof((this as any).generation) === 'number') {
      (this as any).generation++;
    }
    {
      const subscription = apiEvents.subscribe(RedisChannels.USER_UPDATE, (payload: RedisPayloads.UserUpdate) => {
        if (payload.previous_discord_id) {
          this.loader.markUpdated(payload.previous_discord_id);
          this.delete(payload.previous_discord_id);
        }
        if (payload.premium_type === undefined || !payload.discord_id) {
          return;
        }
        this.loader.markUpdated(payload.discord_id);
        if (payload.premium_type) {
          this.set(payload.discord_id, true);
        } else {
          this.delete(payload.discord_id);
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = apiEvents.subscribe(ApiEventsSpewerEvents.RESYNC, () => {
        this.loader.reset();
      });
      subscriptions.push(subscription);
    }
    return subscriptions;
  }
}

const store = new PremiumUsersStore();
if (!sharedPremiumState.onUsers) {
  store.bindSnapshot();
}
export default store;
