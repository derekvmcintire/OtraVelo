import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { encodeFitActivity } from '../../src/adapters/fit/encode-fit-activity';
import { summarizeRide } from '../../src/application/ride/ride-history';
import { openIndexedLibrary } from '../../src/adapters/persistence/indexed-library';
import type { LibraryResult } from '../../src/application/ports/library';
import { defaultPreferences } from '../../src/domain/profile/rider-settings';

function value<T>(row: LibraryResult<T>): T {
  if (!row.ok) throw new Error(row.error.code);
  return row.value;
}
const plan = { kind: 'workout', type: 'custom', intervals: [{ durationMs: 3000, unit: 'watts', target: 100 }] } as const;
const route = { kind: 'route', sourceId: 'src', points: [
  { latitudeDeg: 1, longitudeDeg: 2, elevationM: null }, { latitudeDeg: 2, longitudeDeg: 3, elevationM: 5 },
] } as const;

it('reopens every original, definition revision, ride and rider setting in a clean profile', async () => {
  const from = value(await openIndexedLibrary(crypto.randomUUID()));
  const bytes = new Uint8Array(25000).map((_, i) => i % 256);
  value(await from.save('src', 'Original', 0, { kind: 'source', format: 'fit', bytes: new Blob([bytes], { type: 'application/octet-stream' }) }));
  value(await from.save('route', 'Route', 0, route));
  value(await from.save('replay', 'Replay', 0, { kind: 'workout', type: 'replay', sourceId: 'src', routeId: 'route', routeVersion: 1,
    blocks: [{ durationMs: 1000, targetW: 0 }] }));
  value(await from.save('route', 'Edited', 1, { ...route, points: [...route.points].reverse() }));
  value(await from.save('custom', 'Custom', 0, plan));
  value(await from.saveSettings({ profile: { bikeType: 'tt', dragAreaM2: 0.29, units: 'imperial', ftpW: 250, riderMassKg: 70, bikeMassKg: 8 },
    preferences: defaultPreferences }, 0));
  const timing = { startedAtMs: 0, startedAtUtcMs: 10000, endedAtMs: 1000, activeDurationMs: 1000 };
  for (const id of ['completed', 'interrupted', 'recovered']) {
    value(await from.journal.append(id, 0, { ...timing, samples: [], timerEvents: [{ type: 'start', sampleCount: 0, wallOffsetMs: 0 }] }, false));
    value(await from.journal.append(id, 1, { ...timing, samples: [{ activeOffsetMs: 1000, wallOffsetMs: 1000,
      observedAtMs: 1000, plannedTargetW: 200, selectedPowerW: 185, cadenceRpm: 0, heartRateBpm: null }],
      timerEvents: id === 'completed' ? [{ type: 'stop', sampleCount: 1, wallOffsetMs: 1000 }] : [] }, id === 'completed'));
    if (id === 'recovered') value(await from.journal.recover(id, 2));
  }
  const file = value(await from.backup.exportFile());
  const name = crypto.randomUUID();
  const into = value(await openIndexedLibrary(name));
  value(await into.backup.restoreFile(file));
  value(await into.backup.restoreFile(file));
  into.close();
  const restored = value(await openIndexedLibrary(name));
  expect(value(await restored.list())).toEqual(value(await from.list()));
  const original = value(await restored.read('src'));
  if (original.kind !== 'source') throw new Error('Missing original');
  expect(new Uint8Array(await original.bytes.arrayBuffer())).toEqual(bytes);
  expect(original.bytes.type).toBe('application/octet-stream');
  for (const [id, revision] of [['route', 1], ['route', 2], ['replay', 1], ['custom', 1]] as const) {
    expect(value(await restored.read(id, revision))).toEqual(value(await from.read(id, revision)));
  }
  expect(value(await restored.loadSettings())).toEqual(value(await from.loadSettings()));
  for (const id of ['completed', 'interrupted', 'recovered']) expect(value(await restored.journal.read(id))).toEqual(value(await from.journal.read(id)));
  from.close(); restored.close();
});

