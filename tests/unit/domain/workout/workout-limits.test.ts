import { expect, it } from 'vitest';
import { previewReplayMetrics } from '../../../../src/application/workout/replay-preview';
import { validIntervals } from '../../../../src/domain/workout/custom-intervals';

it('bounds custom rows, individual durations and totals while preserving fractional minutes', () => {
  const row = { unit: 'watts', target: 100, durationMs: 0.125 * 60000 };
  expect(validIntervals([row])).toBe(true);
  const halfDay = { ...row, durationMs: 43_200_000 };
  for (const delta of [-1, 0, 1]) {
    expect(validIntervals(Array(500 + delta).fill(row))).toBe(delta <= 0);
    expect(validIntervals([{ ...row, durationMs: halfDay.durationMs + delta }])).toBe(delta <= 0);
    expect(validIntervals([halfDay, { ...row, durationMs: 43_199_990 }, { ...row, durationMs: 10 + delta }])).toBe(delta <= 0);
  }
  expect(validIntervals([{ ...row, durationMs: 1e15 * 60000 }])).toBe(false);
  expect(() => previewReplayMetrics([{ durationMs: 1e15 * 60000, targetW: 100 }], null)).toThrow(RangeError);
});

it('permits exact watt targets independently of the builder spinner increment', () => {
  const valid = (target: number) => validIntervals([{ unit: 'watts', target, durationMs: 60000 }]);
  expect([0, 100, 125, 135, -1].map(valid)).toEqual([true, true, true, true, false]);
});
