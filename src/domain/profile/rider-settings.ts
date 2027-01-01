import { bikePhysicsPresets } from '../physics/virtual-speed';
import type { BikeType } from '../physics/virtual-speed';

export type ControlMode = 'uncontrolled' | 'erg' | 'terrain' | 'manual';

export interface RiderProfile {
  readonly ftpW: number | null;
  readonly riderMassKg: number;
  readonly bikeMassKg: number;
  readonly dragAreaM2?: number;
  readonly bikeType: BikeType;
  readonly units: 'metric' | 'imperial';
}

export const defaultProfile: RiderProfile = {
  ftpW: null, riderMassKg: 75, bikeMassKg: 9, bikeType: 'road', units: 'metric',
};

export interface PreparationPreferences {
  readonly replay: { readonly scalePct: number; readonly averagingMs: number; readonly mode: ControlMode };
  readonly custom: { readonly scalePct: number; readonly mode: ControlMode };
  readonly free: { readonly difficultyPct: number; readonly mode: Exclude<ControlMode, 'erg'> };
}

export interface RiderSettings {
  readonly profile: RiderProfile;
  readonly preferences: PreparationPreferences;
}

export const maxDifficultyPct = 200;

export function trainerGradeRatio(gradeRatio: number, difficultyPct: number): number {
  return gradeRatio * (difficultyPct / 100);
}

export function validDifficulty(value: unknown): value is number {
  return nonnegative(value) && value <= maxDifficultyPct;
}

export const defaultPreferences: PreparationPreferences = {
  replay: { scalePct: 100, averagingMs: 30_000, mode: 'uncontrolled' },
  custom: { scalePct: 100, mode: 'uncontrolled' },
  free: { difficultyPct: 100, mode: 'uncontrolled' },
};

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function nonnegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function positive(value: unknown): value is number {
  return nonnegative(value) && value > 0;
}

function mode(value: unknown): value is ControlMode {
  return value === 'uncontrolled' || value === 'erg' || value === 'terrain' || value === 'manual';
}

export function validRiderProfile(profile: unknown): profile is RiderProfile {
  if (!object(profile)) return false;
  return (profile.ftpW === null || positive(profile.ftpW))
    && (profile.dragAreaM2 === undefined || positive(profile.dragAreaM2))
    && positive(profile.riderMassKg) && positive(profile.bikeMassKg)
    && typeof profile.bikeType === 'string' && Object.hasOwn(bikePhysicsPresets, profile.bikeType)
    && (profile.units === 'metric' || profile.units === 'imperial');
}

export function validRiderSettings(value: unknown): value is RiderSettings {
  if (!object(value) || !validRiderProfile(value.profile) || !object(value.preferences)) return false;
  const { replay, custom, free } = value.preferences;
  return object(replay) && nonnegative(replay.scalePct) && positive(replay.averagingMs)
    && Number.isSafeInteger(replay.averagingMs) && mode(replay.mode)
    && object(custom) && nonnegative(custom.scalePct) && mode(custom.mode)
    && object(free) && validDifficulty(free.difficultyPct)
    && mode(free.mode) && free.mode !== 'erg';
}
