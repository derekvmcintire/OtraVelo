import { expect, it } from 'vitest';
import { generateReplayBlocks } from '../../../../src/domain/workout/replay-blocks';

function record(timestampMs: number, powerW: number | null, speedMps: number | null = 5) {
  return { timestampMs, powerW, speedMps, cadenceRpm: null };
}

it('combines two 15-second spans into a 30-second block and keeps the final partial block', () => {
  const source = {
    records: Array.from({ length: 36 }, (_, second) =>
      record(second * 1_000, second < 15 ? 100 : second < 30 ? 200 : 300)),
    timerEvents: [],
  };

  expect(generateReplayBlocks(source, 15_000)).toEqual({
    ok: true,
    value: [
      { durationMs: 15_000, targetW: 100 },
      { durationMs: 15_000, targetW: 200 },
      { durationMs: 5_000, targetW: 300 },
    ],
  });
  expect(generateReplayBlocks(source)).toEqual({
    ok: true,
    value: [{ durationMs: 30_000, targetW: 150 }, { durationMs: 5_000, targetW: 300 }],
  });
});

it('removes timer stops and fresh stationary time while keeping moving zeroes', () => {
  expect(generateReplayBlocks({
    records: [record(0, 100), record(2_000, 250), record(4_000, 0, 0),
      record(5_000, 0), record(6_500, 100), record(8_000, 999)],
    timerEvents: [{ timestampMs: 0, type: 'start' }, { timestampMs: 1_500, type: 'stop_all' },
      { timestampMs: 4_000, type: 'start' }],
  })).toEqual({
    ok: true, value: [{ durationMs: 4_500, targetW: 200 / 3 }],
  });
});

it('does not hold pre-stop power after a timer resumes between records', () => {
  expect(generateReplayBlocks({
    records: [record(0, 100), record(5_000, 200)],
    timerEvents: [{ timestampMs: 1_000, type: 1 }, { timestampMs: 3_000, type: 0 }],
  }, 1_000)).toEqual({
    ok: true,
    value: [{ durationMs: 1_000, targetW: 100 }, { durationMs: 1_000, targetW: null },
      { durationMs: 1_000, targetW: null }],
  });
});

it('weights irregular observations by their overlap with the block and bounds stale values', () => {
  expect(generateReplayBlocks({
    records: [record(0, 100), record(500, 160), record(500, 200), record(15_500, null),
      record(16_000, 999)],
    timerEvents: [],
  }, 6_000)).toEqual({
    ok: true,
    value: [
      { durationMs: 6_000, targetW: 1_050_000 / 5_500 },
      { durationMs: 6_000, targetW: null },
      { durationMs: 4_000, targetW: null },
    ],
  });
});

it('rejects missing or unordered record timing and invalid block durations', () => {
  const source = { records: [record(0, 100), record(10, 200), record(5, 300)], timerEvents: [] };
  expect(generateReplayBlocks(source)).toEqual({ ok: false, error: { code: 'invalid-replay-timing' } });
  expect(generateReplayBlocks({
    ...source, records: [record(0, 100), { ...record(1, 200), timestampMs: null }],
  })).toEqual({ ok: false, error: { code: 'invalid-replay-timing' } });
  expect(generateReplayBlocks(source, 0)).toEqual({
    ok: false, error: { code: 'invalid-block-duration' },
  });
});

it('clips original observations at exact source offsets before averaging and keeps their true age', () => {
  const source = { records: [record(1000, 100), record(9000, 300), record(12000, 0)], timerEvents: [] };
  expect(generateReplayBlocks(source, 3000, { startMs: 4000, endMs: 10000 })).toEqual({
    ok: true, value: [{ durationMs: 3000, targetW: 100 }, { durationMs: 3000, targetW: 300 }],
  });
  expect(generateReplayBlocks(source, 3000, { startMs: 5000, endMs: 8000 })).toEqual({
    ok: true, value: [{ durationMs: 3000, targetW: null }],
  });
  expect(generateReplayBlocks(source, 3000, { startMs: 3000, endMs: 2000 }).ok).toBe(false);
});
