import { createManualClock } from '../../../src/adapters/manual-clock';
import { createRideSessionController } from '../../../src/application/ride/ride-session';
import type { RecordedActivity } from '../../../src/application/ride/ride-session';

export const recordedRideStartUtcMs = Date.UTC(2026, 0, 2, 3, 4, 5, 250);

export function recordSyntheticRide(endPaused = false): RecordedActivity {
  const clock = createManualClock(recordedRideStartUtcMs - 5_000);
  const ride = createRideSessionController(clock, 2_000);
  clock.advanceBy(5_000);
  ride.dispatch({ type: 'start' });

  clock.advanceBy(1_000);
  ride.recordSample({
    observedAtMs: clock.nowMs() - 800, selectedPowerW: 185, cadenceRpm: 85,
    heartRateBpm: 145, plannedTargetW: 200,
  });
  ride.dispatch({ type: 'pause' });
  clock.advanceBy(2_000);
  if (!endPaused) {
    ride.dispatch({ type: 'resume' });
    ride.recordSample({
      observedAtMs: clock.nowMs(), selectedPowerW: null, cadenceRpm: null,
      heartRateBpm: null, plannedTargetW: 200,
    });
    clock.advanceBy(1_000);
    ride.recordSample({
      observedAtMs: clock.nowMs(), selectedPowerW: 0, cadenceRpm: 0,
      heartRateBpm: null, plannedTargetW: null,
    });
    clock.advanceBy(500);
  }
  ride.dispatch({ type: 'end' });
  const activity = ride.getRecordedActivity();
  if (activity === null) throw new Error('Synthetic ride did not finalize');
  return activity;
}
