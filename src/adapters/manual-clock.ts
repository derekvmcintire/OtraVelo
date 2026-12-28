import type { RideClock } from '../application/ports/clock';

export interface ManualClock extends RideClock {
  advanceBy(durationMs: number): void;
}

export function createManualClock(initialUtcMs = Date.UTC(2000, 0, 1)): ManualClock {
  let elapsedMs = 0;

  return {
    nowMs: () => elapsedMs,
    nowUtcMs: () => initialUtcMs + elapsedMs,
    advanceBy(durationMs) {
      const nextMs = elapsedMs + durationMs;
      if (durationMs < 0 || !Number.isFinite(nextMs)) {
        throw new RangeError('Clock advance must be non-negative and leave a finite elapsed time');
      }
      elapsedMs = nextMs;
    },
  };
}
