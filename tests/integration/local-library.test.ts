import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { openIndexedLibrary } from '../../src/adapters/persistence/indexed-library';
import type { LibraryContent, LibraryRepository, LibraryResult } from '../../src/application/ports/library';

function value<T>(result: LibraryResult<T>): T {
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

const databases: LibraryRepository[] = [];
async function open(name = crypto.randomUUID() as string) {
  const repo = value(await openIndexedLibrary(name));
  databases.push(repo);
  return repo;
}

afterEach(() => {
  for (const repo of databases.splice(0)) repo.close();
  vi.restoreAllMocks();
});

const bytes = new Uint8Array([0, 128, 255]);
const source = { kind: 'source', format: 'fit', bytes: new Blob([bytes]) } as const;
const route = { kind: 'route', sourceId: 'source', points: [
  { latitudeDeg: 1, longitudeDeg: 2, elevationM: null }, { latitudeDeg: 1, longitudeDeg: 3, elevationM: 4 },
] } as const;
const replay = { kind: 'workout', type: 'replay', sourceId: 'source', routeId: 'route',
  routeVersion: 1, blocks: [{ durationMs: 1234, targetW: null }] } as const;

it('reopens original bytes and pinned versions after edits, enforcing deletion order', async () => {
  const name = crypto.randomUUID();
  const repo = await open(name);
  value(await repo.save('source', 'Original.fit', 0, source));
  value(await repo.save('route', 'First route', 0, route));
  value(await repo.save('workout', 'Replay', 0, replay));
  value(await repo.save('route', 'First route', 1, { ...route, points: [...route.points].reverse() }));
  value(await repo.rename('route', '  Renamed route  '));
  repo.close();

  const reopened = await open(name);
  const original = value(await reopened.read('source'));
  if (original.kind !== 'source') throw new Error('Wrong source kind');
  expect(new Uint8Array(await original.bytes.arrayBuffer())).toEqual(bytes);
  expect(value(await reopened.list())).toContainEqual({ id: 'route', name: 'Renamed route', kind: 'route', version: 2 });
  expect(value(await reopened.read('workout'))).toEqual(replay);
  expect(value(await reopened.read('route', 1))).toEqual(route);
  expect(value(await reopened.read('route'))).toEqual({ ...route, points: [...route.points].reverse() });
  for (const id of ['source', 'route']) {
    expect(await reopened.remove(id)).toMatchObject({ error: { code: 'in-use' } });
  }
  for (const id of ['workout', 'route', 'source']) value(await reopened.remove(id));
  expect(value(await reopened.list())).toEqual([]);
  expect(await reopened.read('route', 1)).toMatchObject({ error: { code: 'missing-entry' } });
});

it('rejects stale edits, invalid names, overwritten originals and missing references', async () => {
  const repo = await open();
  expect(await repo.save('route', 'Route', 0, route)).toMatchObject({ error: { code: 'missing-entry' } });
  value(await repo.save('source', 'Original', 0, source));
  expect(await repo.save('source', 'Other', 1, source)).toMatchObject({ error: { code: 'version-conflict' } });
  value(await repo.save('route', 'Route', 0, route));
  expect(await repo.save('ride', 'Replay', 0, { ...replay, routeVersion: 2 })).toMatchObject({ error: { code: 'missing-entry' } });
  expect(await repo.rename('route', ' ')).toMatchObject({ error: { code: 'invalid-entry' } });
  const attempts = await Promise.all(['One', 'Two'].map(name => repo.save('route', name, 1, route)));
  expect(attempts.filter(a => a.ok)).toHaveLength(1);
  expect(attempts).toContainEqual({ ok: false, error: { code: 'version-conflict' } });
});

it('rolls back an appended revision if updating the item fails and supports retry', async () => {
  const repo = await open();
  const custom: LibraryContent = { kind: 'workout', type: 'custom',
    intervals: [{ durationMs: 10_000, unit: 'percent-ftp', target: 88 }] };
  value(await repo.save('custom', 'Original', 0, custom));
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
    throw new DOMException('Synthetic quota failure', 'QuotaExceededError');
  });
  expect(await repo.save('custom', 'Edited', 1, custom)).toMatchObject({ error: { code: 'storage-failed' } });
  expect(value(await repo.list())).toMatchObject([{ name: 'Original', version: 1 }]);
  expect(await repo.read('custom', 2)).toMatchObject({ error: { code: 'missing-entry' } });
  expect(value(await repo.save('custom', 'Edited', 1, custom)).version).toBe(2);
});
