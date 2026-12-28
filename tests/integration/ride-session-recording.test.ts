import { expect, it } from 'vitest';
import { createFakeDevice } from '../../src/adapters/fake-device';
import { createManualClock } from '../../src/adapters/manual-clock';
import { createRideSessionController } from '../../src/application/ride/ride-session';

it('records selected power separately from the target and finalizes once per ride', () => {
  const clock = createManualClock();
  const fake = createFakeDevice(clock, {
    observations: [
      { type: 'power', atMs: 1_500, powerW: 185 },
      { type: 'power', atMs: 8_000, powerW: 0 },
    ],
    commandReplies: [],
  });
  const ride = createRideSessionController(clock, 5_000);

  clock.advanceBy(1_000);
  ride.dispatch({ type: 'start' });
  clock.advanceBy(1_000);
  for (const observation of fake.drainEvents()) {
    if (observation.type === 'power') {
      ride.recordSample({
        observedAtMs: observation.atMs,
        selectedPowerW: observation.powerW,
        cadenceRpm: 85,
        heartRateBpm: 145,
        plannedTargetW: 200,
      });
    }
  }
  expect(ride.getRecordedActivity()).toBeNull();

  ride.dispatch({ type: 'pause' });
  clock.advanceBy(1_000);
  ride.recordSample({
    observedAtMs: clock.nowMs(), selectedPowerW: 100, cadenceRpm: 70,
    heartRateBpm: null, plannedTargetW: 200,
  });
  ride.dispatch({ type: 'resume' });
  clock.advanceBy(5_000);
  for (const observation of fake.drainEvents()) {
    if (observation.type === 'power') {
      ride.recordSample({
        observedAtMs: observation.atMs,
        selectedPowerW: observation.powerW,
        cadenceRpm: 0,
        heartRateBpm: null,
        plannedTargetW: null,
      });
    }
  }
  ride.dispatch({ type: 'end' });
  const result = ride.getRecordedActivity();

  expect(result).toEqual({
    startedAtMs: 1_000,
    startedAtUtcMs: Date.UTC(2000, 0, 1) + 1_000,
    endedAtMs: 8_000,
    activeDurationMs: 6_000,
    timerEvents: [
      { type: 'start', wallOffsetMs: 0, sampleCount: 0 },
      { type: 'stop', wallOffsetMs: 1_000, sampleCount: 1 },
      { type: 'start', wallOffsetMs: 2_000, sampleCount: 1 },
      { type: 'stop', wallOffsetMs: 7_000, sampleCount: 2 },
    ],
    samples: [
      {
        observedAtMs: 1_500, activeOffsetMs: 1_000, wallOffsetMs: 1_000,
        selectedPowerW: 185, cadenceRpm: 85, heartRateBpm: 145, plannedTargetW: 200,
      },
      {
        observedAtMs: 8_000, activeOffsetMs: 6_000, wallOffsetMs: 7_000,
        selectedPowerW: 0, cadenceRpm: 0, heartRateBpm: null, plannedTargetW: null,
      },
    ],
  });

  clock.advanceBy(1_000);
  ride.recordSample({
    observedAtMs: clock.nowMs(), selectedPowerW: 250, cadenceRpm: null,
    heartRateBpm: null, plannedTargetW: null,
  });
  ride.dispatch({ type: 'end' });
  expect(ride.getRecordedActivity()).toBe(result);
  expect(result?.samples).toHaveLength(2);
  expect(result?.endedAtMs).toBe(8_000);
}, 1000);

it('keeps missing power distinct from a target when ending a paused ride', () => {
  const clock = createManualClock();
  const ride = createRideSessionController(clock, 5_000);

  ride.dispatch({ type: 'end' });
  expect(ride.getRecordedActivity()).toBeNull();
  ride.dispatch({ type: 'start' });
  clock.advanceBy(1_000);
  ride.recordSample({
    observedAtMs: clock.nowMs(), selectedPowerW: null, cadenceRpm: null,
    heartRateBpm: null, plannedTargetW: 200,
  });
  ride.dispatch({ type: 'pause' });
  clock.advanceBy(2_000);
  ride.dispatch({ type: 'end' });
  expect(ride.getRecordedActivity()).toMatchObject({
    startedAtMs: 0,
    endedAtMs: 3_000,
    activeDurationMs: 1_000,
    timerEvents: [
      { type: 'start', wallOffsetMs: 0, sampleCount: 0 },
      { type: 'stop', wallOffsetMs: 1_000, sampleCount: 1 },
    ],
    samples: [{ selectedPowerW: null, plannedTargetW: 200 }],
  });
}, 1000);
