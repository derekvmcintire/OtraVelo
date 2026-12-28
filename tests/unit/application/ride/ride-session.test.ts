import { expect, it } from 'vitest';
import { createManualClock } from '../../../../src/adapters/manual-clock';
import { createRideSessionController } from '../../../../src/application/ride/ride-session';

it('excludes pauses, completes the workout and records five more active seconds before end', () => {
  const clock = createManualClock();
  const ride = createRideSessionController(clock, 10_000);

  clock.advanceBy(2_000);
  expect(ride.dispatch({ type: 'start' })).toMatchObject({
    phase: 'active', activeElapsedMs: 0, workout: { status: 'active', elapsedMs: 0 },
  });

  clock.advanceBy(4_000);
  expect(ride.dispatch({ type: 'pause' })).toMatchObject({
    phase: 'paused', activeElapsedMs: 4_000, workout: { status: 'active', elapsedMs: 4_000 },
  });
  clock.advanceBy(3_000);
  expect(ride.dispatch({ type: 'resume' })).toMatchObject({
    phase: 'active', activeElapsedMs: 4_000, workout: { status: 'active', elapsedMs: 4_000 },
  });

  clock.advanceBy(5_000);
  expect(ride.dispatch({ type: 'cadence', cadenceRpm: 0 })).toMatchObject({
    phase: 'active', activeElapsedMs: 9_000, workout: { status: 'active', elapsedMs: 9_000 },
  });
  clock.advanceBy(1_000);
  expect(ride.dispatch({ type: 'tick' })).toMatchObject({
    phase: 'active', activeElapsedMs: 10_000, workout: { status: 'complete', elapsedMs: 10_000 },
  });

  clock.advanceBy(5_000);
  const ended = ride.dispatch({ type: 'end' });
  expect(ended).toMatchObject({
    phase: 'finalizing', activeElapsedMs: 15_000, workout: { status: 'complete', elapsedMs: 10_000 },
  });

  clock.advanceBy(1_000);
  expect(ride.dispatch({ type: 'resume' })).toBe(ended);
  expect(ride.dispatch({ type: 'tick' })).toBe(ended);
});

it('ends a paused free ride without counting the pause', () => {
  const clock = createManualClock();
  const ride = createRideSessionController(clock, null);

  ride.dispatch({ type: 'start' });
  clock.advanceBy(1_000);
  ride.dispatch({ type: 'pause' });
  clock.advanceBy(2_000);
  expect(ride.dispatch({ type: 'end' })).toEqual({
    phase: 'finalizing', activeElapsedMs: 1_000, workout: null,
  });
});

it('counts the full time when a clock update crosses the workout boundary', () => {
  const clock = createManualClock();
  const ride = createRideSessionController(clock, 10_000);

  ride.dispatch({ type: 'start' });
  clock.advanceBy(15_000);
  expect(ride.dispatch({ type: 'tick' })).toMatchObject({
    phase: 'active', activeElapsedMs: 15_000, workout: { status: 'complete', elapsedMs: 10_000 },
  });
});
