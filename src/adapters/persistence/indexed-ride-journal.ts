import { summarizeDistance, type RecordedActivity, type RecordedRideSample, type RecordedTimerEvent } from '../../application/ports/recorded-activity';
import type { RideCheckpoint, RideJournal } from '../../application/ports/ride-journal';
import { request, transact } from './indexed-transaction';

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}
function finite(value: unknown): value is number { return typeof value === 'number' && Number.isFinite(value); }
function nullable(value: unknown): boolean { return value === null || finite(value); }
function validLaps(value: unknown, activeMs: number): boolean {
  if (value === undefined) return true;
  if (!object(value) || value.version !== 1 || !Array.isArray(value.laps)) return false;
  let durationMs = 0;
  for (const [index, lap] of value.laps.entries()) {
    if (!object(lap) || lap.number !== index + 1 || !finite(lap.durationMs) || lap.durationMs <= 0
      || (lap.averagePowerW !== null && (!finite(lap.averagePowerW) || lap.averagePowerW < 0))) return false;
    durationMs += lap.durationMs;
  }
  return Math.abs(durationMs - activeMs) <= 1e-6;
}
function timing(value: unknown): value is RideCheckpoint['timing'] {
  return object(value) && finite(value.startedAtMs) && finite(value.endedAtMs) && finite(value.startedAtUtcMs)
    && finite(value.activeDurationMs) && value.activeDurationMs >= 0 && value.activeDurationMs <= value.endedAtMs - value.startedAtMs
    && validLaps(value.lapBreakdown, value.activeDurationMs);
}
export function validCheckpoint(value: unknown): value is RideCheckpoint {
  return object(value) && typeof value.sessionId === 'string' && value.sessionId.length > 0
    && finite(value.revision) && Number.isSafeInteger(value.revision) && value.revision >= 1
    && (value.distanceSummary === undefined || value.distanceSummary === null
      || (object(value.distanceSummary) && finite(value.distanceSummary.distanceM)
        && value.distanceSummary.distanceM >= 0 && typeof value.distanceSummary.incomplete === 'boolean'))
    && (value.status === 'recording' || value.status === 'completed' || value.status === 'recovered') && timing(value.timing);
}
function sample(value: unknown): value is RecordedRideSample {
  return object(value) && finite(value.wallOffsetMs) && value.wallOffsetMs >= 0 && finite(value.activeOffsetMs)
    && value.activeOffsetMs >= 0 && value.activeOffsetMs <= value.wallOffsetMs && finite(value.observedAtMs)
    && (value.cumulativeDistanceM === undefined || (finite(value.cumulativeDistanceM) && value.cumulativeDistanceM >= 0))
    && nullable(value.selectedPowerW) && nullable(value.plannedTargetW) && nullable(value.cadenceRpm) && nullable(value.heartRateBpm);
}
function event(value: unknown): value is RecordedTimerEvent {
  return object(value) && (value.type === 'start' || value.type === 'stop') && finite(value.wallOffsetMs)
    && value.wallOffsetMs >= 0 && finite(value.sampleCount) && Number.isSafeInteger(value.sampleCount) && value.sampleCount >= 0;
}
export function validChunk(value: unknown): value is Pick<RecordedActivity, 'samples' | 'timerEvents'> {
  return object(value) && Array.isArray(value.samples) && value.samples.every(sample)
    && Array.isArray(value.timerEvents) && value.timerEvents.every(event);
}
const invalid = { ok: false, error: { code: 'invalid-entry' } } as const;
const missing = { ok: false, error: { code: 'missing-entry' } } as const;
const conflict = { ok: false, error: { code: 'version-conflict' } } as const;

export function indexedRideJournal(db: IDBDatabase): RideJournal {
  const stores = ['rides', 'rideChunks'];
  return {
    list: () => transact(db, ['rides'], 'readonly', async tx => {
      const rows: unknown[] = await request(tx.objectStore('rides').getAll());
      return rows.every(validCheckpoint) ? { ok: true, value: rows } : invalid;
    }),
    append: (id, revision, delta, complete) => transact(db, stores, 'readwrite', async tx => {
      const { samples, timerEvents, ...times } = structuredClone(delta);
      if (!id.trim() || !timing(times) || !validChunk({ samples, timerEvents })) return invalid;
      const rides = tx.objectStore('rides');
      const previous: unknown = await request(rides.get(id));
      if (previous !== undefined && !validCheckpoint(previous)) return invalid;
      if ((previous?.revision ?? 0) !== revision || (previous && previous.status !== 'recording')) return conflict;
      if (previous && (previous.timing.startedAtUtcMs !== times.startedAtUtcMs || previous.timing.startedAtMs !== times.startedAtMs
        || previous.timing.endedAtMs > times.endedAtMs || previous.timing.activeDurationMs > times.activeDurationMs)) return invalid;
      // A delta alone cannot summarize the earlier chunks of a legacy ride.
      const next: RideCheckpoint = {
        sessionId: id, revision: revision + 1, status: complete ? 'completed' : 'recording', timing: times,
        ...(!previous || previous.distanceSummary !== undefined
          ? { distanceSummary: summarizeDistance(samples, previous?.distanceSummary) } : {}),
      };
      await request(tx.objectStore('rideChunks').add({ sessionId: id, revision: next.revision, samples, timerEvents }));
      await request(rides.put(next));
      return { ok: true, value: next };
    }),
    recover: (id, revision) => transact(db, ['rides'], 'readwrite', async tx => {
      const rides = tx.objectStore('rides');
      const row: unknown = await request(rides.get(id));
      if (row === undefined) return missing;
      if (!validCheckpoint(row)) return invalid;
      if (row.status !== 'recording') return { ok: true, value: row };
      if (row.revision !== revision) return conflict;
      const recovered: RideCheckpoint = { ...row, status: 'recovered' };
      await request(rides.put(recovered));
      return { ok: true, value: recovered };
    }),
    read: id => transact(db, stores, 'readonly', async tx => {
      const row: unknown = await request(tx.objectStore('rides').get(id));
      if (row === undefined) return missing;
      if (!validCheckpoint(row)) return invalid;
      const range = IDBKeyRange.bound([id, 1], [id, row.revision]);
      const rows: unknown[] = await request(tx.objectStore('rideChunks').getAll(range));
      if (rows.length !== row.revision || !rows.every(validChunk)) return invalid;
      const samples = rows.flatMap(part => part.samples);
      const timerEvents = rows.flatMap(part => part.timerEvents);
      if (row.status === 'recovered' && timerEvents.at(-1)?.type === 'start') {
        timerEvents.push({ type: 'stop', sampleCount: samples.length, wallOffsetMs: row.timing.endedAtMs - row.timing.startedAtMs });
      }
      return { ok: true, value: { checkpoint: row, activity: { ...row.timing, samples, timerEvents } } };
    }),
  };
}
