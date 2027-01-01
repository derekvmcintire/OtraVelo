export interface RoutePoint {
  readonly latitudeDeg: number;
  readonly longitudeDeg: number;
  readonly elevationM: number | null;
}

interface IndexedRoutePoint extends RoutePoint {
  readonly distanceM: number;
}

export interface Route {
  readonly derivationVersion: 1;
  readonly points: readonly IndexedRoutePoint[];
  readonly lengthM: number;
}

export interface RouteSection {
  readonly route: Route;
  readonly startDistanceM: number;
  readonly endDistanceM: number;
  readonly lengthM: number;
  readonly isClosed: boolean;
}

interface RouteSample extends IndexedRoutePoint {
  readonly gradeRatio: number | null;
}

type RouteResult<T, Code extends string> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: { readonly code: Code } };

const earthRadiusM = 6_371_008.8;
const radiansPerDegree = Math.PI / 180;
const gradeHalfWindowM = 15;
const maxClosureGapM = 10;
const maxClosureGapRatio = 0.1;

function wrapLongitude(longitudeDeg: number): number {
  if (longitudeDeg > 180) return longitudeDeg - 360;
  if (longitudeDeg < -180) return longitudeDeg + 360;
  return longitudeDeg;
}

function distanceBetween(left: RoutePoint, right: RoutePoint): number {
  if (left.latitudeDeg === right.latitudeDeg && Math.abs(left.latitudeDeg) === 90) return 0;
  const latitudeDelta = (right.latitudeDeg - left.latitudeDeg) * radiansPerDegree;
  const longitudeDelta = wrapLongitude(right.longitudeDeg - left.longitudeDeg) * radiansPerDegree;
  const haversine = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(left.latitudeDeg * radiansPerDegree) * Math.cos(right.latitudeDeg * radiansPerDegree)
      * Math.sin(longitudeDelta / 2) ** 2;
  return 2 * earthRadiusM * Math.asin(Math.sqrt(Math.min(1, haversine)));
}

/** Index one continuous segment. Process separate source segments independently. */
export function indexRoute(
  source: readonly RoutePoint[],
): RouteResult<Route, 'invalid-route-geometry' | 'invalid-route-elevation' | 'no-route-distance'> {
  const points: IndexedRoutePoint[] = [];
  let lengthM = 0;
  for (const { latitudeDeg, longitudeDeg, elevationM } of source) {
    if (!Number.isFinite(latitudeDeg) || Math.abs(latitudeDeg) > 90
      || !Number.isFinite(longitudeDeg) || Math.abs(longitudeDeg) > 180) {
      return { ok: false, error: { code: 'invalid-route-geometry' } };
    }
    if (elevationM !== null && !Number.isFinite(elevationM)) {
      return { ok: false, error: { code: 'invalid-route-elevation' } };
    }

    const point = { latitudeDeg, longitudeDeg, elevationM };
    const previous = points.at(-1);
    if (previous) {
      const nextDistanceM = lengthM + distanceBetween(previous, point);
      if (nextDistanceM === lengthM) {
        if (previous.elevationM === null && elevationM !== null) {
          points[points.length - 1] = { ...previous, elevationM };
        }
        continue;
      }
      lengthM = nextDistanceM;
    }
    points.push({ ...point, distanceM: lengthM });
  }

  if (points.length < 2) return { ok: false, error: { code: 'no-route-distance' } };
  return { ok: true, value: { derivationVersion: 1, points, lengthM } };
}

function pointIndexAtOrAfter(route: Route, distanceM: number): number {
  let low = 0;
  let high = route.points.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (route.points[middle].distanceM < distanceM) low = middle + 1;
    else high = middle;
  }
  return low;
}

function positionAt(route: Route, distanceM: number, index: number): IndexedRoutePoint {
  const right = route.points[index];
  if (right.distanceM === distanceM) return right;
  const left = route.points[index - 1];
  const fraction = (distanceM - left.distanceM) / (right.distanceM - left.distanceM);
  const longitudeDelta = wrapLongitude(right.longitudeDeg - left.longitudeDeg);
  return {
    latitudeDeg: left.latitudeDeg + fraction * (right.latitudeDeg - left.latitudeDeg),
    longitudeDeg: wrapLongitude(left.longitudeDeg + fraction * longitudeDelta),
    elevationM: left.elevationM === null || right.elevationM === null ? null
      : (1 - fraction) * left.elevationM + fraction * right.elevationM,
    distanceM,
  };
}

