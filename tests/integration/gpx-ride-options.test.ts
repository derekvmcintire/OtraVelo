import { expect, it } from 'vitest';
import { decodeGpxCourse } from '../../src/adapters/gpx/decode-gpx-course';
import { getImportedRideOptions } from '../../src/domain/activity/imported-ride-options';
import { createRouteSection, indexRoute, sampleRoute } from '../../src/domain/route/route';

it('offers free riding and disables power replay for an imported course without recorded power', async () => {
  const source = new Blob([`<gpx xmlns="http://www.topografix.com/GPX/1/1">
    <trk><trkseg>
      <trkpt lat="0" lon="0"><time>2025-01-01T00:00:00Z</time></trkpt>
      <trkpt lat="0.01" lon="0"><time>2025-01-01T00:00:05Z</time></trkpt>
    </trkseg></trk>
  </gpx>`]);
  const result = await decodeGpxCourse(source);

  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(getImportedRideOptions(result.value.capabilities)).toEqual({ freeRide: true, replay: false });
});

it('indexes GPX segments independently and supports selecting geometry without elevation', async () => {
  const result = await decodeGpxCourse(new Blob([`<gpx><trk>
    <trkseg><trkpt lat="0" lon="0"/><trkpt lat="0" lon="0.001"/></trkseg>
    <trkseg><trkpt lat="0" lon="1"/><trkpt lat="0" lon="1.001"/></trkseg>
  </trk></gpx>`]));
  if (!result.ok) throw new Error(result.error.code);
  const routes = result.value.tracks[0].segments.map(segment => {
    const route = indexRoute(segment);
    if (!route.ok) throw new Error(route.error.code);
    return route.value;
  });

  expect(routes).toHaveLength(2);
  for (const route of routes) {
    expect(route.lengthM).toBeCloseTo(111.195, 3);
    expect(createRouteSection(route, 10, 20)).toMatchObject({ ok: true, value: { isClosed: false } });
    expect(sampleRoute(route, 10)).toMatchObject({ elevationM: null, gradeRatio: null });
  }
});
