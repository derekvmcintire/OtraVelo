export type RideSessionEvent =
  | { readonly type: 'start' | 'pause' | 'resume' | 'end' | 'tick' }
  | { readonly type: 'cadence'; readonly cadenceRpm: number | null };

export interface RideSession {
  readonly phase: 'preparing' | 'active' | 'paused' | 'finalizing';
  readonly activeElapsedMs: number;
  readonly workout: {
    readonly durationMs: number;
    readonly elapsedMs: number;
    readonly status: 'pending' | 'active' | 'complete';
  } | null;
}

export function prepareRideSession(workoutDurationMs: number | null): RideSession {
  if (workoutDurationMs !== null
    && (!Number.isFinite(workoutDurationMs) || workoutDurationMs <= 0)) {
    throw new RangeError('Workout duration must be finite and positive');
  }

  return {
    phase: 'preparing',
    activeElapsedMs: 0,
    workout: workoutDurationMs === null
      ? null
      : { durationMs: workoutDurationMs, elapsedMs: 0, status: 'pending' },
  };
}

export function transitionRideSession(
  session: RideSession,
  event: RideSessionEvent,
  elapsedMs: number,
): RideSession {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    throw new RangeError('Elapsed time must be finite and non-negative');
  }

  let phase = session.phase;
  let activeElapsedMs = session.activeElapsedMs;
  let workout = session.workout;

  switch (session.phase) {
    case 'preparing':
      if (event.type === 'start') {
        phase = 'active';
        if (workout) workout = { ...workout, status: 'active' };
      }
      break;
    case 'active':
      // Charge time to the previous phase before applying the event.
      activeElapsedMs += elapsedMs;
      if (workout?.status === 'active') {
        const workoutElapsedMs = Math.min(activeElapsedMs, workout.durationMs);
        workout = {
          ...workout,
          elapsedMs: workoutElapsedMs,
          status: workoutElapsedMs === workout.durationMs ? 'complete' : 'active',
        };
      }
      if (event.type === 'pause') phase = 'paused';
      if (event.type === 'end') phase = 'finalizing';
      break;
    case 'paused':
      if (event.type === 'resume') phase = 'active';
      if (event.type === 'end') phase = 'finalizing';
      break;
    case 'finalizing':
      return session;
  }

  return { phase, activeElapsedMs, workout };
}
