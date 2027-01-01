import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { createManualClock } from '../../src/adapters/manual-clock';
import { openIndexedLibrary } from '../../src/adapters/persistence/indexed-library';
import type { LibraryResult } from '../../src/application/ports/library';
import { journalRide } from '../../src/application/ride/journaled-ride';
import { createRideSessionController } from '../../src/application/ride/ride-session';

function value<T>(result: LibraryResult<T>): T {
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}
const observation = (observedAtMs: number) => ({ selectedPowerW: 185, plannedTargetW: 200,
  observedAtMs, cadenceRpm: null, heartRateBpm: null });

it('recovers only the durable five of seven seconds and closes its timer once', async () => {
  const name = crypto.randomUUID();
  const db = value(await openIndexedLibrary(name));
  const clock = createManualClock();
  const ride = journalRide('interrupted', clock, createRideSessionController(clock, null), db.journal);
  value(await ride.dispatch({ type: 'start' }));
  for (let i = 0; i < 7; i++) {
    clock.advanceBy(1000);
    value(await ride.recordSample(observation(clock.nowMs())));
  }
  db.close();
  const reopened = value(await openIndexedLibrary(name));
  const [checkpoint] = value(await reopened.journal.list());
  expect(checkpoint).toMatchObject({ status: 'recording', revision: 2, timing: { endedAtMs: 5000 } });
  expect(await reopened.journal.recover('interrupted', 1)).toMatchObject({ error: { code: 'version-conflict' } });
  for (let i = 0; i < 2; i++) expect(value(await reopened.journal.recover('interrupted', 2)).status).toBe('recovered');
  const { activity } = value(await reopened.journal.read('interrupted'));
  expect(activity.activeDurationMs).toBe(5000);
  expect(activity.samples).toHaveLength(5);
  expect(activity.samples.at(-1)).toMatchObject({ selectedPowerW: 185, plannedTargetW: 200, wallOffsetMs: 5000 });
  expect(activity.timerEvents).toEqual([{ type: 'start', sampleCount: 0, wallOffsetMs: 0 },
    { type: 'stop', sampleCount: 5, wallOffsetMs: 5000 }]);
  expect(await reopened.journal.append('interrupted', 2, activity, true)).toMatchObject({ error: { code: 'version-conflict' } });
  reopened.close();
});

it('rolls back an interrupted final save and retries without duplicate chunks, activities or timer events', async () => {
  const db = value(await openIndexedLibrary(crypto.randomUUID()));
  const clock = createManualClock();
  const original = createRideSessionController(clock, null);
  const ride = journalRide('retry', clock, original, db.journal);
  const start = ride.dispatch({ type: 'start' });
  clock.advanceBy(500);
  const sample = ride.recordSample(observation(clock.nowMs()));
  const pause = ride.dispatch({ type: 'pause' });
  clock.advanceBy(1500);
  const resume = ride.dispatch({ type: 'resume' });
  for (const result of await Promise.all([start, sample, pause, resume])) value(result);
  clock.advanceBy(100);
  value(await ride.recordSample(observation(clock.nowMs())));
  const failure = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new Error('Synthetic quota failure'); });
  try { expect(await ride.dispatch({ type: 'end' })).toMatchObject({ error: { code: 'storage-failed' } }); }
  finally { failure.mockRestore(); }
  expect(value(await db.journal.read('retry')).activity.samples).toHaveLength(1);
  clock.advanceBy(1000);
  const ends = await Promise.all([ride.dispatch({ type: 'end' }), ride.dispatch({ type: 'end' })]);
  expect(ends.map(value)).toEqual([expect.objectContaining({ status: 'completed', revision: 4 }), value(ends[0])]);
  expect(value(await db.journal.list())).toHaveLength(1);
  expect(value(await db.journal.read('retry')).activity).toEqual(original.getRecordedActivity());
  db.close();
});

it('adds journal stores to a v2 library without losing the existing original file or settings', async () => {
  const name = crypto.randomUUID();
  await new Promise<void>((resolve, reject) => {
    const opening = indexedDB.open(name, 2);
    opening.onupgradeneeded = () => {
      const db = opening.result;
      db.createObjectStore('items', { keyPath: 'id' }).add({ id: 'src', name: 'Original', kind: 'source', version: 1 });
      db.createObjectStore('versions', { keyPath: ['id', 'version'] }).add({ id: 'src', version: 1,
        content: { kind: 'source', format: 'fit', bytes: new Blob(['original']) } });
      db.createObjectStore('settings').put({ revision: 1, settings: {
        profile: { ftpW: 250, riderMassKg: 70, bikeMassKg: 8, units: 'metric', bikeType: 'road' },
        preferences: { replay: { scalePct: 100, averagingMs: 30000, mode: 'erg' },
          custom: { scalePct: 90, mode: 'manual' }, free: { difficultyPct: 50, mode: 'terrain' } },
      } }, 'rider');
    };
    opening.onsuccess = () => { opening.result.close(); resolve(); };
    opening.onerror = () => reject(opening.error);
  });
  const db = value(await openIndexedLibrary(name));
  expect(value(await db.journal.list())).toEqual([]);
  expect(value(await db.loadSettings())?.settings.profile.ftpW).toBe(250);
  const source = value(await db.read('src'));
  expect(source.kind === 'source' && await source.bytes.text()).toBe('original');
  db.close();
});

