import type { SavedSettings } from '../ports/library';
import type { ReplaySelection, ReplayBlock } from '../../domain/workout/replay-blocks';
import { getDefaultCourse } from '../../domain/route/default-course';
import { indexRoute } from '../../domain/route/route';
import type { LibraryContent, LibraryItem, LibraryRepository, LibraryResult } from '../ports/library';
import type { CoursePreview, DecodeCourse } from '../ports/route-import';

export interface RouteEntry {
  readonly id: string;
  readonly name: string;
  readonly version?: number;
  readonly kind: 'builtin' | 'route' | 'source';
}

export type RouteLibraryResult<T> = LibraryResult<T> | { readonly ok: false;
  readonly error: { readonly code: 'unsupported-format' | 'unusable-course' } };

type SavedWorkout = Extract<LibraryContent, { kind: 'workout' }>;

export interface RouteLibrary {
  readonly builtin: RouteEntry;
  readonly defaultPreview: CoursePreview;
  list(): Promise<LibraryResult<readonly RouteEntry[]>>;
  listWorkouts(): Promise<LibraryResult<readonly LibraryItem[]>>;
  workout(item: LibraryItem): Promise<LibraryResult<SavedWorkout>>;
  preview(entry: RouteEntry): Promise<RouteLibraryResult<CoursePreview>>;
  settings(): Promise<LibraryResult<SavedSettings | null>>;
  saveReplay(entry: RouteEntry, name: string, selection: ReplaySelection, blocks: readonly ReplayBlock[]): Promise<LibraryResult<unknown>>;
  importFile(file: File): Promise<RouteLibraryResult<RouteEntry>>;
}

export function createRouteLibrary(repo: LibraryRepository, decode: DecodeCourse): RouteLibrary {
  const course = getDefaultCourse();
  const builtin: RouteEntry = { id: course.id, name: course.name, kind: 'builtin' };
  const defaultPreview = { segments: [course.route], options: { freeRide: true, replay: false } };
  return {
    builtin, defaultPreview, settings: repo.loadSettings,
    async saveReplay(entry, name, selection, blocks) {
      const row = await repo.read(entry.id, entry.version ?? 1);
      if (!row.ok) return row;
      if (row.value.kind === 'workout') return { ok: false, error: { code: 'invalid-entry' } };
      const sourceId = row.value.kind === 'source' ? entry.id : row.value.sourceId;
      return repo.save(crypto.randomUUID(), name, 0, { kind: 'workout', type: 'replay', sourceId,
        ...(row.value.kind === 'route' && { routeId: entry.id, routeVersion: entry.version ?? 1 }), selection, blocks });
    },
    async list() {
      const items = await repo.list();
      return items.ok ? { ok: true, value: [builtin, ...items.value.flatMap(item =>
        item.kind === 'workout' ? [] : [{ id: item.id, name: item.name, kind: item.kind, version: item.version }])] } : items;
    },
    async listWorkouts() {
      const items = await repo.list();
      return items.ok ? { ok: true, value: items.value.filter(item => item.kind === 'workout') } : items;
    },
    async workout(item) {
      const row = await repo.read(item.id, item.version);
      if (!row.ok) return row;
      return row.value.kind === 'workout' ? { ok: true, value: row.value }
        : { ok: false, error: { code: 'invalid-entry' } };
    },
    async preview(entry) {
      if (entry.kind === 'builtin') return { ok: true, value: defaultPreview };
      const row = await repo.read(entry.id, entry.version);
      if (!row.ok) return row;
      if (row.value.kind === 'source') return decode(row.value.bytes, row.value.format);
      if (row.value.kind !== 'route') return { ok: false, error: { code: 'invalid-entry' } };
      const route = indexRoute(row.value.points);
      if (!route.ok) return { ok: false, error: { code: 'unusable-course' } };
      const source = await repo.read(row.value.sourceId);
      if (!source.ok) return source;
      if (source.value.kind !== 'source') return { ok: false, error: { code: 'invalid-entry' } };
      const original = await decode(source.value.bytes, source.value.format);
      return { ok: true, value: { segments: [route.value], replaySource: original.ok ? original.value.replaySource : undefined,
        options: { freeRide: true, replay: original.ok && original.value.options.replay } } };
    },
    async importFile(file) {
      const format = file.name.split('.').at(-1)?.toLowerCase();
      if (format !== 'fit' && format !== 'gpx') return { ok: false, error: { code: 'unsupported-format' } };
      const result = await decode(file, format);
      if (!result.ok) return result;
      const saved = await repo.save(crypto.randomUUID(), file.name, 0, { kind: 'source', format, bytes: file });
      return saved.ok ? { ok: true, value: { id: saved.value.id, name: saved.value.name, version: saved.value.version, kind: 'source' } } : saved;
    },
  };
}
