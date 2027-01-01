import { expect, it } from 'vitest';
import { initialAverageSeconds, validAverageSeconds } from '../../../src/ui/replay-averaging';
import { generateReplayBlocks } from '../../../src/domain/workout/replay-blocks';

it('offers a valid default for legacy settings and rejects off-step edits', () => {
  expect(initialAverageSeconds(15_000)).toBe(30);
  expect(initialAverageSeconds(90_000)).toBe(90);
  for (const seconds of [0, 15, 45, 30.0001, 43230, NaN]) expect(validAverageSeconds(seconds)).toBe(false);
});

it('prepares the same minute at two averaging durations', () => {
  const source = { timerEvents: [], records: Array.from({ length: 61 }, (_, i) => ({
    timestampMs: i * 1000, powerW: i < 30 ? 100 : 200, speedMps: 5, cadenceRpm: null,
  })) };
  expect(generateReplayBlocks(source, initialAverageSeconds(15000) * 1000)).toEqual({
    ok: true, value: [{ durationMs: 30000, targetW: 100 }, { durationMs: 30000, targetW: 200 }],
  });
  expect(generateReplayBlocks(source, 60000)).toEqual({ ok: true, value: [{ durationMs: 60000, targetW: 150 }] });
});
