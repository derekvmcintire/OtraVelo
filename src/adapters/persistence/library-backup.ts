import type { LibraryContent, LibraryItem, LibraryRepository, LibraryResult } from '../../application/ports/library';
import { summarizeDistance, type RecordedActivity } from '../../application/ports/recorded-activity';
import type { RideCheckpoint } from '../../application/ports/ride-journal';
import { validRiderProfile, validRiderSettings } from '../../domain/profile/rider-settings';
import { validCheckpoint, validChunk } from './indexed-ride-journal';
import { request, transact } from './indexed-transaction';
import { withRestoreLock } from './ride-journal-locks';

const storeNames = ['items', 'versions', 'settings', 'rides', 'rideChunks'] as const;
type Store = typeof storeNames[number];
type Snapshot = Record<Store, unknown[]>;
type Version = { id: string; version: number; content: LibraryContent };
type Validators = {
  item(value: unknown): value is LibraryItem;
  content(value: unknown): value is LibraryContent;
  replayRoute(content: Extract<LibraryContent, { routeId: string }>, route: unknown): boolean;
};
const invalid = { ok: false, error: { code: 'invalid-entry' } } as const;

function object(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function revision(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
}
function isSnapshot(v: unknown): v is Snapshot {
  return object(v) && storeNames.every(name => Array.isArray(v[name]));
}
async function digest(data: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}
async function encodeVersion(value: unknown): Promise<unknown> {
  if (!object(value) || !object(value.content) || value.content.kind !== 'source') return value;
  const blob = value.content.bytes;
  if (!(blob instanceof Blob)) throw new Error('Invalid source bytes');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  // Encode aligned chunks to avoid spreading a whole ride file onto the call stack.
  const parts: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 24576) {
    parts.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + 24576))));
  }
  return { ...value, content: { ...value.content, bytes: parts.join(''), mimeType: blob.type } };
}
function decodeVersion(value: unknown, valid: Validators): Version | null {
  if (!object(value) || typeof value.id !== 'string' || !revision(value.version) || !object(value.content)) return null;
  let content = value.content;
  if (content.kind === 'source') {
    if (typeof content.bytes !== 'string' || typeof content.mimeType !== 'string') return null;
    const bytes = Uint8Array.from(atob(content.bytes), ch => ch.charCodeAt(0));
    content = { kind: 'source', format: content.format, bytes: new Blob([bytes], { type: content.mimeType }) };
  }
  return valid.content(content) ? { id: value.id, version: value.version, content } : null;
}
function decodeLibrary(data: Snapshot, valid: Validators): boolean {
  if (!data.items.every(valid.item)) return false;
  const items = new Map(data.items.map(item => [item.id, item]));
  if (items.size !== data.items.length) return false;
  const byId = new Map<string, Map<number, Version>>();
  const decoded: Version[] = [];
  for (const raw of data.versions) {
    const row = decodeVersion(raw, valid);
    if (!row) return false;
    const item = items.get(row.id);
    if (!item || row.content.kind !== item.kind || row.version > item.version) return false;
    const versions = byId.get(row.id) ?? new Map<number, Version>();
    if (versions.has(row.version)) return false;
    versions.set(row.version, row);
    byId.set(row.id, versions);
    decoded.push(row);
  }
  if (data.items.some(item => byId.get(item.id)?.size !== item.version || (item.kind === 'source' && item.version !== 1))) return false;
  for (const { content } of decoded) {
    if ('sourceId' in content && items.get(content.sourceId)?.kind !== 'source') return false;
    if ('routeId' in content
      && !valid.replayRoute(content, byId.get(content.routeId)?.get(content.routeVersion))) return false;
  }
  data.versions = decoded;
  return data.settings.length <= 1 && data.settings.every(row => object(row) && revision(row.revision) && validRiderSettings(row.settings));
}

// Older rides summed fractional clock deltas. Allow a nanosecond of arithmetic drift.
const timingToleranceMs = 1e-6;
type Chunk = Pick<RecordedActivity, 'samples' | 'timerEvents'>;

function validPosition(position: unknown): boolean {
  return object(position) && typeof position.latitudeDeg === 'number' && Math.abs(position.latitudeDeg) <= 90
    && typeof position.longitudeDeg === 'number' && Math.abs(position.longitudeDeg) <= 180
    && (position.elevationM === null || Number.isFinite(position.elevationM))
    && (position.gradeRatio === null || Number.isFinite(position.gradeRatio))
    && typeof position.cumulativeDistanceM === 'number' && Number.isFinite(position.cumulativeDistanceM)
    && position.cumulativeDistanceM >= 0 && (position.direction === 'forward' || position.direction === 'reverse');
}

