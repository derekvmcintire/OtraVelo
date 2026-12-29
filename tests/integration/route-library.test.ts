import 'fake-indexeddb/auto';
import fixtureUrl from '../fixtures/fit/synthetic-activity.fit?url&inline';
import { expect, it } from 'vitest';
import { decodeCourse } from '../../src/adapters/decode-course';
import { openIndexedLibrary } from '../../src/adapters/persistence/indexed-library';
import { createRouteLibrary } from '../../src/application/library/route-library';

it('offers the default course before import and reopens a multi-segment GPX without connecting its gaps', async () => {
  const name = crypto.randomUUID();
  const db = await openIndexedLibrary(name);
  if (!db.ok) throw new Error(db.error.code);
  const library = createRouteLibrary(db.value, decodeCourse);
  expect(await library.list()).toEqual({ ok: true, value: [library.builtin] });
  expect(library.defaultPreview.options).toEqual({ freeRide: true, replay: false });
  const file = new File(['<gpx><trk><trkseg><trkpt lat="0" lon="0"/><trkpt lat="0" lon=".001"/></trkseg>',
    '<trkseg><trkpt lat="1" lon="5"/><trkpt lat="1" lon="5.001"/></trkseg></trk></gpx>'], 'Switchbacks.GPX');
  const imported = await library.importFile(file);
  if (!imported.ok) throw new Error(imported.error.code);
  db.value.close();
  const next = await openIndexedLibrary(name);
  if (!next.ok) throw new Error(next.error.code);
  const reopened = createRouteLibrary(next.value, decodeCourse);
  expect(await reopened.list()).toMatchObject({ value: [library.builtin, imported.value] });
  const preview = await reopened.preview(imported.value);
  if (!preview.ok) throw new Error(preview.error.code);
  expect(preview.value.options).toEqual({ freeRide: true, replay: false });
  expect(preview.value.segments.map(s => Math.round(s.lengthM))).toEqual([111, 111]);
  next.value.close();
});

it('offers both ride types for timed FIT power and rejects corrupt or unsupported files before saving', async () => {
  const db = await openIndexedLibrary(crypto.randomUUID());
  if (!db.ok) throw new Error(db.error.code);
  const library = createRouteLibrary(db.value, decodeCourse);
  const bytes = Uint8Array.from(atob(fixtureUrl.split(',')[1]), character => character.charCodeAt(0));
  const imported = await library.importFile(new File([bytes], 'Synthetic.fit'));
  if (!imported.ok) throw new Error(imported.error.code);
  expect(await library.preview(imported.value)).toMatchObject({ value: { options: { freeRide: true, replay: true } } });
  expect(await library.importFile(new File(['bad'], 'broken.fit'))).toMatchObject({ error: { code: 'unusable-course' } });
  expect(await library.importFile(new File(['bad'], 'unknown.txt'))).toMatchObject({ error: { code: 'unsupported-format' } });
  const selection = { startMs: 200, endMs: 800, averagingMs: 300, scalePct: 50 };
  const blocks = [{ targetW: 92.5, durationMs: 300 }, { targetW: 92.5, durationMs: 300 }];
  expect((await library.saveReplay(imported.value, 'Trimmed copy', selection, blocks)).ok).toBe(true);
  const items = await db.value.list();
  const saved = items.ok && items.value.find(item => item.kind === 'workout');
  if (!saved) throw new Error('Missing saved workout');
  const custom = await db.value.save('custom', 'Tempo', 0, {
    kind: 'workout', type: 'custom', intervals: [{ durationMs: 5_000, target: 120, unit: 'watts' }],
  });
  if (!custom.ok) throw new Error(custom.error.code);
  expect(await library.listWorkouts()).toMatchObject({ value: expect.arrayContaining([saved, custom.value]) });
  expect(await library.workout(saved)).toMatchObject({ value: { selection, blocks, sourceId: imported.value.id } });
  expect(await library.workout(custom.value)).toMatchObject({ value: { type: 'custom', intervals: [{ durationMs: 5_000 }] } });
  expect(await library.workout({ ...custom.value, version: 99 })).toMatchObject({ ok: false });
  const original = await db.value.read(imported.value.id);
  if (!original.ok || original.value.kind !== 'source') throw new Error('Missing original');
  expect(new Uint8Array(await original.value.bytes.arrayBuffer())).toEqual(bytes);
  const entries = await library.list();
  expect(entries.ok && entries.value.length).toBe(2);
  db.value.close();
});
