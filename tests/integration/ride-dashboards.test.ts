import { expect, it } from 'vitest';
import { createManualClock } from '../../src/adapters/manual-clock';
import { createRideDashboards } from '../../src/application/ride/ride-dashboards';
import { createTrainerCoordinator } from '../../src/application/ride/trainer-coordinator';
import { getDefaultCourse } from '../../src/domain/route/default-course';
import { createRouteSection, indexRoute, sampleRoute } from '../../src/domain/route/route';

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

it('uses only the current target after a pause and delayed tick, releasing at completion', () => {
  const clock = createManualClock();
  const commands: number[] = [];
  const trainer = createTrainerCoordinator({ sendCommand(commandId, target) {
    commands.push(target.mode === 'erg' ? target.powerW : 0);
    trainer.handle({ type: 'command-reply', commandId, atMs: clock.nowMs(), outcome: 'acknowledged' });
  } }, clock, { powerW: [0, 500] }, 1000, 'delayed');
  const ride = createRideDashboards({ name: 'Supported', mode: 'erg', section: null,
    blocks: [{ durationMs: 30000, targetW: 120 }, { durationMs: 500, targetW: 330 }, { durationMs: 90000, targetW: 150 }] },
  clock, () => ({ selectedPowerW: 185, cadenceRpm: null, heartRateBpm: null }), trainer);
  clock.advanceBy(29999);
  ride.togglePause();
  clock.advanceBy(10000);
  expect(ride.tick().session.activeElapsedMs).toBe(29999);
  expect(ride.togglePause().targetW).toBe(120);
  clock.advanceBy(501);
  expect(ride.tick().targetW).toBe(150);
  clock.advanceBy(89999);
  expect(ride.tick().targetW).toBe(150);
  clock.advanceBy(1);
  expect(ride.tick().confirmedMode).toBe('uncontrolled');
  expect(commands).toEqual([120, 0, 120, 150, 0]);
});

