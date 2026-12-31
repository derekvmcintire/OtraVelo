import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { protectRideJournal } from '../../src/adapters/persistence/ride-journal-locks';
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
  value(await from.saveSettings({ profile: { bikeType: 'tt', units: 'imperial', ftpW: 250, riderMassKg: 70, bikeMassKg: 8 },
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

const checkpoint = { startedAtMs: 0, startedAtUtcMs: 10000, endedAtMs: 1000, activeDurationMs: 1000,
  samples: [], timerEvents: [] };

// Model shared holders and one non-waiting exclusive request per lock name.
function tabLocks(): LockManager {
  const readers = new Map<string, number>();
  const writers = new Map<string, Promise<unknown>>();
  return {
    async request(name: string, options: LockOptions | LockGrantedCallback<unknown>, callback?: LockGrantedCallback<unknown>) {
      const run = typeof options === 'function' ? options : callback!;
      const mode = typeof options === 'function' ? 'exclusive' : options.mode ?? 'exclusive';
      if (typeof options !== 'function' && options.ifAvailable && (writers.has(name) || readers.get(name))) {
        return run(null);
      }
      if (writers.has(name)) await writers.get(name);
      const lock = { name, mode };
      if (mode === 'shared') {
        readers.set(name, (readers.get(name) ?? 0) + 1);
        try { return await run(lock); }
        finally { readers.set(name, readers.get(name)! - 1); }
      }
      const done = Promise.resolve().then(() => run(lock)).finally(() => writers.delete(name));
      writers.set(name, done);
      return done;
    },
  } as LockManager;
}

it('blocks restore before clearing stores until the recording successfully retries its final save', async () => {
  const locks = tabLocks();
  vi.stubGlobal('navigator', { locks });
  const name = crypto.randomUUID();
  const first = value(await openIndexedLibrary(name));
  const other = value(await openIndexedLibrary(name));
  const file = value(await other.backup.exportFile());
  const recording = protectRideJournal(first.journal, locks).forRecording('live');
  const clear = vi.spyOn(IDBObjectStore.prototype, 'clear');
  try {
    for (let i = 0; i < 3; i++) value(await recording.append('live', i, checkpoint, false));
    expect(await other.backup.restoreFile(file)).toMatchObject({ error: { code: 'in-use' } });
    value(await recording.append('live', 3, checkpoint, false));
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new Error('Quota'); });
    expect(await recording.append('live', 4, checkpoint, true)).toMatchObject({ error: { code: 'storage-failed' } });
    expect(await other.backup.restoreFile(file)).toMatchObject({ error: { code: 'in-use' } });
    expect(clear).not.toHaveBeenCalled();
    expect(value(await recording.append('live', 4, checkpoint, true)).status).toBe('completed');
    value(await other.backup.restoreFile(file));
    expect(value(await first.journal.list())).toEqual([]);
  } finally {
    vi.restoreAllMocks(); vi.unstubAllGlobals();
    first.close(); other.close();
  }
});

it('queues a new recording behind an ongoing restore', async () => {
  const locks = tabLocks();
  vi.stubGlobal('navigator', { locks });
  const name = crypto.randomUUID();
  const first = value(await openIndexedLibrary(name));
  const other = value(await openIndexedLibrary(name));
  const file = value(await other.backup.exportFile());
  const order: string[] = [];
  const append = first.journal.append;
  vi.spyOn(first.journal, 'append').mockImplementation((...args) => {
    order.push('append');
    return append(...args);
  });
  const clear = IDBObjectStore.prototype.clear;
  let saved: ReturnType<typeof first.journal.append> | undefined;
  vi.spyOn(IDBObjectStore.prototype, 'clear').mockImplementationOnce(function (this: IDBObjectStore) {
    this.transaction.addEventListener('complete', () => order.push('commit'));
    const recording = protectRideJournal(first.journal, locks).forRecording('new');
    saved = recording.append('new', 0, checkpoint, true);
    return clear.call(this);
  });
  try {
    value(await other.backup.restoreFile(file));
    expect(await saved).toMatchObject({ ok: true });
    expect(order).toEqual(['commit', 'append']);
    expect(value(await other.journal.list())).toHaveLength(1);
  } finally {
    vi.restoreAllMocks(); vi.unstubAllGlobals();
    first.close(); other.close();
  }
});
