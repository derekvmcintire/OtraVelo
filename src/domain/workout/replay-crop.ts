import { createRouteSection, type Route, type RouteSection } from '../route/route';
import type { ReplaySource } from './replay-blocks';

interface ReplayAxis {
  readonly lengthM: number;
  timeMs(distanceM: number): number;
  distanceM(timeMs: number): number;
}

/** Use elapsed time instead when the FIT distance counter resets or lacks endpoints. */
export function replayAxis(source: ReplaySource): ReplayAxis | null {
  const first = source.records[0];
  const last = source.records.at(-1);
  if (first?.distanceM == null || last?.distanceM == null || first.timestampMs === null) return null;
  const points: { distanceM: number; timeMs: number }[] = [];
  for (const { distanceM, timestampMs } of source.records) {
    if (distanceM == null) continue;
    if (!Number.isFinite(distanceM) || distanceM < 0 || timestampMs === null) return null;
    const point = { distanceM: distanceM - first.distanceM, timeMs: timestampMs - first.timestampMs };
    const previous = points.at(-1);
    if (previous && (point.distanceM < previous.distanceM || point.timeMs < previous.timeMs)) return null;
    points.push(point);
  }
  const end = points.at(-1)!;
  if (!end.distanceM || !end.timeMs) return null;
  function interpolate(value: number, x: 'distanceM' | 'timeMs', y: 'distanceM' | 'timeMs'): number {
    if (value <= 0) return 0;
    if (value >= end[x]) return end[y];
    const i = points.findIndex(point => point[x] >= value);
    const left = points[i - 1], right = points[i];
    return left[y] + (right[y] - left[y]) * ((value - left[x]) / (right[x] - left[x]));
  }
  return { lengthM: end.distanceM, timeMs: distance => Math.round(interpolate(distance, 'distanceM', 'timeMs')),
    distanceM: time => interpolate(time, 'timeMs', 'distanceM') };
}

/** FIT odometer distance and GPS geometry can have different total lengths. */
export function replaySections(routes: readonly Route[], startRatio: number, endRatio: number): RouteSection[] {
  const totalM = routes.reduce((sum, route) => sum + route.lengthM, 0);
  let offsetM = 0;
  return routes.flatMap(route => {
    const startM = Math.max(0, startRatio * totalM - offsetM);
    const endM = endRatio === 1 ? route.lengthM : Math.min(route.lengthM, endRatio * totalM - offsetM);
    offsetM += route.lengthM;
    const section = createRouteSection(route, startM, endM);
    return section.ok ? [section.value] : [];
  });
}
