export const maxReplayBlocks = 10_000;
export const maxCustomIntervals = 500;
export const maxIntervalMs = 12 * 3_600_000;
export const maxWorkoutMs = 24 * 3_600_000;

export function validIntervalDuration(durationMs: unknown): durationMs is number {
  return typeof durationMs === 'number' && durationMs > 0 && durationMs <= maxIntervalMs;
}

export function withinWorkoutLimits(rows: unknown, maxCount: number): rows is readonly unknown[] {
  if (!Array.isArray(rows) || !rows.length || rows.length > maxCount) return false;
  let totalMs = 0;
  for (const row of rows) {
    if (!row || !validIntervalDuration(row.durationMs) || row.durationMs > maxWorkoutMs - totalMs) return false;
    totalMs += row.durationMs;
  }
  return true;
}

export function withinReplayLimits(windowMs: number, averagingMs: number): boolean {
  return validIntervalDuration(averagingMs) && windowMs <= maxWorkoutMs
    && Math.ceil(windowMs / averagingMs) <= maxReplayBlocks;
}