export function sampleRoute(route: Route, distanceM: number): RouteSample | null {
  if (!Number.isFinite(distanceM) || distanceM < 0 || distanceM > route.lengthM) return null;
  const position = positionAt(route, distanceM, pointIndexAtOrAfter(route, distanceM));

  const startM = Math.max(0, distanceM - gradeHalfWindowM);
  const endM = Math.min(route.lengthM, distanceM + gradeHalfWindowM);
  const startIndex = pointIndexAtOrAfter(route, startM);
  const endIndex = pointIndexAtOrAfter(route, endM);
  const start = positionAt(route, startM, startIndex);
  const end = positionAt(route, endM, endIndex);
  if (start.elevationM === null || end.elevationM === null) return { ...position, gradeRatio: null };
  for (let index = startIndex; index < endIndex; index++) {
    if (route.points[index].elevationM === null) return { ...position, gradeRatio: null };
  }
  const gradeRatio = (end.elevationM - start.elevationM) / (endM - startM);
  return { ...position, gradeRatio: Number.isFinite(gradeRatio) ? gradeRatio : null };
}

/** Sum climbs inside one continuous selection, including interpolated endpoints. */
export function sectionElevationGain(section: RouteSection): number | null {
  const { route, startDistanceM, endDistanceM } = section;
  const start = pointIndexAtOrAfter(route, startDistanceM);
  const end = pointIndexAtOrAfter(route, endDistanceM);
  let previousM = positionAt(route, startDistanceM, start).elevationM;
  const finishM = positionAt(route, endDistanceM, end).elevationM;
  if (previousM === null || finishM === null) return null;

  let gainM = 0;
  for (let index = start; index < end; index++) {
    const elevationM = route.points[index].elevationM;
    if (elevationM === null) return null;
    gainM += Math.max(0, elevationM - previousM);
    previousM = elevationM;
  }
  return gainM + Math.max(0, finishM - previousM);
}

export function courseElevationGain(segments: readonly Route[]): number | null {
  if (!segments.length) return null;
  let gainM = 0;
  for (const route of segments) {
    const section = createRouteSection(route, 0, route.lengthM);
    if (!section.ok) return null;
    const segmentGainM = sectionElevationGain(section.value);
    if (segmentGainM === null) return null;
    gainM += segmentGainM;
  }
  return gainM;
}

export function createRouteSection(
  route: Route,
  startDistanceM: number,
  endDistanceM: number,
): RouteResult<RouteSection, 'invalid-route-section'> {
  if (!Number.isFinite(startDistanceM) || !Number.isFinite(endDistanceM)
    || startDistanceM < 0 || startDistanceM >= endDistanceM || endDistanceM > route.lengthM) {
    return { ok: false, error: { code: 'invalid-route-section' } };
  }
  const start = positionAt(route, startDistanceM, pointIndexAtOrAfter(route, startDistanceM));
  const end = positionAt(route, endDistanceM, pointIndexAtOrAfter(route, endDistanceM));
  const lengthM = endDistanceM - startDistanceM;
  const isClosed = distanceBetween(start, end) <= Math.min(maxClosureGapM, lengthM * maxClosureGapRatio);
  return { ok: true, value: { route, startDistanceM, endDistanceM, lengthM, isClosed } };
}

export function routeSectionPoints(section: RouteSection): readonly IndexedRoutePoint[] {
  const { route, startDistanceM, endDistanceM } = section;
  const start = pointIndexAtOrAfter(route, startDistanceM);
  const end = pointIndexAtOrAfter(route, endDistanceM);
  const firstInterior = route.points[start].distanceM === startDistanceM ? start + 1 : start;
  return [
    positionAt(route, startDistanceM, start),
    ...route.points.slice(firstInterior, end),
    positionAt(route, endDistanceM, end),
  ].map(point => ({ ...point, distanceM: point.distanceM - startDistanceM }));
}
