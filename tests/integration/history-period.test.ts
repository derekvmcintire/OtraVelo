import { expect, it } from 'vitest';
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
