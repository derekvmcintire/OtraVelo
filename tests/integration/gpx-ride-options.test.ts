import { expect, it } from 'vitest';
import { decodeGpxCourse } from '../../src/adapters/gpx/decode-gpx-course';
import { getImportedRideOptions } from '../../src/domain/activity/imported-ride-options';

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
