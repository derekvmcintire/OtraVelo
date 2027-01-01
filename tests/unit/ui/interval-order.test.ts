import { expect, it } from 'vitest';
import { resolveIntervals } from '../../../src/domain/workout/custom-intervals';
import { workoutIntervalAt } from '../../../src/domain/workout/replay-blocks';
import { appendCopy, moveInterval } from '../../../src/ui/interval-order';

const rows = [100, 150, 200].map(target => ({ unit: 'watts' as const, durationMs: 60000, target }));

it('appends an independent copy and uses the dropped order for preview and execution', () => {
  const copied = appendCopy(rows, 0)!;
  expect(copied).toEqual([...rows, rows[0]]);
  expect(copied[3]).not.toBe(rows[0]);
  const ordered = moveInterval(copied, 3, 1);
  expect(moveInterval(ordered, 1, 3)).toEqual(copied);
  ordered[1] = { ...ordered[1], target: 125 };
  const blocks = resolveIntervals(ordered, null);
  expect(blocks.map(block => block.targetW)).toEqual([100, 125, 150, 200]);
  expect(blocks.map((_, i) => workoutIntervalAt(blocks, i * 60000)?.targetW)).toEqual([100, 125, 150, 200]);
  expect(rows).toHaveLength(3);
});

it('leaves the plan unchanged when a copy would exceed either limit', () => {
  const halfDay = { ...rows[0], durationMs: 43200000 };
  expect(appendCopy([halfDay], 0)).toHaveLength(2);
  for (const full of [Array(500).fill(rows[0]), [halfDay, halfDay]]) {
    const before = [...full];
    expect(appendCopy(full, 0)).toBeNull();
    expect(full).toEqual(before);
  }
});
