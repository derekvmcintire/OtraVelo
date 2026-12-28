import { expect, it } from 'vitest';
import { createFakeDevice } from '../../src/adapters/fake-device';
import { decodeFitActivity } from '../../src/adapters/fit/decode-fit-activity';
import { encodeFitActivity } from '../../src/adapters/fit/encode-fit-activity';
import { createManualClock } from '../../src/adapters/manual-clock';
import {
  createReplayRideSessionController, createRideSessionController, summarizeRecordedPower,
} from '../../src/application/ride/ride-session';
import { previewReplayMetrics } from '../../src/application/workout/replay-preview';
import { generateReplayBlocks } from '../../src/domain/workout/replay-blocks';
import fixtureUrl from '../fixtures/fit/synthetic-activity.fit?url&inline';

it('previews an imported FIT, changes replay intensity, and exports measured power through free riding', async () => {
  const bytes = Uint8Array.from(atob(fixtureUrl.split(',')[1]), character => character.charCodeAt(0));
  const decoded = await decodeFitActivity(new Blob([bytes]));
  if (!decoded.ok) throw new Error(decoded.error.code);

  const replay = generateReplayBlocks(decoded.value);
  if (!replay.ok) throw new Error(replay.error.code);

  const initialIntensityPct = 80;
  expect(previewReplayMetrics(replay.value, 250, initialIntensityPct)).toMatchObject({
    coveredDurationMs: 1_000, averagePowerW: 148,
  });

  const startedAtUtcMs = Date.UTC(2026, 0, 1);
  const clock = createManualClock(startedAtUtcMs);
  const device = createFakeDevice(clock, {
    observations: [
      { type: 'power', atMs: 0, powerW: 160 },
      { type: 'power', atMs: 500, powerW: 170 },
      { type: 'power', atMs: 1_000, powerW: 0 },
    ],
    commandReplies: [],
  });
  const ride = createReplayRideSessionController(clock, replay.value, initialIntensityPct);

  function recordDuePower(): void {
    for (const observation of device.drainEvents()) {
      if (observation.type === 'power') {
        ride.recordSample({
          observedAtMs: observation.atMs,
          selectedPowerW: observation.powerW,
          cadenceRpm: null,
          heartRateBpm: null,
        });
      }
    }
  }

  ride.dispatch({ type: 'start' });
  recordDuePower();
  clock.advanceBy(500);
  ride.setIntensityPct(120);
  recordDuePower();
  clock.advanceBy(500);
  recordDuePower();
  expect(ride.dispatch({ type: 'tick' })).toMatchObject({
    phase: 'active', workout: { status: 'complete', elapsedMs: 1_000 },
  });
  expect(ride.getRecordedActivity()).toBeNull();
  clock.advanceBy(1_000);
  ride.dispatch({ type: 'end' });

  const activity = ride.getRecordedActivity();
  if (!activity) throw new Error('Ride was not finalized');
  expect(activity.activeDurationMs).toBe(2_000);
  expect(activity.samples).toMatchObject([
    { activeOffsetMs: 0, observedAtMs: 0, selectedPowerW: 160, plannedTargetW: 148 },
    { activeOffsetMs: 500, observedAtMs: 500, selectedPowerW: 170, plannedTargetW: 222 },
    { activeOffsetMs: 1_000, observedAtMs: 1_000, selectedPowerW: 0, plannedTargetW: null },
  ]);
  expect(replay.value).toEqual([{ durationMs: 1_000, targetW: 185 }]);
  expect(summarizeRecordedPower(activity, 250).averagePowerW).toBe(82.5);

  const exported = encodeFitActivity(activity);
  if (!exported.ok) throw new Error(exported.error.code);
  const decodedExport = await decodeFitActivity(exported.value);
  if (!decodedExport.ok) throw new Error(decodedExport.error.code);
  expect(decodedExport.value.records).toMatchObject([
    { timestampMs: startedAtUtcMs, powerW: 160 },
    { timestampMs: startedAtUtcMs, powerW: 170 },
    { timestampMs: startedAtUtcMs + 1_000, powerW: 0 },
  ]);
  expect(decodedExport.value.timerEvents).toEqual([
    { timestampMs: startedAtUtcMs, type: 'start' },
    { timestampMs: startedAtUtcMs + 2_000, type: 'stop_all' },
  ]);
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
