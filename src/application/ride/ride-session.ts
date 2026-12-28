import type { Clock } from '../ports/clock';
import { prepareRideSession, transitionRideSession } from '../../domain/session/ride-session';
import type { RideSession, RideSessionEvent } from '../../domain/session/ride-session';

export interface RideSample {
  /** Observation time in the same monotonic clock as the ride. */
  readonly observedAtMs: number;
  readonly selectedPowerW: number | null;
  readonly cadenceRpm: number | null;
  readonly heartRateBpm: number | null;
  readonly plannedTargetW: number | null;
}

export interface RecordedRideSample extends RideSample {
  readonly activeOffsetMs: number;
  readonly wallOffsetMs: number;
}

export interface RecordedActivity {
  /** Monotonic times. Offsets in samples are relative to this ride's start. */
  readonly startedAtMs: number;
  readonly endedAtMs: number;
  readonly activeDurationMs: number;
  readonly samples: readonly RecordedRideSample[];
}

export interface RideSessionController {
  dispatch(event: RideSessionEvent): RideSession;
  recordSample(sample: RideSample): void;
  getRecordedActivity(): RecordedActivity | null;
}

export function createRideSessionController(
  clock: Clock,
  workoutDurationMs: number | null,
): RideSessionController {
  let session = prepareRideSession(workoutDurationMs);
  let lastEventMs = clock.nowMs();
  let startedAtMs: number | null = null;
  let recordedActivity: RecordedActivity | null = null;
  const samples: RecordedRideSample[] = [];

  function dispatch(event: RideSessionEvent): RideSession {
    const nowMs = clock.nowMs();
    const next = transitionRideSession(session, event, nowMs - lastEventMs);
    if (session.phase === 'preparing' && next.phase === 'active') {
      startedAtMs = nowMs;
    }
    if (session.phase !== 'finalizing' && next.phase === 'finalizing' && startedAtMs !== null) {
      recordedActivity = { startedAtMs, endedAtMs: nowMs, activeDurationMs: next.activeElapsedMs, samples };
    }
    lastEventMs = nowMs;
    session = next;
    return session;
  }

  return {
    dispatch,
    recordSample(sample) {
      if (session.phase !== 'active' || startedAtMs === null) return;

      dispatch({ type: 'tick' });
      samples.push({
        ...sample,
        activeOffsetMs: session.activeElapsedMs,
        wallOffsetMs: lastEventMs - startedAtMs,
      });
    },
    getRecordedActivity: () => recordedActivity,
  };
}
