import { expect, it } from 'vitest';
import { bikePhysicsPresets, stepVirtualSpeed } from '../../../../src/domain/physics/virtual-speed';
import type { VirtualSpeedInput } from '../../../../src/domain/physics/virtual-speed';

const roadStep: VirtualSpeedInput = {
  speedMps: 8,
  durationMs: 1_000,
  measuredPowerW: 200,
  gradeRatio: 0,
  riderMassKg: 75,
  bikeMassKg: 8,
  bikeType: 'road',
};

function step(overrides: Partial<VirtualSpeedInput> = {}): { speedMps: number; distanceM: number } {
  const result = stepVirtualSpeed({ ...roadStep, ...overrides });
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

// Independently solved reference cases from the Virtual motion section of the domain model.
it.each([
  ['flat', {}, 8.094785873, 8.047392936],
  ['climb', { gradeRatio: 0.06 }, 7.548584031, 7.774292015],
  ['descent', { gradeRatio: -0.06 }, 8.642268526, 8.321134263],
  ['flat coast', { measuredPowerW: 0 }, 7.816494753, 7.908247377],
  ['downhill coast from rest', { speedMps: 0, measuredPowerW: 0, gradeRatio: -0.06 }, 0.547478747, 0.273739374],
  ['powered uphill start', { speedMps: 0, gradeRatio: 0.06 }, 1.245887418, 0.622943709],
  ['heavier bike on a climb', { bikeMassKg: 18, gradeRatio: 0.06 }, 7.530964414, 7.765482207],
  ['time trial bike on flat', { bikeType: 'tt' }, 8.126554652, 8.063277326],
] satisfies [string, Partial<VirtualSpeedInput>, number, number][])(
  'matches the %s reference', (_name, overrides, expectedSpeedMps, expectedDistanceM) => {
    const { speedMps, distanceM } = step(overrides);
    expect(speedMps).toBeCloseTo(expectedSpeedMps, 8);
    expect(distanceM).toBeCloseTo(expectedDistanceM, 8);
  },
);

it('stops near rest without reversing and can start with very low power', () => {
  expect(step({ speedMps: 1e-10, measuredPowerW: 0 })).toEqual({ speedMps: 0, distanceM: 5e-11 });
  expect(step({ speedMps: 0, measuredPowerW: 0, gradeRatio: 0.06 })).toEqual({ speedMps: 0, distanceM: 0 });
  const launch = step({ speedMps: 0, measuredPowerW: 0.0001, durationMs: 10 });
  expect(launch.speedMps).toBeGreaterThan(0);
  expect(launch.speedMps).toBeLessThan(0.001);
  expect(launch.distanceM).toBeCloseTo(launch.speedMps * 0.005, 12);
});

it('applies each preset to the same power and masses', () => {
  expect(Object.keys(bikePhysicsPresets).sort()).toEqual(['fat', 'gravel', 'mountain', 'road', 'track', 'tt']);
  const bikeTypes = ['fat', 'mountain', 'gravel', 'road', 'track', 'tt'] as const;
  const speeds = bikeTypes.map(bikeType => step({ bikeType }).speedMps);
  expect(speeds).toEqual([...new Set(speeds)].sort((left, right) => left - right));
});

it('keeps missing measured power distinct from a real zero-watt coast', () => {
  expect(stepVirtualSpeed({ ...roadStep, measuredPowerW: null })).toEqual({
    ok: false, error: { code: 'missing-measured-power' },
  });
  expect(step({ durationMs: 0, measuredPowerW: null })).toEqual({ speedMps: 8, distanceM: 0 });
});

it.each([
  { riderMassKg: 0 },
  { bikeMassKg: -1 },
  { riderMassKg: Infinity },
  { gradeRatio: NaN },
  { measuredPowerW: -1 },
  { measuredPowerW: Infinity },
  { speedMps: -1 },
  { durationMs: -1 },
  { durationMs: 1_001 },
] satisfies Partial<VirtualSpeedInput>[])('rejects invalid physics input %j', overrides => {
  expect(stepVirtualSpeed({ ...roadStep, ...overrides })).toEqual({
    ok: false, error: { code: 'invalid-physics-input' },
  });
});

// Independent steady-state roots and method in docs/virtual-speed-review.md.
it.each([
  [100, 0, 75, 'road', 7.203526],
  [200, 0, 75, 'road', 9.404201],
  [300, 0, 75, 'road', 10.917176],
  [200, .06, 75, 'road', 3.523478],
  [200, -.06, 75, 'road', 17.110903],
  [0, -.06, 75, 'road', 15.327658],
  [200, .06, 85, 'road', 3.186540],
  [200, 0, 85, 'road', 9.337519],
  [200, 0, 75, 'tt', 10.158604],
] as const)('approaches steady speed at %i W, grade %f, rider %i kg, %s', (measuredPowerW, gradeRatio, riderMassKg, bikeType, expectedMps) => {
  let speedMps = 0;
  for (let tick = 0; tick < 1200; tick++) {
    speedMps = step({ speedMps, durationMs: 500, measuredPowerW, gradeRatio, riderMassKg, bikeMassKg: 9, bikeType }).speedMps;
  }
  expect(speedMps).toBeCloseTo(expectedMps, 5);
});

it('uses custom CdA for motion and rejects a nonpositive override', () => {
  expect(step({ dragAreaM2: 0.25 })).toEqual(step({ bikeType: 'tt' }));
  expect(stepVirtualSpeed({ ...roadStep, dragAreaM2: 0 })).toMatchObject({ error: { code: 'invalid-physics-input' } });
});