it('checks sample and timer order across revisions before replacing any store', async () => {
  const db = value(await openIndexedLibrary(crypto.randomUUID()));
  value(await db.save('keep', 'My workout', 0, plan));
  const timing = { startedAtMs: 0, endedAtMs: 1500, startedAtUtcMs: Date.UTC(2025, 0, 1), activeDurationMs: 1000 };
  const sample = (activeOffsetMs: number, wallOffsetMs: number) => ({
    activeOffsetMs, wallOffsetMs, observedAtMs: wallOffsetMs, selectedPowerW: 100, cadenceRpm: null,
    plannedTargetW: null, heartRateBpm: null,
  });
  const first = { sessionId: 'ride', revision: 1, samples: [sample(0, 0), sample(450, 450)],
    timerEvents: [{ type: 'start', wallOffsetMs: 0, sampleCount: 0 }, { type: 'stop', wallOffsetMs: 500, sampleCount: 2 }] };
  const last = { sessionId: 'ride', revision: 2, samples: [sample(900, 1400)],
    timerEvents: [{ type: 'start', wallOffsetMs: 1000, sampleCount: 2 }, { type: 'stop', wallOffsetMs: 1500, sampleCount: 3 }] };
  async function backup(chunk: unknown, status = 'completed', extra = {}, distanceSummary?: unknown): Promise<Blob> {
    const data = JSON.stringify({ items: [], settings: [], versions: [], rideChunks: [chunk, first],
      rides: [{ sessionId: 'ride', revision: 2, status, distanceSummary, timing: { ...timing, ...extra } }] });
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
    const sha256 = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
    return new Blob([JSON.stringify({ format: 'otravelo-library', version: 1, data, sha256 })]);
  }
  const [start, stop] = last.timerEvents;
  const position = { ...route.points[0], gradeRatio: null, cumulativeDistanceM: 5, direction: 'forward' };
  const profile = { bikeType: 'tt', units: 'metric', ftpW: 250, riderMassKg: 70, bikeMassKg: 8,
    presetVersion: 1, dragAreaM2: 0.25, rollingResistanceRatio: 0.004 };
  const clear = vi.spyOn(IDBObjectStore.prototype, 'clear');
  try {
    for (const file of [
      backup({ ...last, samples: [sample(400, 1400)] }),
      backup({ ...last, samples: [sample(900, 1501)] }),
      backup({ ...last, samples: [sample(1001, 1400)] }),
      backup({ ...last, timerEvents: [{ ...start, sampleCount: 1 }, stop] }),
      backup({ ...last, timerEvents: [start, { ...stop, sampleCount: 4 }] }),
      backup({ ...last, timerEvents: [start, { ...stop, wallOffsetMs: 1300 }] }),
      backup({ ...last, timerEvents: [start] }),
      backup({ ...last, samples: [{ ...last.samples[0], routePosition: { ...position, latitudeDeg: 91 } }] }),
      backup(last, 'completed', {}, { distanceM: 5, incomplete: false }),
      backup(last, 'completed', { startedAtUtcMs: 1e20 }),
      backup(last, 'completed', { startedAtUtcMs: -1e20 }),
      backup(last, 'completed', { profileSnapshot: { ...profile, riderMassKg: -1 } }),
    ]) expect(await db.backup.restoreFile(await file)).toMatchObject({ error: { code: 'invalid-entry' } });
    expect(clear).not.toHaveBeenCalled();
    expect(value(await db.read('keep'))).toEqual(plan);
  } finally { clear.mockRestore(); }
  const located = { ...last, samples: [{ ...last.samples[0], routePosition: position }] };
  value(await db.backup.restoreFile(await backup(located, 'completed', { profileSnapshot: profile })));
  expect(summarizeRide(value(await db.journal.read('ride')).activity).distanceM).toBe(5);
  for (const status of ['completed', 'recording', 'recovered']) {
    const chunk = status === 'completed' ? last : { ...last, timerEvents: [start] };
    value(await db.backup.restoreFile(await backup(chunk, status)));
    value(await db.backup.restoreFile(value(await db.backup.exportFile())));
    if (status === 'recording') value(await db.journal.recover('ride', 2));
    const { activity } = value(await db.journal.read('ride'));
    expect(activity.samples).toEqual([...first.samples, ...last.samples]);
    expect(activity.timerEvents).toEqual([...first.timerEvents, start, stop]);
    expect(summarizeRide(activity).activeDurationMs).toBe(1000);
    expect(encodeFitActivity(activity).ok).toBe(true);
  }
  db.close();
});

