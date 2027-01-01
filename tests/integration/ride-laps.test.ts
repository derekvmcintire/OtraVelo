import { expect, it } from 'vitest';
import { createManualClock } from '../../src/adapters/manual-clock';
import { createRideDashboards } from '../../src/application/ride/ride-dashboards';

it('splits measured efforts on the active clock, ignoring pauses and preserving the final partial lap', () => {
  const clock = createManualClock();
  let powerW: number | null = 100;
  const ride = createRideDashboards({ name: 'Efforts', section: null, blocks: [{ durationMs: 10_000, targetW: 250 }] },
    clock, () => ({ selectedPowerW: powerW, heartRateBpm: null, cadenceRpm: null }));
  clock.advanceBy(1000);
  powerW = 200;
  ride.tick();
  clock.advanceBy(3000);
  powerW = 0;
  const split = ride.markLap();
  expect(split.laps).toEqual({ previous: { number: 1, durationMs: 4000, averagePowerW: 175 },
    current: { number: 2, durationMs: 0, averagePowerW: null } });
  expect(split.session.workout?.elapsedMs).toBe(4000);
  expect(ride.markLap().laps).toEqual(split.laps);
  clock.advanceBy(1000);
  const paused = ride.togglePause();
  expect(paused.laps.current).toMatchObject({ durationMs: 1000, averagePowerW: 0 });
  clock.advanceBy(8000);
  expect(ride.markLap().laps).toEqual(paused.laps);
  powerW = null;
  ride.togglePause();
  clock.advanceBy(2000);
  expect(ride.markLap().laps.previous).toEqual({ number: 2, durationMs: 3000, averagePowerW: 0 });
  clock.advanceBy(1000);
  const ended = ride.end();
  expect(ended.laps).toEqual({ current: null, previous: { number: 3, durationMs: 1000, averagePowerW: null } });
  expect(ended.session.activeElapsedMs).toBe(8000);
  expect(ride.end().laps).toEqual(ended.laps);
  expect(ride.getRecordedActivity()?.activeDurationMs).toBe(8000);
});

it.each([true, false])('saves a single effort with or without a split at the finish (%s)', split => {
  const clock = createManualClock();
  const ride = createRideDashboards({ name: 'One', section: null, blocks: null }, clock,
    () => ({ selectedPowerW: 150, heartRateBpm: null, cadenceRpm: null }));
  clock.advanceBy(1000);
  if (split) ride.markLap();
  ride.end();
  expect(ride.getRecordedActivity()?.lapBreakdown).toEqual({
    version: 1, laps: [{ number: 1, durationMs: 1000, averagePowerW: 150 }],
  });
});
