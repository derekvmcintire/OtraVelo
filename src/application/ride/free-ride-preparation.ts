import { trainerGradeRatio, validDifficulty } from '../../domain/profile/rider-settings';
import { createRouteSection, sampleRoute, sectionElevationGain } from '../../domain/route/route';
import type { Route, RouteSection } from '../../domain/route/route';
import type { TrainerTarget } from '../ports/trainer-control';

interface FreeRideTerrain {
  readonly simulationGradeRatio: number | null;
  readonly trainerTarget: Extract<TrainerTarget, { mode: 'terrain' }> | null;
}

interface FreeRidePreparation extends FreeRideTerrain {
  readonly section: RouteSection;
  readonly elevationGainM: number | null;
}

export type FreeRidePreparationResult =
  | { readonly ok: true; readonly value: FreeRidePreparation }
  | { readonly ok: false; readonly error: { readonly code: 'invalid-route-section' | 'invalid-terrain-difficulty' } };

export function prepareFreeRide(
  route: Route, startDistanceM: number, endDistanceM: number, difficultyPct: number, terrainPct = 100,
): FreeRidePreparationResult {
  if (!validDifficulty(difficultyPct) || !validDifficulty(terrainPct)) {
    return { ok: false, error: { code: 'invalid-terrain-difficulty' } };
  }
  const section = createRouteSection(route, startDistanceM, endDistanceM);
  if (!section.ok) return section;
  const sourceGradeRatio = sampleRoute(route, startDistanceM)?.gradeRatio ?? null;
  const gradeRatio = sourceGradeRatio === null ? null : trainerGradeRatio(sourceGradeRatio, terrainPct);
  return { ok: true, value: {
    section: section.value,
    elevationGainM: sectionElevationGain(section.value),
    simulationGradeRatio: gradeRatio,
    trainerTarget: gradeRatio === null ? null : { mode: 'terrain', gradeRatio: trainerGradeRatio(gradeRatio, difficultyPct) },
  } };
}
