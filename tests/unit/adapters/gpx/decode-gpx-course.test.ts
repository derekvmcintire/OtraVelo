import { expect, it } from 'vitest';
import { decodeGpxCourse } from '../../../../src/adapters/gpx/decode-gpx-course';

function course(trackContents: string): Blob {
  return new Blob([`<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk>${trackContents}</trk></gpx>`]);
}

it('preserves the original file, track order, segment gaps and measured zero elevation', async () => {
  const source = new Blob([`<?xml version="1.0"?>
    <g:gpx xmlns:g="http://www.topografix.com/GPX/1/1">
      <g:trk>
        <g:trkseg>
          <g:trkpt lat="0" lon="0"><g:ele>0</g:ele></g:trkpt>
          <g:trkpt lat="0.01" lon="0"><g:ele>-2.5</g:ele></g:trkpt>
        </g:trkseg>
        <g:trkseg>
          <g:trkpt lat="1" lon="1"/>
          <g:trkpt lat="1.01" lon="1"/>
        </g:trkseg>
      </g:trk>
      <g:trk><g:trkseg><g:trkpt lat="2" lon="2"/></g:trkseg></g:trk>
    </g:gpx>`]);
  const result = await decodeGpxCourse(source);

  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.value.source).toBe(source);
  expect(result.value.tracks).toEqual([
    { segments: [
      [
        { latitudeDeg: 0, longitudeDeg: 0, elevationM: 0 },
        { latitudeDeg: 0.01, longitudeDeg: 0, elevationM: -2.5 },
      ],
      [
        { latitudeDeg: 1, longitudeDeg: 1, elevationM: null },
        { latitudeDeg: 1.01, longitudeDeg: 1, elevationM: null },
      ],
    ] },
    { segments: [[{ latitudeDeg: 2, longitudeDeg: 2, elevationM: null }]] },
  ]);
  expect(result.value.capabilities).toEqual({
    validCourseGeometry: true, validElevation: true, validPower: false,
  });
});

it.each([' xmlns="http://www.topografix.com/GPX/1/0"', ''])(
  'decodes a track without elevation using namespace declaration %j',
  async namespace => {
    const source = new Blob([`<gpx${namespace} xmlns:x="urn:example">
      <trk><trkseg>
        <trkpt lat="0" lon="0"><x:ele>42</x:ele></trkpt>
        <trkpt lat="0.01" lon="0"><ele/></trkpt>
      </trkseg></trk>
    </gpx>`]);
    const result = await decodeGpxCourse(source);

    expect(result).toMatchObject({
      ok: true,
      value: {
        capabilities: { validCourseGeometry: true, validElevation: false, validPower: false },
        tracks: [{ segments: [[
          { latitudeDeg: 0, longitudeDeg: 0, elevationM: null },
          { latitudeDeg: 0.01, longitudeDeg: 0, elevationM: null },
        ]] }],
      },
    });
  },
);

it.each([
  '<trkseg><trkpt lat="0" lon="0"/></trkseg><trkseg><trkpt lat="1" lon="1"/></trkseg>',
  '<trkseg><trkpt lat="0" lon="0"/><trkpt lat="0" lon="0"/></trkseg>',
  '',
])('requires distinct points within one segment', async contents => {
  await expect(decodeGpxCourse(course(contents))).resolves.toEqual({
    ok: false, error: { code: 'no-course-geometry' },
  });
});

it.each([
  '<gpx><trk></gpx>',
  '<gpx xmlns="urn:foreign"/>',
  '<!DOCTYPE gpx><gpx/>',
  '<gpx><trk><trkseg><trkpt lat=" " lon="0"/></trkseg></trk></gpx>',
  '<gpx><trk><trkseg><trkpt lat="91" lon="0"/></trkseg></trk></gpx>',
])('rejects invalid GPX %j', async xml => {
  await expect(decodeGpxCourse(new Blob([xml]))).resolves.toEqual({
    ok: false, error: { code: 'invalid-gpx' },
  });
});
