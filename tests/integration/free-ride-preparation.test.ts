import { expect, it } from 'vitest';
import { createManualClock } from '../../src/adapters/manual-clock';
import { prepareFreeRide } from '../../src/application/ride/free-ride-preparation';
import { createRideSessionController } from '../../src/application/ride/ride-session';
import { createTrainerCoordinator } from '../../src/application/ride/trainer-coordinator';
import type { TrainerTarget } from '../../src/application/ports/trainer-control';
import { stepVirtualSpeed } from '../../src/domain/physics/virtual-speed';
import { indexRoute } from '../../src/domain/route/route';

function makeRoute(elevationsM: readonly (number | null)[]) {
  const result = indexRoute(elevationsM.map((elevationM, index) => ({
    latitudeDeg: 0, longitudeDeg: 0.001 * index, elevationM,
  })));
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

it('requests half the grade through the trainer coordinator while simulating the full grade on a ride without a workout', () => {
  const distanceM = makeRoute([0, 0]).lengthM;
  const course = makeRoute([0, distanceM * 0.1]);
  expect(prepareFreeRide(course, 0, course.lengthM, 200)).toMatchObject({
    value: { simulationGradeRatio: expect.closeTo(0.1), trainerTarget: { gradeRatio: expect.closeTo(0.2) } },
  });
  const prepared = prepareFreeRide(course, 0, course.lengthM, 50);
  if (!prepared.ok) throw new Error(prepared.error.code);
  const { simulationGradeRatio, trainerTarget } = prepared.value;
  if (simulationGradeRatio === null || !trainerTarget) throw new Error('Missing starting grade');
  expect(simulationGradeRatio).toBeCloseTo(0.10);
  expect(prepared.value.elevationGainM).toBeCloseTo(distanceM * 0.1);

  const sent: TrainerTarget[] = [];
  const clock = createManualClock();
  const trainer = createTrainerCoordinator({ sendCommand: (_, target) => { sent.push(target); } },
    clock, { gradeRatio: [-0.1, 0.1] }, 500, 'free-ride');
  const ride = createRideSessionController(clock, null, trainer);
  expect(ride.dispatch({ type: 'start' }).workout).toBeNull();
  expect(trainer.request(trainerTarget)).toEqual({ ok: true });
  expect(sent).toHaveLength(1);
  expect(sent[0]).toEqual({ mode: 'terrain', gradeRatio: expect.closeTo(0.05) });

  const physics = { durationMs: 1000, speedMps: 5, measuredPowerW: 200,
    riderMassKg: 72, bikeMassKg: 8, bikeType: 'road' } as const;
  const motion = stepVirtualSpeed({ ...physics, gradeRatio: simulationGradeRatio });
  expect(motion).toEqual(stepVirtualSpeed({ ...physics, gradeRatio: 0.10 }));
  expect(motion).not.toEqual(stepVirtualSpeed({ ...physics, gradeRatio: trainerTarget.gradeRatio }));
});

it('uses only elevation inside the trim and sums climbs across a descent', () => {
  const route = makeRoute([0, 20, 10, 30]);
  const prepared = prepareFreeRide(route, route.points[1].distanceM / 2,
    (route.points[2].distanceM + route.lengthM) / 2, 0);
  expect(prepared).toMatchObject({ value: { elevationGainM: expect.closeTo(20),
    trainerTarget: { mode: 'terrain', gradeRatio: 0 }, section: { isClosed: false } } });
});

it('leaves gain and grade unknown where elevation is missing and rejects invalid selections', () => {
  const route = makeRoute([0, null, 20]);
  expect(prepareFreeRide(route, 0, route.lengthM, 50)).toMatchObject({
    value: { elevationGainM: null, simulationGradeRatio: null, trainerTarget: null },
  });
  expect(prepareFreeRide(route, 10, 5, 50)).toMatchObject({ error: { code: 'invalid-route-section' } });
  expect(prepareFreeRide(route, 0, route.lengthM, 201)).toMatchObject({ error: { code: 'invalid-terrain-difficulty' } });
});
