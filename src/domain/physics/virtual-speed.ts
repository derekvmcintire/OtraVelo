export const bikePhysicsPresetVersion = 1;

export const bikePhysicsPresets = {
  road: { dragAreaM2: 0.32, rollingResistanceRatio: 0.004 },
  tt: { dragAreaM2: 0.25, rollingResistanceRatio: 0.004 },
  mountain: { dragAreaM2: 0.50, rollingResistanceRatio: 0.010 },
  gravel: { dragAreaM2: 0.40, rollingResistanceRatio: 0.007 },
  track: { dragAreaM2: 0.28, rollingResistanceRatio: 0.003 },
  fat: { dragAreaM2: 0.55, rollingResistanceRatio: 0.015 },
} as const;

export type BikeType = keyof typeof bikePhysicsPresets;

export interface VirtualSpeedInput {
  readonly speedMps: number;
  readonly durationMs: number;
  readonly measuredPowerW: number | null;
  readonly gradeRatio: number;
  readonly riderMassKg: number;
  readonly bikeMassKg: number;
  readonly dragAreaM2?: number;
  readonly bikeType: BikeType;
}

interface VirtualMotion {
  readonly speedMps: number;
  readonly distanceM: number;
}

type VirtualSpeedResult =
  | { readonly ok: true; readonly value: VirtualMotion }
  | { readonly ok: false; readonly error: { readonly code: 'missing-measured-power' | 'invalid-physics-input' } };

const gravityMps2 = 9.80665;
const airDensityKgPerM3 = 1.225;
const drivetrainEfficiencyRatio = 0.97;
export const maxPhysicsStepMs = 1_000;

export function stepVirtualSpeed(input: VirtualSpeedInput): VirtualSpeedResult {
  const { speedMps, durationMs, measuredPowerW, gradeRatio, riderMassKg, bikeMassKg, bikeType } = input;
  const massKg = riderMassKg + bikeMassKg;
  if (!Number.isFinite(speedMps) || speedMps < 0
    || !Number.isFinite(durationMs) || durationMs < 0 || durationMs > maxPhysicsStepMs
    || !Number.isFinite(gradeRatio)
    || !Number.isFinite(massKg) || !(riderMassKg > 0 && bikeMassKg > 0)
    || (input.dragAreaM2 !== undefined && (!Number.isFinite(input.dragAreaM2) || input.dragAreaM2 <= 0))
    || !Object.hasOwn(bikePhysicsPresets, bikeType)
    || (measuredPowerW !== null && (!Number.isFinite(measuredPowerW) || measuredPowerW < 0))) {
    return { ok: false, error: { code: 'invalid-physics-input' } };
  }
  if (durationMs === 0) return { ok: true, value: { speedMps, distanceM: 0 } };
  if (measuredPowerW === null) return { ok: false, error: { code: 'missing-measured-power' } };

  const { rollingResistanceRatio } = bikePhysicsPresets[bikeType];
  const dragAreaM2 = input.dragAreaM2 ?? bikePhysicsPresets[bikeType].dragAreaM2;
  const durationS = durationMs / 1_000;
  const slopeRad = Math.atan(gradeRatio);
  const gradeAndRollingLossMps = durationS * gravityMps2
    * (Math.sin(slopeRad) + rollingResistanceRatio * Math.cos(slopeRad));
  const speedWithoutAirOrPowerMps = speedMps - gradeAndRollingLossMps;
  const powerTermM2PerS2 = durationS * drivetrainEfficiencyRatio * measuredPowerW / massKg;
  const airDragFactorSPerM = durationS * airDensityKgPerM3 * dragAreaM2 / 2 / massKg;
  let lowMps = 0;
  let highMps = Math.max(0, speedWithoutAirOrPowerMps) + Math.sqrt(powerTermM2PerS2);
  if (!Number.isFinite(highMps) || !Number.isFinite(airDragFactorSPerM)) {
    return { ok: false, error: { code: 'invalid-physics-input' } };
  }

  // The no-drag solution bounds the next speed. Multiplying the implicit force
  // balance by the candidate speed lets us compare it without dividing by speed.
  for (let iteration = 0; iteration < 48 && lowMps < highMps; iteration++) {
    const candidateMps = lowMps + (highMps - lowMps) / 2;
    const airDragLossMps = (airDragFactorSPerM * candidateMps) * candidateMps;
    const requiredPowerTermM2PerS2 = (candidateMps - speedWithoutAirOrPowerMps + airDragLossMps) * candidateMps;
    if (requiredPowerTermM2PerS2 < powerTermM2PerS2) lowMps = candidateMps;
    else highMps = candidateMps;
  }

  const nextSpeedMps = lowMps + (highMps - lowMps) / 2;
  const distanceM = durationS * (speedMps / 2 + nextSpeedMps / 2);
  return { ok: true, value: { speedMps: nextSpeedMps, distanceM } };
}
