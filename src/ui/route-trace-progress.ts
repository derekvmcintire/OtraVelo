import type { RoutePoint } from '../domain/route/route';
import type { RouteCursor } from '../domain/route/route-cursor';

type PositionedPoint = RoutePoint & { readonly distanceM: number };

/** Highlight the ridden prefix only during the unambiguous first traversal. */
export function firstPassTrace(points: readonly PositionedPoint[], rider: RouteCursor,
  sectionDistanceM: number): readonly RoutePoint[] | undefined {
  if (rider.direction !== 'forward' || !points.length || sectionDistanceM < 0
    || rider.cumulativeDistanceM > points[points.length - 1].distanceM) return undefined;
  return [...points.filter(point => point.distanceM < sectionDistanceM), rider];
}
