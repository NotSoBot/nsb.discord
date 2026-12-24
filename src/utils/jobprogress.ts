import { AsyncLocalStorage } from 'node:async_hooks';
import type { ShardClient } from 'detritus-client';
import { HTTPError, RequestRefusedError, type RestRequest } from 'detritus-client-rest';
import { RefusalReasons } from 'detritus-client-rest/lib/constants';
import { Api } from 'detritus-client-rest/lib/endpoints';

// Hundreds of jobs can move up the same queue at once. Editing every three-second poll across
// all clusters exhausted the bot's global Discord limit. Keep polling for results independently.
const QUEUE_EDIT_INTERVAL = 30_000;
const STATUS_EDIT_INTERVAL = 3000;
const RATE_LIMIT_REFUSALS = new Set([
  RefusalReasons.RATELIMITED,
  RefusalReasons.RATELIMITED_TOO_LONG,
  RefusalReasons.EDGE_RATELIMITED,
]);

// The REST listener survives .refresh, so it and reloaded commands must share this scope.
const key = Symbol.for('notsobot.jobProgressEdit');
const progressEdit: AsyncLocalStorage<boolean> = (globalThis as any)[key] ??= new AsyncLocalStorage<boolean>();

// Detritus still learns the bucket and Retry-After. Never retry a stale progress edit on a 429.
export function bindJobProgressEdit(restRequest: RestRequest): void {
  const {request} = restRequest;
  if (request.method !== 'PATCH' || !progressEdit.getStore() || !restRequest.shouldRatelimitCheck) return;
  if (request.route?.path !== Api.CHANNEL_MESSAGE && request.route?.path !== Api.WEBHOOK_TOKEN_MESSAGE) return;
  restRequest.maxRatelimitRetries = 0;
  restRequest.maxSharedRatelimitRetries = 0;
}

export class JobProgress {
  private cooldownUntil = 0;
  private shownAt = Date.now();

  constructor(private text: string | null) {}

  async update(
    client: ShardClient,
    status: 'queued' | 'started',
    text: string | null,
    edit: () => Promise<void>,
  ): Promise<void> {
    if (Date.now() < this.cooldownUntil || text === this.text) return;
    const interval = status === 'queued' ? QUEUE_EDIT_INTERVAL : STATUS_EDIT_INTERVAL;
    if (this.text && Date.now() - this.shownAt < interval) return;

    const {edgeRatelimitedUntil, globalBucket} = client.rest.raw;
    if (Date.now() < edgeRatelimitedUntil || globalBucket.unlockIn || globalBucket.isPacing) return;
    try {
      await progressEdit.run(true, edit);
      this.text = text;
      this.shownAt = Date.now();
    } catch (error) {
      // A rate limit on an optional update mustn't cancel the job or permanently freeze updates on a long job.
      if (
        (error instanceof HTTPError && error.response.statusCode === 429) ||
        (error instanceof RequestRefusedError && RATE_LIMIT_REFUSALS.has(error.reason))
      ) {
        this.cooldownUntil = Date.now() + QUEUE_EDIT_INTERVAL;
        return;
      }
      throw error;
    }
  }
}
