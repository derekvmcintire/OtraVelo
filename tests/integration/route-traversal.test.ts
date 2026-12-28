import { expect, it } from 'vitest';
import { decodeFitActivity } from '../../src/adapters/fit/decode-fit-activity';
import { encodeFitActivity } from '../../src/adapters/fit/encode-fit-activity';
import { createManualClock } from '../../src/adapters/manual-clock';
import { createRideSessionController } from '../../src/application/ride/ride-session';
import { getDefaultCourse } from '../../src/domain/route/default-course';
import { createRouteCursor } from '../../src/domain/route/route-cursor';
import { createRouteSection, sampleRoute } from '../../src/domain/route/route';

const { route } = getDefaultCourse();

function cursor(startM: number, endM: number) {
  const section = createRouteSection(route, startM, endM);
  if (!section.ok) throw new Error(section.error.code);
  return createRouteCursor(section.value);
}

it('reverses at a cropped endpoint, preserves multiple traversals and flips the grade', () => {
  const rider = cursor(10, 30);
  const start = rider.current();
  expect(start.latitudeDeg).toBe(sampleRoute(route, 10)?.latitudeDeg);
  const before = rider.advance(19);
  expect(rider.advance(1).direction).toBe('reverse');
  const after = rider.advance(1);
  expect(after.latitudeDeg).toBe(before.latitudeDeg);
  expect(after.gradeRatio).toBe(-(before.gradeRatio!));
  const afterThreeTurns = rider.advance(100);
  expect(afterThreeTurns).toMatchObject({
    direction: 'forward', cumulativeDistanceM: 121, latitudeDeg: sampleRoute(route, 11)?.latitudeDeg,
  });
  expect(() => rider.advance(-1)).toThrow(RangeError);
  expect(rider.current().cumulativeDistanceM).toBe(121);
});

it('wraps complete laps and rides across the small closing gap of a cropped loop', () => {
  const loop = cursor(0, route.lengthM);
  const start = loop.current();
  expect(loop.advance(route.lengthM * 2)).toEqual({ ...start, cumulativeDistanceM: route.lengthM * 2 });
  const crop = cursor(0, route.lengthM - 5);
  const end = crop.advance(route.lengthM - 5);
  const halfway = crop.advance(2.5);
  expect(halfway.longitudeDeg).toBeCloseTo(end.longitudeDeg / 2, 8);
  const nextLap = crop.advance(3.5);
  expect(nextLap.direction).toBe('forward');
  expect(nextLap.latitudeDeg).toBeCloseTo(sampleRoute(route, 1)!.latitudeDeg, 8);
});

it('exports reverse travel with rising distance, while the workout can finish at rest', async () => {
  const clock = createManualClock();
  const ride = createRideSessionController(clock, 3_000);
  const rider = cursor(10, 30);
  ride.dispatch({ type: 'start' });
  for (const deltaM of [0, 19, 2, 0, 3]) {
    ride.recordSample({ routePosition: rider.advance(deltaM), selectedPowerW: 0, plannedTargetW: null,
      observedAtMs: clock.nowMs(), cadenceRpm: null, heartRateBpm: null });
    clock.advanceBy(1_000);
  }
  const state = ride.dispatch({ type: 'end' });
  expect(state).toMatchObject({ activeElapsedMs: 5_000, workout: { elapsedMs: 3_000, status: 'complete' } });
  const encoded = encodeFitActivity(ride.getRecordedActivity()!);
  if (!encoded.ok) throw new Error(encoded.error.code);
  const decoded = await decodeFitActivity(encoded.value);
  if (!decoded.ok) throw new Error(decoded.error.code);
  const records = decoded.value.records;
  expect(records.map(r => r.distanceM)).toEqual([0, 19, 21, 21, 24]);
  for (const [i, offsetM] of [10, 29, 29, 29, 26].entries()) {
    const expected = sampleRoute(route, offsetM)!;
    expect(records[i].position?.latitudeDeg).toBeCloseTo(expected.latitudeDeg, 7);
    expect(records[i].position?.longitudeDeg).toBeCloseTo(expected.longitudeDeg, 7);
    expect(records[i].elevationM).toBeCloseTo(expected.elevationM!, 0);
  }
});
