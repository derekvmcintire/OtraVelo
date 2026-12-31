import { recordedDistanceM } from '../ports/recorded-activity';
import type { RideCheckpoint, RideJournal } from '../ports/ride-journal';

export type HistoryPeriod = 'week' | 'month' | 'year';
export interface PeriodRange { startMs: number; endMs: number }
export interface PeriodTotals { count: number; activeMs: number; distanceM: number; incomplete: boolean }

export function historyRange(period: HistoryPeriod, today: Date): PeriodRange {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (period === 'week') start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  else if (period === 'month') start.setDate(1);
  else start.setMonth(0, 1);
  const end = new Date(start);
  if (period === 'week') end.setDate(end.getDate() + 7);
  else if (period === 'month') end.setMonth(end.getMonth() + 1);
  else end.setFullYear(end.getFullYear() + 1);
  return { startMs: start.getTime(), endMs: end.getTime() };
}

export async function historyTotals(rows: readonly RideCheckpoint[], range: PeriodRange,
  read: RideJournal['read']): Promise<PeriodTotals> {
  const totals = { count: 0, activeMs: 0, distanceM: 0, incomplete: false };
  for (const row of rows) {
    const start = row.timing.startedAtUtcMs;
    if (row.status === 'recording' || start < range.startMs || start >= range.endMs) continue;
    totals.count++;
    totals.activeMs += row.timing.activeDurationMs;
    const result = await read(row.sessionId);
    if (!result.ok || !result.value.activity.samples.length) { totals.incomplete = true; continue; }
    let distanceM = 0;
    for (const sample of result.value.activity.samples) {
      const distance = recordedDistanceM(sample);
      if (distance !== null) distanceM = Math.max(distanceM, distance);
      else totals.incomplete = true;
    }
    totals.distanceM += distanceM;
  }
  return totals;
}