it('runs the minimum interval at the exact boundary between half and one-and-a-half minute efforts', () => {
  const clock = createManualClock();
  const blocks = [0.5 * 60000, 500, 1.5 * 60000].map((durationMs, i) => ({ durationMs, targetW: [120, 330, 150][i] }));
  const ride = createRideDashboards({ name: 'Boundary', section: null, blocks }, clock,
    () => ({ selectedPowerW: 185, cadenceRpm: null, heartRateBpm: null }));
  for (const block of blocks) {
    clock.advanceBy(block.durationMs - 1);
    expect(ride.tick().targetW).toBe(block.targetW);
    clock.advanceBy(1);
    expect(ride.tick().targetW).not.toBe(block.targetW);
  }
  expect(ride.snapshot().session.workout?.status).toBe('complete');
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

it('exposes the live GPS position through a trimmed reversal and a closed lap', () => {
  const cropped = createRouteSection(section.route, 20, 20.5);
  const loop = indexRoute(getDefaultCourse().route.points.map(point => ({
    latitudeDeg: point.latitudeDeg / 1_000, longitudeDeg: point.longitudeDeg / 1_000, elevationM: null,
  })));
  if (!cropped.ok || !loop.ok) throw new Error('Invalid synthetic course');
  const closed = createRouteSection(loop.value, 0, loop.value.lengthM);
  if (!closed.ok) throw new Error(closed.error.code);
  const clock = createManualClock();
  const read = () => ({ selectedPowerW: 185, cadenceRpm: null, heartRateBpm: null });
  const openRide = createRideDashboards({ name: 'Trimmed', section: cropped.value, blocks: null }, clock, read);
  const loopRide = createRideDashboards({ name: 'Loop', section: closed.value, blocks: null }, clock, read);
  expect(openRide.snapshot().routePosition?.longitudeDeg).toBeCloseTo(sampleRoute(section.route, 20)!.longitudeDeg, 10);
  clock.advanceBy(1_000);
  const turning = openRide.tick();
  expect(turning.routePosition?.direction).toBe('reverse');
  const reverseOffsetM = 2 * cropped.value.lengthM - turning.distanceM;
  expect(turning.routePosition?.longitudeDeg).toBeCloseTo(sampleRoute(section.route, 20 + reverseOffsetM)!.longitudeDeg, 10);
  const lapping = loopRide.tick();
  expect(lapping.distanceM).toBeGreaterThan(closed.value.lengthM);
  const wrapped = sampleRoute(loop.value, lapping.distanceM % closed.value.lengthM)!;
  expect(lapping.routePosition?.latitudeDeg).toBeCloseTo(wrapped.latitudeDeg, 10);
  expect(lapping.routePosition?.longitudeDeg).toBeCloseTo(wrapped.longitudeDeg, 10);
});

it('shares adjustments across modes and releases control during a manual pause', () => {
  const clock = createManualClock();
  const trainer = createTrainerCoordinator({
    sendCommand(commandId) {
      trainer.handle({ type: 'command-reply', commandId, atMs: clock.nowMs(), outcome: 'acknowledged' });
    },
  }, clock, { powerW: [0, 500], gradeRatio: [-0.1, 0.1], resistancePct: [0, 100] }, 500, 'controlled-ride');
  const slope = indexRoute([
    { latitudeDeg: 0, longitudeDeg: 0, elevationM: 10 },
    { latitudeDeg: 0, longitudeDeg: 0.002, elevationM: 20 },
  ]);
  if (!slope.ok) throw new Error(slope.error.code);
  const climb = createRouteSection(slope.value, 20, 120);
  if (!climb.ok) throw new Error(climb.error.code);
  const ride = createRideDashboards({
    name: 'Controlled workout', section: climb.value, blocks: [{ durationMs: 2_000, targetW: 200 }],
    mode: 'erg', difficultyPct: 50,
  }, clock, () => ({ selectedPowerW: 185, cadenceRpm: 0, heartRateBpm: null }), trainer);

  const warmup = ride.adjust(1);
  expect(warmup).toMatchObject({ targetW: 210, blocks: [{ durationMs: 2_000, targetW: 210 }],
    adjustment: { kind: 'intensity', valuePct: 105 }, readings: { selectedPowerW: 185 } });
  expect(trainer.state().acknowledged).toEqual({ mode: 'erg', powerW: 210 });

  const terrain = ride.selectMode('terrain');
  expect(terrain.adjustment).toEqual({ kind: 'difficulty', valuePct: 50 });
  const easier = ride.adjust(-1);
  expect(easier).toMatchObject({ gradeRatio: terrain.gradeRatio, adjustment: { kind: 'difficulty', valuePct: 45 } });
  expect(trainer.state().acknowledged).toEqual({ mode: 'terrain', gradeRatio: terrain.gradeRatio! * 0.45 });

  ride.selectMode('manual');
  expect(ride.adjust(-1).adjustment?.valuePct).toBe(0);
  ride.adjust(1);
  expect(trainer.state().acknowledged).toEqual({ mode: 'manual', resistancePct: 5 });
  expect(ride.selectMode('terrain').adjustment?.valuePct).toBe(45);
  expect(ride.selectMode('erg').targetW).toBe(210);

  clock.advanceBy(700);
  const paused = ride.togglePause();
  expect(paused).toMatchObject({ confirmedMode: 'uncontrolled', targetW: null, session: { phase: 'paused', activeElapsedMs: 700 } });
  clock.advanceBy(3_000);
  expect(ride.tick()).toEqual(paused);
  ride.selectMode('manual');
  expect(trainer.state().acknowledged).toEqual({ mode: 'uncontrolled' });
  expect(ride.togglePause()).toMatchObject({ confirmedMode: 'manual', adjustment: { kind: 'resistance', valuePct: 5 } });

  clock.advanceBy(1_300);
  expect(ride.tick()).toMatchObject({ confirmedMode: 'manual', targetW: null, session: { activeElapsedMs: 2_000 } });
  expect(ride.selectMode('erg').selectedMode).toBe('manual');
  ride.togglePause();
  expect(ride.end()).toMatchObject({ confirmedMode: 'uncontrolled', session: { phase: 'finalizing' } });
  expect(ride.getRecordedActivity()).toMatchObject({ activeDurationMs: 2_000 });
});

it('offers workout intensity with a power meter only and excludes unavailable trainer modes', () => {
  const ride = createRideDashboards({
    name: 'Power only', section, blocks: [{ durationMs: 1_000, targetW: 100 }], mode: 'manual',
  }, createManualClock(), () => ({ selectedPowerW: 125, cadenceRpm: null, heartRateBpm: null }));
  expect(ride.selectMode('manual')).toMatchObject({ availableModes: ['uncontrolled'], selectedMode: 'uncontrolled' });
  expect(ride.adjust(-1)).toMatchObject({ targetW: 95, adjustment: { kind: 'intensity', valuePct: 95 } });
});

it('changes only the remaining workout and keeps chart, trainer and recorded targets aligned', () => {
  const clock = createManualClock();
  const trainer = createTrainerCoordinator({ sendCommand(commandId) {
    trainer.handle({ type: 'command-reply', commandId, atMs: clock.nowMs(), outcome: 'acknowledged' });
  } }, clock, { powerW: [0, 500] }, 500, 'intensity');
  const blocks = [150, 200, 0, null].map(targetW => ({ durationMs: 2000, targetW }));
  const ride = createRideDashboards({ name: 'Intensity', section: null, blocks, mode: 'erg' }, clock,
    () => ({ selectedPowerW: 185, cadenceRpm: null, heartRateBpm: null }), trainer);
  clock.advanceBy(2000);
  expect(ride.tick().targetW).toBe(200);
  clock.advanceBy(1000);
  const adjusted = ride.adjust(1);
  expect(adjusted.targetW).toBe(210);
  expect(trainer.state().requested).toEqual({ mode: 'erg', powerW: 210 });
  expect(adjusted.blocks).toEqual([blocks[0], { durationMs: 1000, targetW: 200 },
    { durationMs: 1000, targetW: 210 }, blocks[2], blocks[3]]);
  clock.advanceBy(500);
  ride.togglePause();
  clock.advanceBy(5000);
  ride.adjust(1);
  const reset = ride.adjust(-1);
  expect(reset.session.activeElapsedMs).toBe(3500);
  const original = ride.adjust(-1);
  expect(original.blocks).toEqual([blocks[0], { durationMs: 1000, targetW: 200 },
    { durationMs: 500, targetW: 210 }, { durationMs: 500, targetW: 200 }, blocks[2], blocks[3]]);
  expect(original.session.workout?.durationMs).toBe(8000);
  expect(ride.togglePause().targetW).toBe(200);
  clock.advanceBy(500);
  expect(ride.tick().targetW).toBe(0);
  clock.advanceBy(2000);
  expect(ride.tick().targetW).toBeNull();
  ride.end();
  const samples = ride.getRecordedActivity()!.samples;
  expect(samples.map(s => s.plannedTargetW)).toEqual([150, 200, 210, 210, 200, 0, null, null]);
  expect(samples[2].activeOffsetMs).toBe(3000);
  expect(samples.every(s => s.selectedPowerW === 185)).toBe(true);
  expect(blocks.map(b => b.targetW)).toEqual([150, 200, 0, null]);
});

it.each([0.04, -0.03])('scales only trainer feel on a %s slope and releases beyond trainer limits', gradeRatio => {
  const slope = routeForGrade(gradeRatio);
  const climb = createRouteSection(slope, 0, slope.lengthM);
  if (!climb.ok) throw new Error(climb.error.code);
  const plan = { name: 'Slope', section: climb.value, blocks: null, mode: 'terrain' } as const;
  const read = () => ({ selectedPowerW: 200, cadenceRpm: null, heartRateBpm: null });
  const clock = createManualClock();
  const issued: number[] = [];
  function start(limit: number, difficultyPct?: number, terrainPct?: number) {
    const trainer = createTrainerCoordinator({ sendCommand(commandId, target) {
      if (target.mode === 'terrain') issued.push(target.gradeRatio);
      trainer.handle({ type: 'command-reply', commandId, atMs: clock.nowMs(), outcome: 'acknowledged' });
    } }, clock, { gradeRatio: [-limit, limit] }, 500, 'terrain');
    return createRideDashboards({ ...plan, difficultyPct, terrainPct }, clock, read, trainer);
  }
  const normal = start(.1);
  expect(issued.at(-1)).toBeCloseTo(gradeRatio);
  const flat = start(.1, 0);
  expect(issued.at(-1)).toBeCloseTo(0);
  const amplified = start(.1, 195);
  expect(amplified.adjust(1).terrainGradeUnconfirmed).toBe(false);
  expect(amplified.adjust(1).adjustment?.valuePct).toBe(200);
  expect(issued.at(-1)).toBeCloseTo(gradeRatio * 2);
  clock.advanceBy(500);
  const { speedMps, distanceM } = normal.tick();
  for (const ride of [flat, amplified]) {
    expect(ride.tick()).toMatchObject({ speedMps, distanceM, gradeRatio: expect.closeTo(gradeRatio) });
  }
  const steeper = start(.2, 50, 200);
  expect(issued.at(-1)).toBeCloseTo(gradeRatio);
  const doubled = start(.2, 100, 200);
  expect(issued.at(-1)).toBeCloseTo(gradeRatio * 2);
  start(.2, 200, 200);
  expect(issued.at(-1)).toBeCloseTo(gradeRatio * 4);
  const virtualFlat = start(.2, 100, 0);
  expect(issued.at(-1)).toBeCloseTo(0);
  const baseline = start(.2);
  clock.advanceBy(500);
  const base = baseline.tick();
  const steep = steeper.tick();
  expect(steep.gradeRatio).toBeCloseTo(gradeRatio * 2);
  expect(doubled.tick().distanceM).toBe(steep.distanceM);
  expect(virtualFlat.tick().gradeRatio).toBeCloseTo(0);
  expect((steep.distanceM - base.distanceM) * gradeRatio).toBeLessThan(0);
  issued.length = 0;
  const limited = start(Math.abs(gradeRatio) * 1.02);
  expect(limited.adjust(1)).toMatchObject({ terrainGradeUnconfirmed: true, confirmedMode: 'uncontrolled' });
  expect(issued).toHaveLength(1);
  expect(limited.adjust(-1)).toMatchObject({ terrainGradeUnconfirmed: false, confirmedMode: 'terrain' });
});

function routeForGrade(gradeRatio: number) {
  return { ...section.route, points: section.route.points.map(point => ({
    ...point, elevationM: point.distanceM * gradeRatio,
  })) };
}

it('starts uncontrolled without a grade, trainer or supported workout mode', () => {
  const clock = createManualClock();
  const trainer = createTrainerCoordinator({ sendCommand() { throw new Error('Unexpected command'); } },
    clock, { gradeRatio: [-0.1, 0.1] }, 500, 'fallback');
  const flat = indexRoute(section.route.points.map(point => ({ ...point, elevationM: null })));
  if (!flat.ok) throw new Error(flat.error.code);
  const unknown = createRouteSection(flat.value, 20, 120);
  if (!unknown.ok) throw new Error(unknown.error.code);
  const read = () => ({ selectedPowerW: 150, cadenceRpm: null, heartRateBpm: null });
  const plan = { name: 'Ride', blocks: [{ durationMs: 10000, targetW: 180 }], section, mode: 'erg' } as const;
  for (const ride of [createRideDashboards(plan, clock, read), createRideDashboards(plan, clock, read, trainer),
    createRideDashboards({ ...plan, section: unknown.value, mode: 'terrain' }, clock, read, trainer)]) {
    expect(ride.snapshot()).toMatchObject({ selectedMode: 'uncontrolled', confirmedMode: 'uncontrolled', targetW: 180 });
  }
});
