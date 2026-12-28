import type { PowerSpan } from './power-trace';

const secondMs = 1_000;
const rollingWindowSeconds = 30;
const hourMs = 3_600_000;

export interface PowerMetrics {
  readonly coveredDurationMs: number;
  readonly averagePowerW: number | null;
  readonly normalizedPowerW: number | null;
  readonly intensityFactor: number | null;
  readonly trainingStressScore: number | null;
}

export function calculatePowerMetrics(spans: Iterable<PowerSpan>, ftpW: number | null): PowerMetrics {
  let coveredDurationMs = 0;
  let energyWms = 0;
  let fourthPowerSum = 0;
  let windowCount = 0;

  const window = new Float64Array(rollingWindowSeconds);
  let seconds = 0;
  let windowSum = 0;
  let secondDurationMs = 0;
  let secondEnergyWms = 0;

  for (const span of spans) {
    let { durationMs } = span;
    if (!Number.isFinite(durationMs) || durationMs < 0) {
      throw new RangeError('Power span duration must be finite and non-negative');
    }
    if (durationMs === 0) continue;

    const { powerW } = span;
    if (powerW === null || !Number.isFinite(powerW) || powerW < 0) {
      seconds = 0;
      windowSum = 0;
      secondDurationMs = 0;
      secondEnergyWms = 0;
      continue;
    }

    coveredDurationMs += durationMs;
    energyWms += powerW * durationMs;
    while (durationMs > 0) {
      const addedMs = Math.min(durationMs, secondMs - secondDurationMs);
      secondDurationMs += addedMs;
      secondEnergyWms += addedMs * powerW;
      durationMs -= addedMs;
      if (secondDurationMs < secondMs) continue;

      const position = seconds % rollingWindowSeconds;
      if (seconds >= rollingWindowSeconds) windowSum -= window[position];
      window[position] = secondEnergyWms / secondMs;
      windowSum += window[position];
      seconds++;
      secondDurationMs = 0;
      secondEnergyWms = 0;

      if (seconds >= rollingWindowSeconds) {
        fourthPowerSum += (windowSum / rollingWindowSeconds) ** 4;
        windowCount++;
      }
    }
  }

  const averagePowerW = coveredDurationMs > 0 ? energyWms / coveredDurationMs : null;
  const normalizedPowerW = windowCount > 0 ? (fourthPowerSum / windowCount) ** 0.25 : null;
  const intensityFactor = normalizedPowerW !== null && ftpW !== null && Number.isFinite(ftpW) && ftpW > 0
    ? normalizedPowerW / ftpW
    : null;
  const trainingStressScore = intensityFactor !== null
    ? 100 * (coveredDurationMs / hourMs) * intensityFactor ** 2
    : null;

  return { coveredDurationMs, averagePowerW, normalizedPowerW, intensityFactor, trainingStressScore };
}
