import type { RideSession } from '../../domain/session/ride-session';
import type { Clock } from '../ports/clock';
import type { TrainerControlPort, TrainerLimits, TrainerReply, TrainerTarget } from '../ports/trainer-control';

type CommandError = 'command-rejected' | 'confirmation-lost' | 'disconnected';
type RequestError = CommandError | 'command-pending' | 'inactive-ride' | 'no-active-workout' | 'unsupported-target';

interface TrainerState {
  readonly requested: TrainerTarget;
  /** Null when the adapter cannot confirm the trainer's state. */
  readonly acknowledged: TrainerTarget | null;
  readonly pendingId: string | null;
  readonly error: CommandError | null;
}

export interface TrainerCoordinator {
  state(): TrainerState;
  supportsMode(mode: TrainerTarget['mode']): boolean;
  request(target: TrainerTarget): { ok: true } | { ok: false; error: { code: RequestError } };
  releaseControl(): void;
  observeRide(session: RideSession): void;
  handle(event: TrainerReply | { type: 'disconnected' } | { type: 'reconnected'; limits?: TrainerLimits }): void;
}

const release = { mode: 'uncontrolled' } as const;

function within(value: number, range?: readonly [number, number]): boolean {
  return range !== undefined && range.every(Number.isFinite) && Number.isFinite(value)
    && range[0] <= value && value <= range[1];
}

function supported(target: TrainerTarget, limits: TrainerLimits): boolean {
  switch (target.mode) {
    case 'erg': return target.powerW >= 0 && within(target.powerW, limits.powerW);
    case 'terrain': return within(target.gradeRatio, limits.gradeRatio);
    case 'manual': return target.resistancePct >= 0 && target.resistancePct <= 100
      && within(target.resistancePct, limits.resistancePct);
    case 'uncontrolled': return true;
  }
}

/** Start with an explicitly selected, connected simulated trainer at its known baseline. */
export function createTrainerCoordinator(
  port: TrainerControlPort, clock: Clock, initialLimits: TrainerLimits, replyTimeoutMs: number,
  sessionId: string,
): TrainerCoordinator {
  if (!(Number.isFinite(replyTimeoutMs) && replyTimeoutMs > 0) || !sessionId) {
    throw new RangeError('A finite positive reply timeout and unique ride ID are required');
  }
  let state: TrainerState = { requested: release, acknowledged: release, pendingId: null, error: null };
  let session: RideSession | null = null;
  let connected = true;
  let limits = initialLimits;
  let sequence = 0;
  let deadlineMs = 0;
  let releaseAfterReply = false;

  function loseConfirmation(error: CommandError): void {
    state = { requested: state.requested, acknowledged: null, pendingId: null, error };
    releaseAfterReply = false;
  }

  function send(target: TrainerTarget): boolean {
    const pendingId = sessionId + '/' + ++sequence;
    const requested = { ...target };
    state = { ...state, requested, pendingId, error: null };
    deadlineMs = clock.nowMs() + replyTimeoutMs;
    try {
      port.sendCommand(pendingId, requested);
      return true;
    } catch {
      loseConfirmation('confirmation-lost');
      return false;
    }
  }

  function expire(): void {
    if (state.pendingId !== null && clock.nowMs() >= deadlineMs) loseConfirmation('confirmation-lost');
  }

  function releaseIfNeeded(): void {
    if (!connected || state.error === 'disconnected') return;
    if (state.pendingId !== null) {
      releaseAfterReply = state.requested.mode !== 'uncontrolled';
    } else if (state.acknowledged?.mode !== 'uncontrolled') {
      send(release);
    }
  }

  return {
    state: () => { expire(); return state; },
    supportsMode(mode) {
      if (!connected) return mode === 'uncontrolled';
      switch (mode) {
        case 'erg': return limits.powerW !== undefined;
        case 'terrain': return limits.gradeRatio !== undefined;
        case 'manual': return limits.resistancePct !== undefined;
        case 'uncontrolled': return true;
      }
    },
    request(target) {
      expire();
      if (!connected) return { ok: false, error: { code: 'disconnected' } };
      if (state.pendingId !== null) return { ok: false, error: { code: 'command-pending' } };
      if (target.mode !== 'uncontrolled' && session?.phase !== 'active') {
        return { ok: false, error: { code: 'inactive-ride' } };
      }
      if (target.mode === 'erg' && session?.workout?.status !== 'active') {
        return { ok: false, error: { code: 'no-active-workout' } };
      }
      if (!supported(target, limits)) return { ok: false, error: { code: 'unsupported-target' } };
      return send(target) ? { ok: true } : { ok: false, error: { code: 'confirmation-lost' } };
    },
    releaseControl() { expire(); releaseIfNeeded(); },
    observeRide(next) {
      expire();
      const previous = session;
      session = next;
      if (previous?.phase === 'active' && next.phase !== 'active') {
        releaseIfNeeded();
      } else if (previous?.workout?.status === 'active' && next.workout?.status === 'complete') {
        // A pending switch away from ERG may still be rejected. Reconcile its reply first.
        if (state.pendingId === null && (state.acknowledged?.mode === 'erg' ||
          (state.acknowledged === null && state.requested.mode === 'erg'))) releaseIfNeeded();
      }
    },
    handle(event) {
      if (event.type === 'disconnected') {
        connected = false;
        loseConfirmation('disconnected');
      } else if (event.type === 'reconnected') {
        connected = true;
        limits = event.limits ?? limits;
      } else if (event.type === 'command-reply' && event.commandId === state.pendingId) {
        if (event.atMs >= deadlineMs || clock.nowMs() >= deadlineMs) {
          loseConfirmation('confirmation-lost');
          return;
        }
        const acknowledged = event.outcome === 'acknowledged' ? state.requested : state.acknowledged;
        state = { ...state, pendingId: null, acknowledged,
          error: event.outcome === 'rejected' ? event.error.code : null };
        const expiredErg = session?.workout?.status === 'complete' && acknowledged?.mode === 'erg';
        if (releaseAfterReply || (expiredErg && state.requested.mode !== 'uncontrolled')) {
          releaseAfterReply = false;
          releaseIfNeeded();
        }
      }
    },
  };
}
