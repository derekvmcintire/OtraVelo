import FitParser from 'fit-file-parser';
import { expect, it } from 'vitest';
import { decodeFitActivity } from '../../src/adapters/fit/decode-fit-activity';
import { encodeFitActivity } from '../../src/adapters/fit/encode-fit-activity';
import { recordSyntheticRide, recordedRideStartUtcMs } from '../fixtures/fit/recorded-ride';

const fitStartMs = Math.floor(recordedRideStartUtcMs / 1_000) * 1_000;

it('exports ride-time timestamps, actual readings and virtual cycling summaries', async () => {
  const activity = recordSyntheticRide();
  const exported = encodeFitActivity(activity);
  if (!exported.ok) throw new Error(exported.error.code);

  const decoded = await decodeFitActivity(exported.value);
  if (!decoded.ok) throw new Error(decoded.error.code);
  expect(decoded.value.records).toEqual([
    {
      timestampMs: fitStartMs + 1_000, powerW: 185, cadenceRpm: 85, heartRateBpm: 145,
      position: null, elevationM: null, distanceM: null, speedMps: null,
    },
    {
      timestampMs: fitStartMs + 3_000, powerW: null, cadenceRpm: null, heartRateBpm: null,
      position: null, elevationM: null, distanceM: null, speedMps: null,
    },
    {
      timestampMs: fitStartMs + 4_000, powerW: 0, cadenceRpm: 0, heartRateBpm: null,
      position: null, elevationM: null, distanceM: null, speedMps: null,
    },
  ]);
  expect(decoded.value.timerEvents).toEqual([
    { timestampMs: fitStartMs, type: 'start' },
    { timestampMs: fitStartMs + 1_000, type: 'stop_all' },
    { timestampMs: fitStartMs + 3_000, type: 'start' },
    { timestampMs: fitStartMs + 4_000, type: 'stop_all' },
  ]);

  const fit = await new FitParser({ force: false, strict: true }).parseAsync(await exported.value.arrayBuffer());
  const summary = {
    start_time: new Date(fitStartMs),
    timestamp: new Date(fitStartMs + 4_000),
    total_elapsed_time: 4.5,
    total_timer_time: 2.5,
    sport: 'cycling',
    sub_sport: 'virtual_activity',
  };
  expect(fit.laps).toMatchObject([summary]);
  expect(fit.sessions).toMatchObject([{ ...summary, first_lap_index: 0, num_laps: 1 }]);
});

it('keeps the pause as the last timer event when a paused ride ends later', async () => {
  const exported = encodeFitActivity(recordSyntheticRide(true));
  if (!exported.ok) throw new Error(exported.error.code);

  const fit = await new FitParser({ force: false, strict: true }).parseAsync(await exported.value.arrayBuffer());
  expect(fit.events).toMatchObject([
    { timestamp: new Date(fitStartMs), event: 'timer', event_type: 'start' },
    { timestamp: new Date(fitStartMs + 1_000), event: 'timer', event_type: 'stop_all' },
  ]);
  expect(fit.sessions).toMatchObject([{
    timestamp: new Date(fitStartMs + 3_000),
    total_elapsed_time: 3,
    total_timer_time: 1,
  }]);
});

it('rejects activities without records or a representable UTC start time', () => {
  const activity = recordSyntheticRide();
  expect(encodeFitActivity({ ...activity, samples: [] })).toEqual({
    ok: false, error: { code: 'no-activity-records' },
  });
  expect(encodeFitActivity({ ...activity, startedAtUtcMs: 0 })).toEqual({
    ok: false, error: { code: 'invalid-activity-timing' },
  });
});
