import { indexRoute, sampleRoute } from './route';
import type { RoutePoint, RouteSection } from './route';

export interface RouteCursor extends RoutePoint {
  readonly cumulativeDistanceM: number;
  readonly direction: 'forward' | 'reverse';
  readonly gradeRatio: number | null;
}

export function createRouteCursor(section: RouteSection): {
  current(): RouteCursor;
  advance(distanceM: number): RouteCursor;
} {
  const { route, startDistanceM, endDistanceM, lengthM, isClosed } = section;
  const start = sampleRoute(route, startDistanceM)!;
  const end = sampleRoute(route, endDistanceM)!;
  // A crop may qualify as closed with a small gap. Travel that gap at ride speed.
  const connector = isClosed ? indexRoute([end, start]) : null;
  const seam = connector?.ok ? connector.value : null;
  const periodM = isClosed ? lengthM + (seam?.lengthM ?? 0) : 2 * lengthM;
  let cumulativeDistanceM = 0;

  function current(): RouteCursor {
    const phaseM = cumulativeDistanceM % periodM;
    const reverse = !isClosed && phaseM >= lengthM;
    const offsetM = reverse ? periodM - phaseM : phaseM;
    const sample = seam && phaseM >= lengthM
      ? sampleRoute(seam, Math.min(seam.lengthM, phaseM - lengthM))!
      : sampleRoute(route, Math.min(endDistanceM, startDistanceM + offsetM))!;
    return {
      latitudeDeg: sample.latitudeDeg, longitudeDeg: sample.longitudeDeg, elevationM: sample.elevationM,
      gradeRatio: sample.gradeRatio === null || !reverse ? sample.gradeRatio : -sample.gradeRatio,
      direction: reverse ? 'reverse' : 'forward', cumulativeDistanceM,
    };
  }

  return {
    current,
    advance(distanceM) {
      if (!Number.isFinite(distanceM) || distanceM < 0 || !Number.isFinite(cumulativeDistanceM + distanceM)) {
        throw new RangeError('Travel distance must be finite and nonnegative');
      }
      cumulativeDistanceM += distanceM;
      return current();
    },
  };
}
