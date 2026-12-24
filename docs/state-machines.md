# State Machines & `.refresh`-Safe Process State

`notsobot.ts` uses a zero-dependency finite-state primitive in [src/utils/statemachine.ts](../src/utils/statemachine.ts) to make async lifecycles explicit, self-documenting, and safe against race conditions and `.refresh` split-brain.

## Primitives

- **`PhaseMachine<S>`** — typed finite-state machine backed by an explicit `TransitionTable<P>`.
  - `transition(next)` / `transitionFrom(expected, next)` / `transitionOrThrow(next)` reject disallowed edges without mutating state.
  - `onExit(cleanup)`, `ownTimeout(fn, ms, unref?)`, and `ownInterval(fn, ms, unref?)` automatically cancel timers and listeners when leaving the current phase or calling `dispose()`.
- **`retainProcessState(key, create)`** — stores module-level live state (`Map`, `Set`, `WeakMap`, `BaseCollection`) on `globalThis` via `Symbol.for('notsobot.retainedProcessState')` so `.refresh` reloads never orphan active sessions, votes, cooldowns, report queues, or pending deletes.
- **`listRetainedProcessStateKeys()`** — lists registered keys in sorted order for diagnostics.

## Adopted Lifecycles

| Module | Pattern | Key Guarantee |
| --- | --- | --- |
| `src/utils/confirmer.ts` | `PhaseMachine` (`pending \| running \| done \| expired`) | `cancel()` rolls back to `pending` if the interaction was never acknowledged; otherwise settles `done`. |
| `src/utils/formatter/commands/media.colorpicker.ts` | `PhaseMachine` (`idle \| rendering \| closed`) | Timeouts during an active render defer stripping until settlement instead of leaking an unstoppable button. |
| `src/utils/formatter/commands/ai.listen.ts` | `PhaseMachine` (`starting \| listening \| stopping \| ended`) + `retainProcessState` | Explicit stop/silence semantics; active voice sessions survive `.refresh`. |
| `src/utils/paginator.ts` | Serialized `renderQueue` + V2 rollback | Failed `setPage` restores `isComponentsV2`; external `renderPage()` calls serialize against arrow navigation. |
| `src/utils/dnscache.ts` | Per-attempt waiter identity + `ABANDON_MS` | Hung OS lookups detach at 30s so callers never deadlock on a stale `entry.pending` array; late successes refresh cache safely. |
| `src/utils/loadonce.ts` + `premiumusers.ts` / `premiumservers.ts` | `LoadOnce.hydrate` | Shared premium fetches mark sibling stores loaded while respecting `updatedWhileLoading`. |
| `src/utils/formatter/commands/guild.report.ts` | `retainProcessState` + latest-snapshot notice | Reporter notice timers read `newestReports`; muting cancels queued notice timers and updates the snapshot. |
| `music.controls.ts`, `music.shared.ts`, `music.listen.ts`, `tag.generate.ts`, `server.decoy.ts`, `moderation.autowarn.ts`, `moderation.mute.list.ts`, `game.flag.ts` | `retainProcessState` | Live module-level maps/collections survive `.refresh`. |
| `src/utils/tools.ts`, `src/utils/math/index.ts`, `src/commandclient.ts`, `src/listeners/apirequests.ts`, `src/listeners/automod.ts`, `src/utils/commandpermissions.ts`, `src/commands/prefixed/fun/tag.show.custom.command.ts` | `retainProcessState` + `unref: true` | In-flight `ThinkingReply`/`RunReply`, `MathPool` workers, cooldowns, and sweep intervals do not leak or split-brain across `.refresh`. |
| `src/listeners/decoy.ts`, `src/listeners/decoybait.ts`, `src/listeners/reminders.ts`, `src/listeners/timedbans.ts`, `src/listeners/editorrooms.ts` | Bounded workers + `generation` / `connected` guards | Prevents innocent-user decoy bans on 5xx, post-`stop()` timer re-arms, overlapping scheduler ticks, and head-of-line DM stalls. |
| `src/utils/jobprogress.ts`, `src/utils/formatter/commands/moderation.role.mass.ts`, `game.imagine.ts`, `music.tts.ts`, `tag.show.ts`, `media.iv.manipulation.eyes.ts`, `src/apievents.ts` | Cooldowns, leases & snapshot rollback | Rate-limit cooldowns recover; stale bulk-role leases expire; failed retries/re-picks preserve user state; TTS Stop targets only its own clip. |

## Guidelines for New Lifecycles

1. Prefer `PhaseMachine` whenever a class or session has 2+ coupled flags/booleans (`stopping`, `ended`, `active`, `loading`, timers).
2. Always register phase-scoped timers through `ownTimeout` / `ownInterval`.
3. Never keep mutable live state at module scope in `src/utils/formatter/commands/`, `src/utils/`, or `src/listeners/` without `retainProcessState` (and `unref: true` on passive `BaseCollection` expiry sweeps).
4. **Never register singleton callbacks in a `Store` or `Listener` `constructor()`** — `owner.refresh.ts` instantiates throwaway copies to graft prototype methods. Bind callbacks inside `create()` (and on the exported singleton instance) using `retainProcessState` slots.
5. Add unit tests covering invalid transitions, timeout-vs-completion races, and rollback paths in `tests/state-machines.test.mjs`.