it('rejects corruption, unsupported versions and inconsistent references before writing, and rolls back write failure', async () => {
  const from = value(await openIndexedLibrary(crypto.randomUUID()));
  value(await from.save('route-src', 'Source', 0, { kind: 'source', format: 'gpx', bytes: new Blob(['fixture']) }));
  value(await from.save('route', 'Saved route', 0, { ...route, sourceId: 'route-src' }));
  const file = value(await from.backup.exportFile());
  const db = value(await openIndexedLibrary(crypto.randomUUID()));
  value(await db.save('keep', 'My workout', 0, plan));
  const envelope = JSON.parse(await file.text());
  const data = JSON.parse(envelope.data);
  data.versions.find((row: { id: string }) => row.id === 'route').content.sourceId = 'absent';
  const broken = JSON.stringify(data);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(broken));
  const sha256 = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  const clear = vi.spyOn(IDBObjectStore.prototype, 'clear');
  try {
    for (const invalid of ['{', JSON.stringify({ ...envelope, version: 2 }), JSON.stringify({ ...envelope, data: broken }),
      JSON.stringify({ ...envelope, data: broken, sha256 })]) {
      expect(await db.backup.restoreFile(new Blob([invalid]))).toMatchObject({ error: { code: 'invalid-entry' } });
    }
    expect(clear).not.toHaveBeenCalled();
  } finally { clear.mockRestore(); }
  const add = vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementationOnce(() => { throw new Error('Synthetic quota failure'); });
  try { expect(await db.backup.restoreFile(file)).toMatchObject({ error: { code: 'storage-failed' } }); }
  finally { add.mockRestore(); }
  expect(value(await db.read('keep'))).toEqual(plan);
  expect(value(await db.list())).toHaveLength(1);
  value(await db.backup.restoreFile(file));
  expect(value(await db.list())).toHaveLength(2);
  from.close(); db.close();
});

it('keeps the existing workout when saved or restored definitions exceed preview limits', async () => {
  const db = value(await openIndexedLibrary(crypto.randomUUID()));
  value(await db.save('keep', 'My workout', 0, plan));
  const envelope = JSON.parse(await value(await db.backup.exportFile()).text());
  const data = JSON.parse(envelope.data);
  const huge = { ...plan, intervals: [{ ...plan.intervals[0], durationMs: 1e15 * 60000 }] };
  data.versions[0].content = huge;
  const payload = JSON.stringify(data);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  const sha256 = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  const file = new Blob([JSON.stringify({ ...envelope, data: payload, sha256 })]);
  const invalid = { error: { code: 'invalid-entry' } };
  expect(await db.backup.restoreFile(file)).toMatchObject(invalid);
  expect(await db.save('keep', 'Huge', 1, huge)).toMatchObject(invalid);
  value(await db.save('src', 'Source', 0, { kind: 'source', format: 'fit', bytes: new Blob(['source']) }));
  const replay = { kind: 'workout', type: 'replay', sourceId: 'src',
    selection: { startMs: 0, endMs: 3600000, averagingMs: 1, scalePct: 100 },
    blocks: [{ durationMs: 1000, targetW: 100 }] } as const;
  expect(await db.save('bad', 'Replay', 0, replay)).toMatchObject(invalid);
  expect(await db.save('bad', 'Replay', 0, { ...replay, selection: { ...replay.selection, averagingMs: 30000 },
    blocks: Array(10001).fill(replay.blocks[0]) })).toMatchObject(invalid);
  expect(value(await db.read('keep'))).toEqual(plan);
  db.close();
});
