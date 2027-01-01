import { expect, it } from 'vitest';
import { displayWeight, kilograms } from '../../../src/ui/rider-weight';

it('rounds only the displayed weight and keeps the full pound conversion', () => {
  expect(displayWeight(75, true)).toBe('165.35');
  expect(displayWeight(75, false)).toBe('75');
  expect(kilograms(170, true)).toBeCloseTo(77.1107029, 9);
  expect(displayWeight(kilograms(170, true), true)).toBe('170');
});

it('leaves missing and cleared inputs blank and preserves zero for validation', () => {
  expect(displayWeight(undefined, true)).toBe('');
  expect(displayWeight(NaN, false)).toBe('');
  expect(kilograms(0, true)).toBe(0);
});
