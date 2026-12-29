import { expect, it } from 'vitest';
import { getDefaultCourse } from '../../../../src/domain/route/default-course';
import { createRouteSection, indexRoute, routeSectionPoints, sampleRoute } from '../../../../src/domain/route/route';
import type { Route, RoutePoint } from '../../../../src/domain/route/route';

function point(longitudeDeg: number, elevationM: number | null = 0): RoutePoint {
  return { latitudeDeg: 0, longitudeDeg, elevationM };
}

function indexed(points: readonly RoutePoint[]): Route {
  const result = indexRoute(points);
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

it('ships an original default loop and recalculates closure for an interpolated crop', () => {
  const { id, provenance, route } = getDefaultCourse();
  expect(id).toBe('juniper-loop');
  expect(provenance).toBe('original synthetic course');
  expect(route.lengthM).toBeGreaterThan(400);
  expect(createRouteSection(route, 0, route.lengthM)).toMatchObject({
    ok: true, value: { isClosed: true, lengthM: route.lengthM },
  });
  expect(createRouteSection(route, 0, route.lengthM - 5)).toMatchObject({
    ok: true, value: { isClosed: true },
  });

  const startDistanceM = 10;
  const endDistanceM = route.lengthM * 0.75;
  expect(createRouteSection(route, startDistanceM, endDistanceM)).toEqual({
    ok: true,
    value: { route, startDistanceM, endDistanceM, lengthM: endDistanceM - startDistanceM, isClosed: false },
  });
  expect(sampleRoute(route, startDistanceM)?.latitudeDeg).toBeGreaterThan(0);
  expect(sampleRoute(route, startDistanceM)?.gradeRatio).toBeGreaterThan(0);
});

it('indexes horizontal distance and keeps the first known elevation at a duplicate position', () => {
  const source = [point(0, null), point(0), point(0, 100), point(0.001, -4)];
  const route = indexed(source);
  expect(route.lengthM).toBeCloseTo(111.195, 3);
  expect(route.points).toEqual([
    { ...point(0), distanceM: 0 },
    { ...point(0.001, -4), distanceM: route.lengthM },
  ]);
  expect(source.map(({ elevationM }) => elevationM)).toEqual([null, 0, 100, -4]);
  expect(sampleRoute(route, route.lengthM / 2)).toMatchObject(point(0.0005, -2));
});

it('uses a distance window to smooth an elevation spike and trims the window at the endpoints', () => {
  const route = indexed([point(0), point(0.0001, 4), point(0.0002), point(0.0004)]);
  expect(sampleRoute(route, route.points[1].distanceM)).toMatchObject({ elevationM: 4, gradeRatio: 0 });
  const start = sampleRoute(route, 0);
  const endOfWindow = sampleRoute(route, 15);
  expect(endOfWindow?.elevationM).toBeCloseTo(2.604, 3);
  expect(start?.gradeRatio).toBeCloseTo(0.1736, 4);
  expect(sampleRoute(route, route.lengthM)).toMatchObject({ elevationM: 0, gradeRatio: 0 });
});

it('preserves unknown elevation and withholds grade across a gap', () => {
  const route = indexed([point(0), point(0.00005, null), point(0.0001), point(0.0004)]);
  expect(sampleRoute(route, 0)).toMatchObject({ elevationM: 0, gradeRatio: null });
  expect(sampleRoute(route, 3)).toMatchObject({ elevationM: null, gradeRatio: null });
  expect(sampleRoute(route, route.lengthM)).toMatchObject({ elevationM: 0, gradeRatio: 0 });
});

it('uses the short crossing at the antimeridian and collapses equivalent longitudes', () => {
  const route = indexed([point(179.999), point(180), point(-180), point(-179.999)]);
  expect(route.points).toHaveLength(3);
  expect(route.lengthM).toBeCloseTo(222.39, 2);
  expect(sampleRoute(route, route.lengthM * 0.75)?.longitudeDeg).toBeCloseTo(-179.9995, 6);
});

it.each([point(181), { ...point(0), latitudeDeg: Number.NaN }])('rejects invalid coordinates', invalid => {
  expect(indexRoute([point(0), invalid])).toEqual({
    ok: false, error: { code: 'invalid-route-geometry' },
  });
});

it('rejects nonfinite elevations and a route without horizontal distance', () => {
  expect(indexRoute([point(0), point(0.001, Infinity)])).toEqual({
    ok: false, error: { code: 'invalid-route-elevation' },
  });
  expect(indexRoute([point(0), point(0, 1)])).toEqual({
    ok: false, error: { code: 'no-route-distance' },
  });
});

it('rejects invalid ranges and keeps a short straight selection open', () => {
  const route = indexed([point(0), point(0.00001)]);
  expect(createRouteSection(route, 0, route.lengthM)).toMatchObject({ ok: true, value: { isClosed: false } });
  for (const [start, end] of [[-1, 1], [0, 0], [1, 0], [0, 10], [0, NaN]]) {
    expect(createRouteSection(route, start, end)).toEqual({ ok: false, error: { code: 'invalid-route-section' } });
  }
  expect(sampleRoute(route, NaN)).toBeNull();
  expect(sampleRoute(route, route.lengthM + 1)).toBeNull();
});

it('clips the preview at interpolated bounds and includes exact endpoints once', () => {
  const route = indexed([point(0, 0), point(0.001, 10), point(0.002, 20)]);
  const middleM = route.points[1].distanceM;
  const selected = createRouteSection(route, middleM / 2, route.lengthM);
  if (!selected.ok) throw new Error(selected.error.code);
  expect(routeSectionPoints(selected.value)).toEqual([
    { ...point(0.0005, 5), distanceM: 0 },
    { ...point(0.001, 10), distanceM: middleM / 2 },
    { ...point(0.002, 20), distanceM: selected.value.lengthM },
  ]);
});
