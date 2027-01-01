import { maxPowerHoldMs } from '../power/power-trace';

export interface RideLap {
  readonly number: number;
  readonly durationMs: number;
  readonly averagePowerW: number | null;
}

export interface RideLaps { current: RideLap | null; previous: RideLap | null }

export function createRideLaps(): {
  advance(activeMs: number, previousPowerW: number | null): void;
  finish(endRide: boolean): void;
  snapshot(): RideLaps;
  recorded(): readonly RideLap[];
} {
  let number = 1;
  let startMs = 0;
  let elapsedMs = 0;
  let coveredMs = 0;
  let energyWms = 0;
  let ended = false;
  const completed: RideLap[] = [];

  function current(): RideLap {
    return { number, durationMs: elapsedMs - startMs, averagePowerW: coveredMs ? energyWms / coveredMs : null };
  }
  return {
    advance(activeMs, previousPowerW) {
      if (previousPowerW !== null && Number.isFinite(previousPowerW) && previousPowerW >= 0) {
        const durationMs = Math.min(activeMs - elapsedMs, maxPowerHoldMs);
        coveredMs += durationMs;
        energyWms += durationMs * previousPowerW;
      }
      elapsedMs = activeMs;
    },
    finish(endRide) {
      if (elapsedMs > startMs) {
        completed.push(current());
        number++;
        startMs = elapsedMs;
        coveredMs = 0;
        energyWms = 0;
      }
      ended = endRide;
    },
    snapshot: () => ({ current: ended ? null : current(), previous: completed.at(-1) ?? null }),
    recorded: () => elapsedMs > startMs ? [...completed, current()] : completed.slice(),
  };
}
