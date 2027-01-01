import 'fake-indexeddb/auto';
import { openIndexedLibrary } from '../../src/adapters/persistence/indexed-library';
import type { LibraryResult } from '../../src/application/ports/library';
import { expect, it, vi } from 'vitest';
import { historyRange, historyTotals } from '../../src/application/ride/history-period';
import type { RideCheckpoint, RideJournal } from '../../src/application/ports/ride-journal';
import { createRouteCursor } from '../../src/domain/route/route-cursor';
import { createRouteSection } from '../../src/domain/route/route';
import { getDefaultCourse } from '../../src/domain/route/default-course';

it('assigns finalized rides to local calendar periods by start time and flags missing distance', async () => {
  const today = new Date(2025, 2, 5);
  const checkpoint = (day: Date, status: RideCheckpoint['status']): RideCheckpoint => ({
    sessionId: day.toISOString(), revision: 1, status,
    timing: { startedAtUtcMs: +day, startedAtMs: 0, endedAtMs: 60_000, activeDurationMs: 60_000 },
  });
  const rows = [checkpoint(new Date(2025, 2, 3), 'completed'), checkpoint(new Date(2025, 2, 2, 23, 59), 'recovered'),
    checkpoint(new Date(2025, 1, 28), 'completed'), checkpoint(new Date(2024, 11, 31), 'completed'),
    checkpoint(today, 'recording')];
  const route = getDefaultCourse().route;
  const section = createRouteSection(route, 0, route.lengthM);
  if (!section.ok) throw new Error(section.error.code);
  const sample = { routePosition: createRouteCursor(section.value).advance(100), selectedPowerW: 0, plannedTargetW: null,
    heartRateBpm: null, cadenceRpm: null, observedAtMs: 0, activeOffsetMs: 0, wallOffsetMs: 0 };
  const read: RideJournal['read'] = async id => {
    const row = rows.find(row => row.sessionId === id)!;
    return { ok: true, value: { checkpoint: row, activity: { ...row.timing, timerEvents: [],
      samples: row.status === 'recovered' ? [] : [sample] } } };
  };
  expect(await historyTotals(rows, historyRange('week', today), read)).toEqual({
    count: 1, activeMs: 60_000, distanceM: 100, incomplete: false,
  });
  expect(await historyTotals(rows, historyRange('month', today), read)).toEqual({
    count: 2, activeMs: 120_000, distanceM: 100, incomplete: true,
  });
  expect(await historyTotals(rows, historyRange('year', today), read)).toEqual({
    count: 3, activeMs: 180_000, distanceM: 200, incomplete: true,
  });
  expect(await historyTotals(rows, historyRange('week', new Date(2025, 2, 10)), read)).toEqual({
    count: 0, activeMs: 0, distanceM: 0, incomplete: false,
  });
});

function value<T>(result: LibraryResult<T>): T {
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

const today = new Date(2025, 2, 5);
const timing = { startedAtUtcMs: +today, startedAtMs: 0, endedAtMs: 1000, activeDurationMs: 1000 };
const observation = { selectedPowerW: 0, plannedTargetW: null, heartRateBpm: null, cadenceRpm: null,
  observedAtMs: 0, activeOffsetMs: 0, wallOffsetMs: 0 };
const start = { type: 'start', sampleCount: 0, wallOffsetMs: 0 } as const;
const stop = { type: 'stop', sampleCount: 1, wallOffsetMs: 1000 } as const;

it('totals 200 saved rides without reading recordings and still opens a ride with samples', async () => {
  const db = value(await openIndexedLibrary(crypto.randomUUID()));
  for (let i = 0; i < 200; i++) {
    value(await db.journal.append(String(i), 0, { ...timing, startedAtUtcMs: +new Date(2025, 0, i + 1),
      samples: [{ ...observation, cumulativeDistanceM: i }], timerEvents: [start, stop] }, true));
  }
  const read = vi.spyOn(db.journal, 'read');
  expect(await historyTotals(value(await db.journal.list()), historyRange('year', today), read)).toEqual({
    count: 200, activeMs: 200000, distanceM: 19900, incomplete: false,
  });
  expect(read).not.toHaveBeenCalled();
  expect(value(await db.journal.read('27')).activity.samples).toEqual([{ ...observation, cumulativeDistanceM: 27 }]);
  db.close();
});

it('retains partial distance across checkpoints, recovery and restore for each period', async () => {
  const db = value(await openIndexedLibrary(crypto.randomUUID()));
  for (const id of ['zero', 'partial', 'unfinished', 'outside']) {
    const completed = id === 'zero' || id === 'outside';
    value(await db.journal.append(id, 0, { ...timing, startedAtUtcMs: id === 'outside' ? +new Date(2024, 11, 31) : +today,
      samples: [{ ...observation, cumulativeDistanceM: id === 'zero' ? 0 : 42 }], timerEvents: completed ? [start, stop] : [start] }, completed));
  }
  value(await db.journal.append('partial', 1, { ...timing, samples: [observation], timerEvents: [] }, false));
  value(await db.journal.recover('partial', 2));
  value(await db.backup.restoreFile(value(await db.backup.exportFile())));
  const rows = value(await db.journal.list());
  const read = vi.spyOn(db.journal, 'read');
  for (const period of ['week', 'month', 'year'] as const) {
    expect(await historyTotals(rows, historyRange(period, today), read)).toEqual({
      count: 2, activeMs: 2000, distanceM: 42, incomplete: true,
    });
  }
  expect(read).not.toHaveBeenCalled();
  db.close();
});

it('reads only legacy recordings and retains timing when a read fails', async () => {
  const row = { sessionId: 'legacy', status: 'completed', revision: 1, timing } as const;
  const rows = [row, { ...row, sessionId: 'failed' }, { ...row, sessionId: 'empty', distanceSummary: null },
    { ...row, sessionId: 'zero', distanceSummary: { distanceM: 0, incomplete: false } }];
  const read = vi.fn<RideJournal['read']>().mockResolvedValueOnce({ ok: true, value: { checkpoint: row,
    activity: { ...timing, samples: [{ ...observation, cumulativeDistanceM: 15 }], timerEvents: [start, stop] } } })
    .mockResolvedValue({ ok: false, error: { code: 'missing-entry' } });
  const range = historyRange('week', today);
  expect(await historyTotals(rows.slice(3), range, read)).toMatchObject({ distanceM: 0, incomplete: false });
  expect(await historyTotals(rows.slice(2), range, read)).toMatchObject({ distanceM: 0, incomplete: true });
  expect(await historyTotals(rows, range, read)).toEqual({ count: 4, activeMs: 4000, distanceM: 15, incomplete: true });
  expect(read.mock.calls).toEqual([['legacy'], ['failed']]);
});