it('checkpoints and reopens a minute of fractional ticks in order after repeated saves', async () => {
  const name = crypto.randomUUID();
  const db = value(await openIndexedLibrary(name));
  const clock = createManualClock();
  clock.advanceBy(3001.3);
  const ride = journalRide('fractional', clock, createRideSessionController(clock, null), db.journal);
  value(await ride.dispatch({ type: 'start' }));
  const times: number[] = [];
  for (let i = 1; i <= 119; i++) {
    const atMs = (30013 + 5000 * i + i % 7) / 10;
    times.push(atMs);
    clock.advanceBy(atMs - clock.nowMs());
    value(await ride.recordSample(observation(atMs)));
  }
  expect(value(await db.journal.read('fractional')).activity.samples.length).toBeGreaterThan(100);
  clock.advanceBy(63001.3 - clock.nowMs());
  const saved = value(await ride.dispatch({ type: 'end' }));
  expect(value(await ride.dispatch({ type: 'end' }))).toEqual(saved);
  db.close();

  const reopened = value(await openIndexedLibrary(name));
  expect(value(await reopened.journal.list())).toEqual([saved]);
  const { activity } = value(await reopened.journal.read('fractional'));
  expect(activity.activeDurationMs).toBe(60_000);
  expect(activity.endedAtMs - activity.startedAtMs).toBe(60_000);
  expect(activity.samples.map(sample => sample.observedAtMs)).toEqual(times);
  activity.samples.forEach((sample, i) => {
    expect(sample.activeOffsetMs).toBe(sample.wallOffsetMs);
    expect(sample.wallOffsetMs).toBeCloseTo(times[i] - 3001.3, 2);
  });
  expect(activity.timerEvents).toEqual([
    { type: 'start', sampleCount: 0, wallOffsetMs: 0 },
    { type: 'stop', sampleCount: 119, wallOffsetMs: 60_000 },
  ]);
  reopened.close();
});

it('excludes a fractional pause and rejects a full second of excess active time', async () => {
  const db = value(await openIndexedLibrary(crypto.randomUUID()));
  const clock = createManualClock();
  clock.advanceBy(3001.3);
  const ride = journalRide('paused', clock, createRideSessionController(clock, null), db.journal);
  value(await ride.dispatch({ type: 'start' }));
  clock.advanceBy(500.2);
  value(await ride.dispatch({ type: 'pause' }));
  clock.advanceBy(1000.5);
  value(await ride.dispatch({ type: 'resume' }));
  clock.advanceBy(499.8);
  value(await ride.recordSample(observation(clock.nowMs())));
  value(await ride.dispatch({ type: 'end' }));
  const { activity } = value(await db.journal.read('paused'));
  expect(activity.activeDurationMs).toBeCloseTo(1000, 2);
  expect(activity.samples[0].activeOffsetMs).toBe(activity.activeDurationMs);
  expect(activity.samples[0].wallOffsetMs).toBeCloseTo(2000.5, 2);
  const invalid = { ...activity, activeDurationMs: activity.endedAtMs - activity.startedAtMs + 1000 };
  expect(await db.journal.append('invalid', 0, invalid, true)).toMatchObject({ error: { code: 'invalid-entry' } });
  db.close();
});

it('accepts legacy timing and rejects inconsistent lap snapshots', async () => {
  const db = value(await openIndexedLibrary(crypto.randomUUID()));
  const delta = { startedAtMs: 0, startedAtUtcMs: 1000, endedAtMs: 1000, activeDurationMs: 1000,
    samples: [], timerEvents: [] };
  const lap = { number: 1, durationMs: 1000, averagePowerW: 0 };
  for (const invalid of [{ ...lap, durationMs: 999 }, { ...lap, number: 2 }, { ...lap, averagePowerW: -1 }]) {
    expect(await db.journal.append('legacy', 0, { ...delta, lapBreakdown: { version: 1, laps: [invalid] } }, true))
      .toMatchObject({ error: { code: 'invalid-entry' } });
  }
  value(await db.journal.append('legacy', 0, delta, true));
  expect(value(await db.journal.read('legacy')).activity.lapBreakdown).toBeUndefined();
  db.close();
});
