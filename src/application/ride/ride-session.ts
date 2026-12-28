import type { Clock } from '../ports/clock';
import { prepareRideSession, transitionRideSession } from '../../domain/session/ride-session';
import type { RideSession, RideSessionEvent } from '../../domain/session/ride-session';

export interface RideSessionController {
  dispatch(event: RideSessionEvent): RideSession;
}

export function createRideSessionController(
  clock: Clock,
  workoutDurationMs: number | null,
): RideSessionController {
  let session = prepareRideSession(workoutDurationMs);
  let lastEventMs = clock.nowMs();

  return {
    dispatch(event) {
      const nowMs = clock.nowMs();
      session = transitionRideSession(session, event, nowMs - lastEventMs);
      lastEventMs = nowMs;
      return session;
    },
  };
}
