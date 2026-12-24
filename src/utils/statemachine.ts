// Explicit finite-state primitive for async lifecycles across the Discord bot.
// Zero internal imports so stores, utils, and formatters can all adopt it cleanly.

export type PhaseState<P extends string = string> = { phase: P };

export type TransitionTable<P extends string = string> = Readonly<Record<P, ReadonlyArray<P>>>;

export type PhaseCleanup = () => void;

export interface PhaseMachineOptions<S extends PhaseState> {
  name: string;
  initial: S;
  transitions: TransitionTable<S['phase']>;
  onTransition?: (from: S, to: S) => void;
}

/**
 * Typed finite-state machine that validates transitions against an explicit table
 * and automatically tears down timers/listeners registered for a phase on exit.
 */
export class PhaseMachine<S extends PhaseState> {
  readonly name: string;
  private current: S;
  private readonly transitions: TransitionTable<S['phase']>;
  private readonly onTransition?: (from: S, to: S) => void;
  private cleanups: Array<PhaseCleanup> = [];

  constructor(options: PhaseMachineOptions<S>) {
    this.name = options.name;
    this.current = options.initial;
    this.transitions = options.transitions;
    this.onTransition = options.onTransition;
  }

  get state(): S {
    return this.current;
  }

  get phase(): S['phase'] {
    return this.current.phase;
  }

  is(phase: S['phase']): boolean {
    return this.current.phase === phase;
  }

  canTransitionTo(to: S['phase']): boolean {
    const allowed = this.transitions[this.current.phase as S['phase']];
    return Array.isArray(allowed) && allowed.includes(to);
  }

  /**
   * Transitions to `next` if permitted by the transition table from the current phase.
   * Returns false without mutating state or running cleanups if disallowed.
   */
  transition(next: S): boolean {
    if (!this.canTransitionTo(next.phase)) {
      return false;
    }
    const previous = this.current;
    this.current = next;
    this.runCleanups();
    if (this.onTransition) {
      this.onTransition(previous, next);
    }
    return true;
  }

  /**
   * Guarded transition requiring the current phase to match `expected` (single phase or list)
   * AND the edge `current -> next.phase` to be permitted by the transition table.
   */
  transitionFrom(expected: S['phase'] | ReadonlyArray<S['phase']>, next: S): boolean {
    const matches = Array.isArray(expected)
      ? expected.includes(this.current.phase)
      : this.current.phase === expected;
    if (!matches) {
      return false;
    }
    return this.transition(next);
  }

  /**
   * Transitions to `next` or throws an Error describing the invalid edge.
   */
  transitionOrThrow(next: S): S {
    const from = this.current.phase;
    if (!this.transition(next)) {
      throw new Error(`Invalid state transition in ${this.name}: ${from} -> ${next.phase}`);
    }
    return next;
  }

  /**
   * Registers a cleanup callback to execute once when leaving the current phase (or on `dispose()`).
   * Returns an unregister function.
   */
  onExit(cleanup: PhaseCleanup): () => void {
    this.cleanups.push(cleanup);
    return () => {
      const idx = this.cleanups.indexOf(cleanup);
      if (idx !== -1) {
        this.cleanups.splice(idx, 1);
      }
    };
  }

  /**
   * Schedules a timeout owned by the current phase; automatically cleared on phase exit or `dispose()`.
   */
  ownTimeout(fn: () => void, ms: number, unref: boolean = false): ReturnType<typeof setTimeout> {
    let unregister: (() => void) | null = null;
    const timer = setTimeout(() => {
      if (unregister) {
        unregister();
        unregister = null;
      }
      fn();
    }, ms);
    if (unref && typeof timer.unref === 'function') {
      timer.unref();
    }
    unregister = this.onExit(() => clearTimeout(timer));
    return timer;
  }

  /**
   * Schedules an interval owned by the current phase; automatically cleared on phase exit or `dispose()`.
   */
  ownInterval(fn: () => void, ms: number, unref: boolean = false): ReturnType<typeof setInterval> {
    const timer = setInterval(fn, ms);
    if (unref && typeof timer.unref === 'function') {
      timer.unref();
    }
    this.onExit(() => clearInterval(timer));
    return timer;
  }

  /**
   * Idempotently clears all timers and exit hooks registered for the current phase.
   */
  dispose(): void {
    this.runCleanups();
  }

  private runCleanups(): void {
    if (!this.cleanups.length) {
      return;
    }
    const pending = this.cleanups;
    this.cleanups = [];
    for (const cleanup of pending) {
      cleanup();
    }
  }
}

const PROCESS_STATE_SYMBOL = Symbol.for('notsobot.retainedProcessState');

function getProcessStateRegistry(): Map<string, unknown> {
  const g = globalThis as Record<symbol, Map<string, unknown> | undefined>;
  let registry = g[PROCESS_STATE_SYMBOL];
  if (!registry) {
    registry = new Map<string, unknown>();
    g[PROCESS_STATE_SYMBOL] = registry;
  }
  return registry;
}

/**
 * Retains module-level live state (Maps, Sets, active session handles, timers) across
 * `.refresh` reloads so refreshed command formatters do not split-brain against in-flight state.
 */
export function retainProcessState<T>(key: string, create: () => T): T {
  const registry = getProcessStateRegistry();
  if (registry.has(key)) {
    return registry.get(key) as T;
  }
  const value = create();
  registry.set(key, value);
  return value;
}

/**
 * Lists all retained process-state keys in sorted order for diagnostics and inspection.
 */
export function listRetainedProcessStateKeys(): Array<string> {
  return Array.from(getProcessStateRegistry().keys()).sort();
}
