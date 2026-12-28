import { expect, it } from 'vitest';
import { decodeFitActivity } from '../../src/adapters/fit/decode-fit-activity';
import { createManualClock } from '../../src/adapters/manual-clock';
import { createRideSessionController, summarizeRecordedPower } from '../../src/application/ride/ride-session';
import { previewReplayMetrics } from '../../src/application/workout/replay-preview';
import { generateReplayBlocks } from '../../src/domain/workout/replay-blocks';
import fixtureUrl from '../fixtures/fit/synthetic-activity.fit?url&inline';

it('generates a replay preview from the decoded FIT activity', async () => {
  const bytes = Uint8Array.from(atob(fixtureUrl.split(',')[1]), character => character.charCodeAt(0));
  const decoded = await decodeFitActivity(new Blob([bytes]));
  if (!decoded.ok) throw new Error(decoded.error.code);

  const replay = generateReplayBlocks(decoded.value);
  if (!replay.ok) throw new Error(replay.error.code);

  expect(replay.value).toEqual([{ durationMs: 1_000, targetW: 185 }]);
  expect(previewReplayMetrics(replay.value, null).averagePowerW).toBe(185);
});

it('rescaling changes preview metrics while recorded metrics use only selected power', () => {
  const blocks = [{ durationMs: 30_000, targetW: 100 }, { durationMs: 30_000, targetW: 300 }];
  const clock = createManualClock();
  const ride = createRideSessionController(clock, 60_000);
  ride.dispatch({ type: 'start' });
  for (const block of blocks) {
    for (let elapsedMs = 0; elapsedMs < block.durationMs; elapsedMs += 1_000) {
      ride.recordSample({
        observedAtMs: clock.nowMs(), selectedPowerW: block.targetW, cadenceRpm: null,
        heartRateBpm: null, plannedTargetW: block.targetW / 2,
      });
      clock.advanceBy(1_000);
    }
  }
  ride.dispatch({ type: 'end' });
  const recorded = ride.getRecordedActivity();
  if (!recorded) throw new Error('Ride was not finalized');

  const actual = summarizeRecordedPower(recorded, 250);
  const scaled = previewReplayMetrics(blocks, 250, 50);
  expect(actual).toEqual(previewReplayMetrics(blocks, 250));
  expect(scaled.averagePowerW).toBe(100);
  expect(scaled.normalizedPowerW).toBeCloseTo(223.0694887793 / 2, 9);
  expect(scaled.intensityFactor).toBeCloseTo(actual.intensityFactor! / 2, 9);
  expect(scaled.trainingStressScore).toBeCloseTo(actual.trainingStressScore! / 4, 9);
  expect(previewReplayMetrics(blocks, null)).toEqual(summarizeRecordedPower(recorded, null));
  expect(summarizeRecordedPower(recorded, null)).toMatchObject({
    averagePowerW: 200, intensityFactor: null, trainingStressScore: null,
  });
  expect(blocks.map(block => block.targetW)).toEqual([100, 300]);
});

it('limits recorded power coverage by observation age and excludes pause time', () => {
  const clock = createManualClock();
  const ride = createRideSessionController(clock, null);
  ride.dispatch({ type: 'start' });
  clock.advanceBy(2_000);
  ride.recordSample({
    observedAtMs: 0, selectedPowerW: 0, cadenceRpm: null,
    heartRateBpm: null, plannedTargetW: 200,
  });
  clock.advanceBy(4_000);
  ride.dispatch({ type: 'pause' });
  clock.advanceBy(20_000);
  ride.dispatch({ type: 'end' });
  const recorded = ride.getRecordedActivity();
  if (!recorded) throw new Error('Ride was not finalized');

  expect(summarizeRecordedPower(recorded, 250)).toEqual({
    coveredDurationMs: 3_000, averagePowerW: 0, normalizedPowerW: null,
    intensityFactor: null, trainingStressScore: null,
  });
});
