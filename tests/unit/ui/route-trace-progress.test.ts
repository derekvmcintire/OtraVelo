import { expect, it } from 'vitest';
import { firstPassTrace } from '../../../src/ui/route-trace-progress';
import type { RouteCursor } from '../../../src/domain/route/route-cursor';

const point = { latitudeDeg: 0, longitudeDeg: 0, elevationM: 0 };
const points = [{ ...point, distanceM: 0 }, { ...point, longitudeDeg: .1, distanceM: 100 }];
const rider: RouteCursor = { ...point, longitudeDeg: .05, gradeRatio: 0, cumulativeDistanceM: 50, direction: 'forward' };
it('highlights only the prefix up to the current position on the first pass', () => {
  expect(firstPassTrace(points, rider, 50)).toEqual([points[0], rider]);
  expect(firstPassTrace(points, { ...rider, cumulativeDistanceM: 0 }, 0)).toHaveLength(1);
});
it('keeps the marker without pretending a reversal or subsequent loop is the first pass', () => {
  expect(firstPassTrace(points, { ...rider, direction: 'reverse', cumulativeDistanceM: 150 }, 50)).toBeUndefined();
  expect(firstPassTrace(points, { ...rider, cumulativeDistanceM: 150 }, 50)).toBeUndefined();
  expect(firstPassTrace([], rider, 50)).toBeUndefined();
});
