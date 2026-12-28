import { expect, it } from 'vitest';
import { calculatePowerMetrics } from '../../../../src/domain/power/power-metrics';

it('matches the one-hour reference at 200 W with a 250 W FTP', () => {
  const spans = [{ durationMs: 3_600_000, powerW: 200 }];
  const metrics = calculatePowerMetrics(spans, 250);
  expect(metrics).toMatchObject({
    coveredDurationMs: 3_600_000, averagePowerW: 200, normalizedPowerW: 200, intensityFactor: 0.8,
  });
  expect(metrics.trainingStressScore).toBeCloseTo(64, 10);
});

it('uses the fourth-power mean of 30-second rolling means for a variable trace', () => {
  const spans = [{ durationMs: 30_000, powerW: 100 }, { durationMs: 30_000, powerW: 300 }];
  const metrics = calculatePowerMetrics(spans, 250);
  expect(metrics.averagePowerW).toBe(200);
  expect(metrics.normalizedPowerW).toBeCloseTo(223.0694887793, 9);
});

it('weights subsecond power and includes measured zeroes', () => {
  const metrics = calculatePowerMetrics([
    { durationMs: 250, powerW: 0 }, { durationMs: 29_750, powerW: 200 },
  ], null);
  expect(metrics.averagePowerW).toBeCloseTo(198.3333333333, 9);
  expect(metrics.normalizedPowerW).toBeCloseTo(198.3333333333, 9);
  expect(metrics).toMatchObject({ intensityFactor: null, trainingStressScore: null });
});

it('excludes missing time and restarts the rolling window after a gap', () => {
  const spans = [
    { durationMs: 20_000, powerW: 0 }, { durationMs: 1, powerW: null },
    { durationMs: 20_000, powerW: 200 },
  ];
  expect(calculatePowerMetrics(spans, 250)).toEqual({
    coveredDurationMs: 40_000, averagePowerW: 100, normalizedPowerW: null,
    intensityFactor: null, trainingStressScore: null,
  });
  expect(calculatePowerMetrics([{ durationMs: 20_000, powerW: null }], 250)).toEqual({
    coveredDurationMs: 0, averagePowerW: null, normalizedPowerW: null,
    intensityFactor: null, trainingStressScore: null,
  });
});
