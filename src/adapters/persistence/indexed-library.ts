import { maxReplayBlocks, withinReplayLimits, withinWorkoutLimits } from '../../domain/workout/workout-limits';
import { validIntervals } from '../../domain/workout/custom-intervals';
import { validRiderSettings } from '../../domain/profile/rider-settings';
import type { LibraryContent, LibraryItem, LibraryRepository, LibraryResult } from '../../application/ports/library';
import type { RoutePoint } from '../../domain/route/route';
import { indexRoute } from '../../domain/route/route';

import { indexedBackup } from './library-backup';
import { indexedRideJournal } from './indexed-ride-journal';
import { request, transact } from './indexed-transaction';

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.trim() === value;
}

function validVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

function validItem(value: unknown): value is LibraryItem {
  return object(value) && validId(value.id) && validId(value.name) && validVersion(value.version)
    && (value.kind === 'source' || value.kind === 'route' || value.kind === 'workout');
}

function nonnegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function validContent(value: unknown): value is LibraryContent {
  if (!object(value)) return false;
  switch (value.kind) {
    case 'source':
      return (value.format === 'fit' || value.format === 'gpx') && value.bytes instanceof Blob && value.bytes.size > 0;
    case 'route':
      return validId(value.sourceId) && Array.isArray(value.points) && value.points.every((p): p is RoutePoint =>
        object(p) && typeof p.latitudeDeg === 'number' && typeof p.longitudeDeg === 'number'
        && (p.elevationM === null || typeof p.elevationM === 'number'))
        && indexRoute(value.points).ok;
    case 'workout': {
      if (value.type === 'custom') {
        return validIntervals(value.intervals);
      }
      const selection = value.selection;
      if (selection !== undefined && !(object(selection) && nonnegative(selection.startMs)
        && Number.isSafeInteger(selection.startMs) && nonnegative(selection.endMs)
        && Number.isSafeInteger(selection.endMs) && selection.endMs > selection.startMs
        && validVersion(selection.averagingMs) && nonnegative(selection.scalePct)
        && withinReplayLimits(selection.endMs - selection.startMs, selection.averagingMs))) return false;
      return value.type === 'replay' && validId(value.sourceId) && (('routeId' in value || 'routeVersion' in value)
          ? validId(value.routeId) && validVersion(value.routeVersion) : selection !== undefined)
        && withinWorkoutLimits(value.blocks, maxReplayBlocks) && value.blocks.every(block =>
          object(block)
          && (block.targetW === null || nonnegative(block.targetW)));
    }
    default:
      return false;
  }
}

type LibraryFailure = Extract<LibraryResult<never>, { ok: false }>;

function failure(code: LibraryFailure['error']['code']): LibraryFailure {
  return { ok: false, error: { code } };
}

function validReplayRoute(content: Extract<LibraryContent, { routeId: string }>, route: unknown): boolean {
  return object(route) && object(route.content) && route.content.kind === 'route'
    && route.content.sourceId === content.sourceId;
}

