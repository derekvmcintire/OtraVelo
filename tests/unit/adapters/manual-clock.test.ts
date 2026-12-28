import { expect, it } from 'vitest';
import { createManualClock } from '../../../src/adapters/manual-clock';

it('advances only by the supplied elapsed duration', () => {
  const clock = createManualClock();
  expect(clock.nowMs()).toBe(0);
  clock.advanceBy(2.5);
  clock.advanceBy(0);
  clock.advanceBy(4);
  expect(clock.nowMs()).toBe(6.5);
}, 1000);

it('rejects backward, non-finite and overflowing advances without changing time', () => {
  const clock = createManualClock();
  clock.advanceBy(Number.MAX_VALUE);
  for (const durationMs of [-1, NaN, Infinity, Number.MAX_VALUE]) {
    expect(() => clock.advanceBy(durationMs)).toThrow(RangeError);
    expect(clock.nowMs()).toBe(Number.MAX_VALUE);
  }
}, 1000);
