import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { openIndexedLibrary } from '../../src/adapters/persistence/indexed-library';
import { workoutIntervalAt } from '../../src/domain/workout/replay-blocks';
import { resolveIntervals } from '../../src/domain/workout/custom-intervals';
import type { WorkoutInterval } from '../../src/domain/workout/custom-intervals';

it('reopens ordered interval definitions and resolves only percentage targets against current FTP', async () => {
  const dbName = crypto.randomUUID();
  const db = await openIndexedLibrary(dbName);
  if (!db.ok) throw new Error(db.error.code);
  const intervals: WorkoutInterval[] = [{ durationMs: 30_000, unit: 'percent-ftp', target: 88 },
    { durationMs: 2_000, unit: 'watts', target: 150 }, { durationMs: 500, unit: 'watts', target: 0 }];
  expect((await db.value.save('one', 'Tempo', 0, { kind: 'workout', type: 'custom', intervals })).ok).toBe(true);
  db.value.close();
  const reopened = await openIndexedLibrary(dbName);
  if (!reopened.ok) throw new Error(reopened.error.code);
  const row = await reopened.value.read('one');
  if (!row.ok || row.value.kind !== 'workout' || row.value.type !== 'custom') throw new Error('Missing workout');
  expect(row.value.intervals).toEqual(intervals);
  const plan = resolveIntervals(row.value.intervals, 250);
  expect(workoutIntervalAt(plan, 29_999)?.targetW).toBe(220);
  expect(workoutIntervalAt(plan, 30_000)?.targetW).toBe(150);
  for (const [ftp, targetW] of [[250, 220], [300, 264], [null, null]] as const) {
    expect(resolveIntervals(row.value.intervals, ftp)).toEqual([{ durationMs: 30_000, targetW },
      { durationMs: 2_000, targetW: 150 }, { durationMs: 500, targetW: 0 }]);
  }
  expect(resolveIntervals([intervals[0]], 250)).toEqual([{ durationMs: 30_000, targetW: 220 }]);
  expect(await reopened.value.save('one', 'Empty', 1, { kind: 'workout', type: 'custom', intervals: [] }))
    .toMatchObject({ error: { code: 'invalid-entry' } });
  reopened.value.close();
});
