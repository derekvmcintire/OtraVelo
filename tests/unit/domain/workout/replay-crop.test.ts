import { expect, it } from 'vitest';
import { getDefaultCourse } from '../../../../src/domain/route/default-course';
import { replayAxis, replaySections } from '../../../../src/domain/workout/replay-crop';
import { generateReplayBlocks, savedReplayTargets } from '../../../../src/domain/workout/replay-blocks';

function source(distances: (number | null)[]) {
  return { timerEvents: [], records: distances.map((distanceM, i) => ({
    timestampMs: 100000 + i * 1000, distanceM, powerW: 100 * i, speedMps: 5, cadenceRpm: null,
  })) };
}

it('maps a nonzero odometer origin to relative time and averages only the selected power', () => {
  const ride = source([30, 35, 45, 55.125]);
  const axis = replayAxis(ride)!;
  expect(axis.lengthM).toBe(25.125);
  expect(axis.timeMs(0)).toBe(0);
  expect(axis.timeMs(axis.lengthM)).toBe(3000);
  expect(axis.timeMs(10)).toBe(1500);
  expect(axis.distanceM(1500)).toBe(10);
  expect(generateReplayBlocks(ride, 1000, { startMs: axis.timeMs(5), endMs: axis.timeMs(10) }))
    .toEqual({ ok: true, value: [{ durationMs: 500, targetW: 100 }] });
});

it('preserves endpoint pauses and interpolates through missing interior distances', () => {
  const axis = replayAxis(source([0, 0, null, 10, 10]))!;
  expect([0, 5, 10].map(axis.timeMs)).toEqual([0, 2000, 4000]);
  for (const data of [[null, 10], [0, null], [2, 2], [0, 10, 5], [0, Infinity]]) {
    expect(replayAxis(source(data))).toBeNull();
  }
});

it('clips each intersecting segment without changing the underlying route', () => {
  const { route } = getDefaultCourse();
  const lengthM = route.lengthM;
  const sections = replaySections([route, route], .25, .75);
  expect(sections).toHaveLength(2);
  expect(sections[0].startDistanceM).toBe(lengthM / 2);
  expect(sections[1].endDistanceM).toBeCloseTo(lengthM / 2);
  expect(replaySections([route], 0, 1)[0].endDistanceM).toBe(lengthM);
  expect(replaySections([route], .5, .5)).toEqual([]);
});

it('rescales saved windows from source even at zero and preserves legacy blocks', () => {
  const original = [{ durationMs: 1000, targetW: 200 }];
  for (const scalePct of [0, 50]) {
    const saved = { selection: { startMs: 0, endMs: 1000, averagingMs: 1000, scalePct },
      blocks: [{ durationMs: 1000, targetW: scalePct * 2 }] };
    expect(savedReplayTargets(saved, undefined, scalePct)).toBe(saved.blocks);
    expect(savedReplayTargets(saved, undefined, 75)).toBeNull();
    expect(savedReplayTargets(saved, original, 75)?.[0].targetW).toBe(150);
    expect(saved.blocks[0].targetW).toBe(scalePct * 2);
  }
  expect(savedReplayTargets({ blocks: original }, undefined, 0)?.[0].targetW).toBe(0);
  expect(original[0].targetW).toBe(200);
});
