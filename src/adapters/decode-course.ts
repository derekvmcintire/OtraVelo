import type { CoursePreview, DecodeCourse } from '../application/ports/route-import';
import { getImportedRideOptions } from '../domain/activity/imported-ride-options';
import { indexRoute } from '../domain/route/route';
import type { RoutePoint } from '../domain/route/route';

export const decodeCourse: DecodeCourse = async (source, format) => {
  const invalid = { ok: false, error: { code: 'unusable-course' } } as const;
  let parts: readonly (readonly RoutePoint[])[];
  let replaySource: CoursePreview['replaySource'];
  if (format === 'gpx') {
    const { decodeGpxCourse } = await import('./gpx/decode-gpx-course');
    const course = await decodeGpxCourse(source);
    if (!course.ok) return invalid;
    parts = course.value.tracks.flatMap(track => track.segments);
  } else {
    const { decodeFitActivity } = await import('./fit/decode-fit-activity');
    const fit = await decodeFitActivity(source);
    if (!fit.ok) return invalid;
    if (getImportedRideOptions(fit.value.capabilities).replay) replaySource = fit.value;
    const segments: RoutePoint[][] = [];
    let current: RoutePoint[] = [];
    for (const { position, elevationM } of fit.value.records) {
      if (position) current.push({ ...position, elevationM });
      else if (current.length) { segments.push(current); current = []; }
    }
    segments.push(current);
    parts = segments;
  }
  const segments = parts.flatMap(points => {
    const result = indexRoute(points);
    return result.ok ? [result.value] : [];
  });
  const options = { freeRide: segments.length > 0, replay: !!replaySource };
  return options.freeRide || options.replay ? { ok: true, value: { segments, options, replaySource } } : invalid;
};
