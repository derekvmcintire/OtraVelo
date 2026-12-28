import { calculatePowerMetrics } from '../../domain/power/power-metrics';
import type { PowerMetrics } from '../../domain/power/power-metrics';
import { maxPowerHoldMs } from '../../domain/power/power-trace';
import type { PowerSpan } from '../../domain/power/power-trace';
import type { RideClock } from '../ports/clock';
import type { RecordedActivity, RecordedRideSample, RecordedTimerEvent, RideSample } from '../ports/recorded-activity';
import { prepareRideSession, transitionRideSession } from '../../domain/session/ride-session';
import type { RideSession, RideSessionEvent } from '../../domain/session/ride-session';

export type { RecordedActivity, RecordedRideSample, RideSample } from '../ports/recorded-activity';

export interface RideSessionController {
  dispatch(event: RideSessionEvent): RideSession;
  recordSample(sample: RideSample): void;
  getRecordedActivity(): RecordedActivity | null;
}

export function createRideSessionController(
  clock: RideClock,
  workoutDurationMs: number | null,
): RideSessionController {
  let session = prepareRideSession(workoutDurationMs);
  let lastEventMs = clock.nowMs();
  let start: Pick<RecordedActivity, 'startedAtMs' | 'startedAtUtcMs'> | null = null;
  let recordedActivity: RecordedActivity | null = null;
  const samples: RecordedRideSample[] = [];
  const timerEvents: RecordedTimerEvent[] = [];

  function dispatch(event: RideSessionEvent): RideSession {
    const nowMs = clock.nowMs();
    const next = transitionRideSession(session, event, nowMs - lastEventMs);
    if (session.phase === 'preparing' && next.phase === 'active') {
      start = { startedAtMs: nowMs, startedAtUtcMs: clock.nowUtcMs() };
    }
    if (start !== null && session.phase !== next.phase) {
      if (next.phase === 'active' || session.phase === 'active') {
        timerEvents.push({
          type: next.phase === 'active' ? 'start' : 'stop',
          wallOffsetMs: nowMs - start.startedAtMs,
          sampleCount: samples.length,
        });
      }
      if (next.phase === 'finalizing') {
        recordedActivity = { ...start, endedAtMs: nowMs, activeDurationMs: next.activeElapsedMs, samples, timerEvents };
      }
    }
    lastEventMs = nowMs;
    session = next;
    return session;
  }

  return {
    dispatch,
    recordSample(sample) {
      if (session.phase !== 'active' || start === null) return;

      dispatch({ type: 'tick' });
      samples.push({
        ...sample,
        activeOffsetMs: session.activeElapsedMs,
        wallOffsetMs: lastEventMs - start.startedAtMs,
      });
    },
    getRecordedActivity: () => recordedActivity,
  };
}

function* recordedPowerSpans(activity: RecordedActivity): Iterable<PowerSpan> {
  const { startedAtMs, samples, activeDurationMs } = activity;
  yield { durationMs: samples[0]?.activeOffsetMs ?? activeDurationMs, powerW: null };

  for (const [index, sample] of samples.entries()) {
    const nextOffsetMs = samples[index + 1]?.activeOffsetMs ?? activeDurationMs;
    const durationMs = nextOffsetMs - sample.activeOffsetMs;
    const observationAgeMs = Math.max(0, startedAtMs + sample.wallOffsetMs - sample.observedAtMs);
    const freshDurationMs = Math.min(durationMs, Math.max(0, maxPowerHoldMs - observationAgeMs));
    yield { durationMs: freshDurationMs, powerW: sample.selectedPowerW };
    yield { durationMs: durationMs - freshDurationMs, powerW: null };
  }
}

export function summarizeRecordedPower(activity: RecordedActivity, rideFtpW: number | null): PowerMetrics {
  return calculatePowerMetrics(recordedPowerSpans(activity), rideFtpW);
}
