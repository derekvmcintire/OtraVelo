import { expect, it } from 'vitest';
import type { RideCheckpoint } from '../../../src/application/ports/ride-journal';
import { historyOrder } from '../../../src/ui/ride-history-format';

function ride(sessionId: string, startedAtUtcMs: number): RideCheckpoint {
  return { sessionId, revision: 1, status: 'completed',
    timing: { startedAtUtcMs, startedAtMs: 0, endedAtMs: 1000, activeDurationMs: 1000 } };
}

it('reuses newest-first rows and preserves ties when switching direction and refreshing', () => {
  const rows = Object.freeze([ride('a', 3), ride('b', 3), ride('c', 2), ride('d', 1), ride('e', 1)]);
  expect(historyOrder(rows, false)).toBe(rows);
  expect(historyOrder(rows, true).map(row => row.sessionId)).toEqual(['d', 'e', 'c', 'a', 'b']);
  expect(historyOrder(rows, false)).toBe(rows);
  const refreshed = [ride('f', 4), ...rows];
  expect(historyOrder(refreshed, true).map(row => row.sessionId)).toEqual(['d', 'e', 'c', 'a', 'b', 'f']);
});

it('keeps empty and single-ride lists intact in either direction', () => {
  for (const rows of [[], [ride('only', 1)]]) {
    expect(historyOrder(rows, true)).toBe(rows);
    expect(historyOrder(rows, false)).toBe(rows);
  }
});