function validTimeline(ride: RideCheckpoint, chunks: Chunk[]): boolean {
  const { startedAtMs, endedAtMs, startedAtUtcMs, activeDurationMs, profileSnapshot: profile } = ride.timing;
  if (!Number.isFinite(new Date(startedAtUtcMs).getTime())) return false;
  if (profile !== undefined && (!validRiderProfile(profile)
    || !revision(profile.presetVersion) || !Number.isFinite(profile.dragAreaM2) || profile.dragAreaM2 <= 0
    || !Number.isFinite(profile.rollingResistanceRatio) || profile.rollingResistanceRatio <= 0)) return false;
  const elapsedMs = endedAtMs - startedAtMs;
  const samples = chunks.flatMap(chunk => chunk.samples);
  if (ride.distanceSummary !== undefined) {
    const summary = summarizeDistance(samples);
    if (summary?.distanceM !== ride.distanceSummary?.distanceM || summary?.incomplete !== ride.distanceSummary?.incomplete) return false;
  }
  const events = chunks.flatMap(chunk => chunk.timerEvents);
  if (events[0]?.type !== 'start' || events[0].wallOffsetMs !== 0) return false;
  // Recovery closes an unfinished timer at the last durable checkpoint.
  if (events.at(-1)?.type === 'start' && ride.status !== 'completed') {
    events.push({ type: 'stop', wallOffsetMs: elapsedMs, sampleCount: samples.length });
  }
  let count = 0, wallMs = 0, activeMs = 0;
  for (let i = 0; i < events.length; i += 2) {
    const start = events[i], stop = events[i + 1];
    if (start.type !== 'start' || start.sampleCount !== count || start.wallOffsetMs < wallMs
      || stop?.type !== 'stop' || stop.sampleCount < count || stop.sampleCount > samples.length
      || stop.wallOffsetMs < start.wallOffsetMs || stop.wallOffsetMs > elapsedMs) return false;
    wallMs = start.wallOffsetMs;
    for (; count < stop.sampleCount; count++) {
      const sample = samples[count];
      if (sample.wallOffsetMs < wallMs || sample.wallOffsetMs > stop.wallOffsetMs
        || sample.activeOffsetMs > activeDurationMs || sample.activeOffsetMs < (samples[count - 1]?.activeOffsetMs ?? 0)
        || Math.abs(sample.activeOffsetMs - (activeMs + sample.wallOffsetMs - start.wallOffsetMs)) > timingToleranceMs
        || (sample.routePosition !== undefined && !validPosition(sample.routePosition))) return false;
      wallMs = sample.wallOffsetMs;
    }
    activeMs += stop.wallOffsetMs - start.wallOffsetMs;
    wallMs = stop.wallOffsetMs;
  }
  return count === samples.length && Math.abs(activeDurationMs - activeMs) <= timingToleranceMs;
}

function validHistory(data: Snapshot): boolean {
  if (!data.rides.every(validCheckpoint)) return false;
  const rides = new Map(data.rides.map(ride => [ride.sessionId, ride]));
  if (rides.size !== data.rides.length) return false;
  const chunks = new Map<string, Map<number, Chunk>>();
  for (const row of data.rideChunks) {
    if (!object(row)) return false;
    const { sessionId, revision: chunkRevision } = row;
    if (typeof sessionId !== 'string' || !revision(chunkRevision) || !validChunk(row)) return false;
    const ride = rides.get(sessionId);
    if (!ride || chunkRevision > ride.revision) return false;
    const revisions = chunks.get(sessionId) ?? new Map<number, Chunk>();
    if (revisions.has(chunkRevision)) return false;
    revisions.set(chunkRevision, row);
    chunks.set(sessionId, revisions);
  }
  return data.rides.every(ride => {
    const revisions = chunks.get(ride.sessionId);
    return revisions?.size === ride.revision
      && validTimeline(ride, Array.from({ length: ride.revision }, (_, i) => revisions.get(i + 1)!));
  });
}

export function indexedBackup(db: IDBDatabase, valid: Validators): LibraryRepository['backup'] {
  return {
    async exportFile() {
      const result = await transact<Snapshot>(db, [...storeNames], 'readonly', async tx => {
        const [items, versions, settings, rides, rideChunks] = await Promise.all(
          storeNames.map(name => request(tx.objectStore(name).getAll())));
        return { ok: true, value: { items, versions, settings, rides, rideChunks } };
      });
      if (!result.ok) return result;
      try {
        const data = JSON.stringify({ ...result.value, versions: await Promise.all(result.value.versions.map(encodeVersion)) });
        const envelope = { format: 'otravelo-library', version: 1, sha256: await digest(data), data };
        return { ok: true, value: new Blob([JSON.stringify(envelope)], { type: 'application/json' }) };
      } catch { return { ok: false, error: { code: 'storage-failed' } }; }
    },
    restoreFile(file): Promise<LibraryResult<void>> {
      return withRestoreLock(globalThis.navigator?.locks, async () => {
        let data: Snapshot;
        try {
          const envelope: unknown = JSON.parse(await file.text());
          if (!object(envelope) || envelope.format !== 'otravelo-library' || envelope.version !== 1
            || typeof envelope.data !== 'string' || await digest(envelope.data) !== envelope.sha256) return invalid;
          const decoded: unknown = JSON.parse(envelope.data);
          if (!isSnapshot(decoded) || !decodeLibrary(decoded, valid) || !validHistory(decoded)) return invalid;
          data = decoded;
        } catch { return invalid; }
        return transact<void>(db, [...storeNames], 'readwrite', async tx => {
          for (const name of storeNames) {
            const store = tx.objectStore(name);
            await request(store.clear());
            for (const row of data[name]) {
              await request(name === 'settings' ? store.add(row, 'rider') : store.add(row));
            }
          }
          return { ok: true, value: undefined };
        });
      });
    },
  };
}
