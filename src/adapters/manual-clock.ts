import type { Clock } from '../application/ports/clock';

export interface ManualClock extends Clock {
  advanceBy(durationMs: number): void;
}

export function createManualClock(): ManualClock {
  let elapsedMs = 0;

  return {
    nowMs: () => elapsedMs,
    advanceBy(durationMs) {
      const nextMs = elapsedMs + durationMs;
      if (durationMs < 0 || !Number.isFinite(nextMs)) {
        throw new RangeError('Clock advance must be non-negative and leave a finite elapsed time');
      }
      elapsedMs = nextMs;
    },
  };
}