function repository(db: IDBDatabase): LibraryRepository {
  async function transaction<T>(mode: IDBTransactionMode, action: (
    items: IDBObjectStore, versions: IDBObjectStore, settings: IDBObjectStore,
  ) => Promise<LibraryResult<T>>): Promise<LibraryResult<T>> {
    return transact(db, ['items', 'versions', 'settings'], mode, tx =>
      action(tx.objectStore('items'), tx.objectStore('versions'), tx.objectStore('settings')));
  }

  return {
    journal: indexedRideJournal(db),
    backup: indexedBackup(db, { item: validItem, content: validContent, replayRoute: validReplayRoute }),
    close: () => db.close(),
    loadSettings: () => transaction('readonly', async (_, __, settings) => {
      const row: unknown = await request(settings.get('rider'));
      if (row === undefined) return { ok: true, value: null };
      return object(row) && validVersion(row.revision) && validRiderSettings(row.settings)
        ? { ok: true, value: { revision: row.revision, settings: row.settings } } : failure('invalid-entry');
    }),
    saveSettings: (input, expectedRevision) => transaction('readwrite', async (_, __, store) => {
      const settings = structuredClone(input);
      if (!validRiderSettings(settings) || !validVersion(expectedRevision + 1)) return failure('invalid-entry');
      const row: unknown = await request(store.get('rider'));
      if (row !== undefined && (!object(row) || !validVersion(row.revision))) return failure('invalid-entry');
      if ((row?.revision ?? 0) !== expectedRevision) return failure('version-conflict');
      const saved = { revision: expectedRevision + 1, settings };
      await request(store.put(saved, 'rider'));
      return { ok: true, value: saved };
    }),
    list: () => transaction('readonly', async items => {
      const rows: unknown[] = await request(items.getAll());
      return rows.every(validItem) ? { ok: true, value: rows } : failure('invalid-entry');
    }),
    read: (id, version) => transaction('readonly', async (items, versions) => {
      const item: unknown = await request(items.get(id));
      if (item === undefined) return failure('missing-entry');
      if (!validItem(item)) return failure('invalid-entry');
      const row: unknown = await request(versions.get([id, version ?? item.version]));
      if (row === undefined) return failure('missing-entry');
      return object(row) && validContent(row.content) && row.content.kind === item.kind
        ? { ok: true, value: row.content } : failure('invalid-entry');
    }),
    save: (id, name, expectedVersion, input) => transaction('readwrite', async (items, versions) => {
      // Snapshot the caller's data before awaiting any reads or checking references.
      const content: unknown = structuredClone(input);
      if (!validId(id) || !name.trim() || !validVersion(expectedVersion + 1) || !validContent(content)) {
        return failure('invalid-entry');
      }
      const previous: unknown = await request(items.get(id));
      if (previous !== undefined && !validItem(previous)) return failure('invalid-entry');
      if ((previous?.version ?? 0) !== expectedVersion
        || (previous && (previous.kind !== content.kind || previous.kind === 'source'))) {
        return failure('version-conflict');
      }
      if ('sourceId' in content) {
        const source: unknown = await request(items.get(content.sourceId));
        if (!validItem(source) || source.kind !== 'source') return failure('missing-entry');
      }
      if ('routeId' in content) {
        const route: unknown = await request(versions.get([content.routeId, content.routeVersion]));
        if (!validReplayRoute(content, route)) return failure('missing-entry');
      }
      const item = { id, name: name.trim(), kind: content.kind, version: expectedVersion + 1 };
      await request(versions.add({ id, version: item.version, content }));
      await request(items.put(item));
      return { ok: true, value: item };
    }),
    rename: (id, name) => transaction('readwrite', async items => {
      if (!name.trim()) return failure('invalid-entry');
      const item: unknown = await request(items.get(id));
      if (item === undefined) return failure('missing-entry');
      if (!validItem(item)) return failure('invalid-entry');
      await request(items.put({ ...item, name: name.trim() }));
      return { ok: true, value: undefined };
    }),
    remove: id => transaction('readwrite', async (items, versions) => {
      if (!await request(items.count(id))) return failure('missing-entry');
      for (const index of ['sourceId', 'routeId']) {
        if (await request(versions.index(index).count(id))) return failure('in-use');
      }
      await request(versions.delete(IDBKeyRange.bound([id, 1], [id, Number.MAX_SAFE_INTEGER])));
      await request(items.delete(id));
      return { ok: true, value: undefined };
    }),
  };
}

export async function openIndexedLibrary(name = 'otravelo-library'): Promise<LibraryResult<LibraryRepository>> {
  try {
    const opening = indexedDB.open(name, 3);
    opening.onupgradeneeded = event => {
      const db = opening.result;
      db.createObjectStore('rides', { keyPath: 'sessionId' });
      db.createObjectStore('rideChunks', { keyPath: ['sessionId', 'revision'] });
      if (event.oldVersion < 2) db.createObjectStore('settings');
      if (event.oldVersion >= 1) return;
      db.createObjectStore('items', { keyPath: 'id' });
      const versions = db.createObjectStore('versions', { keyPath: ['id', 'version'] });
      versions.createIndex('sourceId', 'content.sourceId');
      versions.createIndex('routeId', 'content.routeId');
    };
    const db = await request(opening);
    db.onversionchange = () => db.close();
    return { ok: true, value: repository(db) };
  } catch {
    return failure('storage-failed');
  }
}
