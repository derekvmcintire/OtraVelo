import type { ReplayBlock } from './replay-blocks';

export interface WorkoutInterval {
  readonly durationMs: number;
  readonly unit: 'watts' | 'percent-ftp';
  readonly target: number;
}

export function validInterval(value: unknown): value is WorkoutInterval {
  if (value === null || typeof value !== 'object') return false;
  const interval = value as Partial<WorkoutInterval>;
  return typeof interval.durationMs === 'number' && Number.isFinite(interval.durationMs) && interval.durationMs > 0
    && typeof interval.target === 'number' && Number.isFinite(interval.target) && interval.target >= 0
    && (interval.unit === 'watts' || interval.unit === 'percent-ftp');
}

export function resolveIntervals(intervals: readonly WorkoutInterval[], ftpW: number | null): ReplayBlock[] {
  return intervals.map(({ durationMs, target, unit }) => ({
    durationMs,
    targetW: unit === 'watts' ? target : ftpW !== null && Number.isFinite(ftpW) && ftpW > 0 ? ftpW * (target / 100) : null,
  }));
}
