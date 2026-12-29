import { expect, it } from 'vitest';
import { createManualClock } from '../../src/adapters/manual-clock';
import { createRideDashboards } from '../../src/application/ride/ride-dashboards';
import { createTrainerCoordinator } from '../../src/application/ride/trainer-coordinator';
import { createRouteSection, indexRoute } from '../../src/domain/route/route';

const route = indexRoute([
  { latitudeDeg: 0, longitudeDeg: 0, elevationM: 10 },
  { latitudeDeg: 0, longitudeDeg: 0.002, elevationM: 10 },
]);
if (!route.ok) throw new Error(route.error.code);
const selected = createRouteSection(route.value, 20, 120);
if (!selected.ok) throw new Error(selected.error.code);
const section = selected.value;

it('keeps workout time, simulated distance and planned power separate in uncontrolled mode', () => {
  const clock = createManualClock();
  let selectedPowerW = 0;
  const ride = createRideDashboards({
    name: 'Short workout', section, blocks: [{ durationMs: 1_000, targetW: 200 }, { durationMs: 1_000, targetW: 250 }],
  }, clock, () => ({ selectedPowerW, cadenceRpm: 0, heartRateBpm: null }));
  expect(ride.snapshot()).toMatchObject({ distanceM: 0, sectionDistanceM: 0, targetW: 200, confirmedMode: 'uncontrolled' });
  clock.advanceBy(1_000);
  expect(ride.tick()).toMatchObject({ distanceM: 0, sectionDistanceM: 0, targetW: 250,
    session: { activeElapsedMs: 1_000, workout: { elapsedMs: 1_000 } } });

  selectedPowerW = 185;
  clock.advanceBy(1_000);
  const completed = ride.tick();
  expect(completed).toMatchObject({ targetW: null, session: { phase: 'active', workout: { elapsedMs: 2_000, status: 'complete' } } });
  expect(completed.distanceM).toBeGreaterThan(0);
  clock.advanceBy(500);
  const free = ride.tick();
  expect(free.distanceM).toBeGreaterThan(completed.distanceM);
  expect(free.sectionDistanceM).toBeCloseTo(free.distanceM);
  expect(free.session).toMatchObject({ activeElapsedMs: 2_500, workout: { elapsedMs: 2_000 } });

  ride.end();
  expect(ride.getRecordedActivity()?.samples.map(row => [row.selectedPowerW, row.plannedTargetW])).toEqual([
    [0, 200], [0, 250], [185, null], [185, null], [185, null],
  ]);
});

it('releases acknowledged ERG at the workout boundary, and missing power freezes distance', () => {
  const clock = createManualClock();
  const trainer = createTrainerCoordinator({
    sendCommand(commandId) {
      trainer.handle({ type: 'command-reply', commandId, atMs: clock.nowMs(), outcome: 'acknowledged' });
    },
  }, clock, { powerW: [0, 500] }, 500, 'test-ride');
  let selectedPowerW: number | null = 185;
  const ride = createRideDashboards({
    name: 'One interval', section, blocks: [{ durationMs: 1_000, targetW: 200 }], mode: 'erg',
  }, clock, () => ({ selectedPowerW, cadenceRpm: 80, heartRateBpm: null }), trainer);
  expect(ride.snapshot()).toMatchObject({ targetW: 200, confirmedMode: 'erg' });
  clock.advanceBy(1_000);
  const complete = ride.tick();
  expect(complete).toMatchObject({ targetW: null, confirmedMode: 'uncontrolled' });
  selectedPowerW = null;
  clock.advanceBy(1_000);
  expect(ride.tick()).toMatchObject({ distanceM: complete.distanceM, speedMps: null, readings: { selectedPowerW: null },
    session: { activeElapsedMs: 2_000, phase: 'active' } });
});

it('opens a free ride without a workout and records route positions from the selected start', () => {
  const clock = createManualClock();
  const ride = createRideDashboards({ name: 'Selected course', section, blocks: null }, clock,
    () => ({ selectedPowerW: 185, cadenceRpm: null, heartRateBpm: null }));
  expect(ride.snapshot()).toMatchObject({ targetW: null, session: { workout: null } });
  clock.advanceBy(500);
  expect(ride.end().distanceM).toBeGreaterThan(0);
  const samples = ride.getRecordedActivity()?.samples;
  expect(samples?.[0].routePosition?.longitudeDeg).toBeCloseTo(0.002 * 20 / section.route.lengthM);
  expect(samples?.[1].routePosition?.cumulativeDistanceM).toBeGreaterThan(0);
});
