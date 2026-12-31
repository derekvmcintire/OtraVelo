import { recordedDistanceM } from '../ports/recorded-activity';
import type { LibraryResult } from '../ports/library-result';
import type { RecordedActivity } from '../ports/recorded-activity';
import type { RideJournal } from '../ports/ride-journal';
import { summarizeRecordedPower } from './ride-session';

export interface RideHistory {
  list(): ReturnType<RideJournal['list']>;
  read: RideJournal['read'];
  recover: RideJournal['recover'];
  exportFit(activity: RecordedActivity): LibraryResult<Blob>;
}

export function createRideHistory(
  journal: RideJournal, encode: (activity: RecordedActivity) => { ok: true; value: Blob } | { ok: false },
): RideHistory {
  return {
    async list() {
      const result = await journal.list();
      if (!result.ok) return result;
      return { ok: true, value: [...result.value].sort((a, b) => b.timing.startedAtUtcMs - a.timing.startedAtUtcMs) };
    },
    read: journal.read,
    recover: journal.recover,
    exportFit(activity) {
      const result = encode(activity);
      return result.ok ? result : { ok: false, error: { code: 'invalid-entry' } };
    },
  };
}

export interface RideSummaryMetrics extends ReturnType<typeof summarizeRecordedPower> {
  readonly activeDurationMs: number;
  readonly distanceM: number | null;
}

export function summarizeRide(activity: RecordedActivity): RideSummaryMetrics {
  let distanceM: number | null = null;
  for (const sample of activity.samples) {
    distanceM = recordedDistanceM(sample) ?? distanceM;
  }
  return {
    ...summarizeRecordedPower(activity),
    activeDurationMs: activity.activeDurationMs,
    distanceM,
  };
}
