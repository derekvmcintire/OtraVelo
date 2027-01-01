import { bikePhysicsPresets, bikePhysicsPresetVersion } from '../../domain/physics/virtual-speed';
import type { RiderProfile } from '../../domain/profile/rider-settings';
import { calculatePowerMetrics } from '../../domain/power/power-metrics';
import type { PowerMetrics } from '../../domain/power/power-metrics';
import { maxPowerHoldMs } from '../../domain/power/power-trace';
import type { PowerSpan } from '../../domain/power/power-trace';
import type { RideClock } from '../ports/clock';
import type { RecordedActivity, RecordedRideSample, RecordedTimerEvent, RideSample } from '../ports/recorded-activity';
import { prepareRideSession, transitionRideSession } from '../../domain/session/ride-session';
import type { RideSession, RideSessionEvent } from '../../domain/session/ride-session';
import { scaleReplayBlocks, workoutIntervalAt } from '../../domain/workout/replay-blocks';
import type { ReplayBlock } from '../../domain/workout/replay-blocks';
import type { TrainerCoordinator } from './trainer-coordinator';

export type { RecordedActivity, RecordedRideSample, RideSample } from '../ports/recorded-activity';

type RideObservation = Omit<RideSample, 'plannedTargetW'>;

export interface RideSessionController<Sample extends RideObservation = RideSample> {
  dispatch(event: RideSessionEvent): RideSession;
  recordSample(sample: Sample): RideSession;
  getRecordedActivity(): RecordedActivity | null;
  getRecordingSince(sampleCount: number, eventCount: number): RecordedActivity | null;
}

export interface ReplayRideSessionController extends RideSessionController<RideObservation> {
  setIntensityPct(intensityPct: number): void;
}

export function createRideSessionController(
  clock: RideClock,
  workoutDurationMs: number | null,
  trainer?: TrainerCoordinator,
  profile?: RiderProfile,
): RideSessionController {
  return createRecordingController(clock, workoutDurationMs, (sample: RideSample) => sample.plannedTargetW, trainer, profile);
}

export function plannedTargetAt(blocks: readonly ReplayBlock[], { workout }: RideSession): number | null {
  if (workout?.status !== 'active') return null;
  return workoutIntervalAt(blocks, workout.elapsedMs)?.targetW ?? null;
}

export function createReplayRideSessionController(
  clock: RideClock,
  blocks: readonly ReplayBlock[],
  initialIntensityPct = 100,
  trainer?: TrainerCoordinator,
  profile?: RiderProfile,
): ReplayRideSessionController {
  const plan = blocks.map(block => ({ ...block }));
  const durationMs = plan.reduce((total, block) => total + block.durationMs, 0);
  let scaledBlocks = scaleReplayBlocks(plan, initialIntensityPct);
  const ride = createRecordingController<RideObservation>(
    clock, durationMs, (_, session) => plannedTargetAt(scaledBlocks, session), trainer, profile,
  );

  return {
    ...ride,
    setIntensityPct(intensityPct) {
      scaledBlocks = scaleReplayBlocks(plan, intensityPct);
    },
  };
}

// Quantize absolute readings once. Binary fractions keep tick sums and timestamp
// differences exact at sub-microsecond resolution for the lifetime of a ride.
function recordingTimeMs(clock: RideClock): number {
  return Math.round(clock.nowMs() * 1024) / 1024;
}

function createRecordingController<Sample extends RideObservation>(
  clock: RideClock,
  workoutDurationMs: number | null,
  resolveTargetW: (sample: Sample, session: RideSession) => number | null,
  trainer?: TrainerCoordinator,
  profile?: RiderProfile,
): RideSessionController<Sample> {
  const snapshot = profile && { ...profile, ...bikePhysicsPresets[profile.bikeType],
    dragAreaM2: profile.dragAreaM2 ?? bikePhysicsPresets[profile.bikeType].dragAreaM2, presetVersion: bikePhysicsPresetVersion };
  let session = prepareRideSession(workoutDurationMs);
  let lastEventMs = recordingTimeMs(clock);
  let start: Pick<RecordedActivity, 'startedAtMs' | 'startedAtUtcMs'> | null = null;
  let recordedActivity: RecordedActivity | null = null;
  const samples: RecordedRideSample[] = [];
  const timerEvents: RecordedTimerEvent[] = [];

  function dispatch(event: RideSessionEvent): RideSession {
    const nowMs = recordingTimeMs(clock);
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
        recordedActivity = { ...(snapshot && { profileSnapshot: snapshot }), ...start, endedAtMs: nowMs, activeDurationMs: next.activeElapsedMs, samples, timerEvents };
      }
    }
    lastEventMs = nowMs;
    session = next;
    trainer?.observeRide(next);
    return session;
  }

  return {
    dispatch,
    recordSample(sample) {
      if (session.phase !== 'active' || start === null) return session;

      dispatch({ type: 'tick' });
      samples.push({
        ...sample,
        plannedTargetW: resolveTargetW(sample, session),
        activeOffsetMs: session.activeElapsedMs,
        wallOffsetMs: lastEventMs - start.startedAtMs,
      });
      return session;
    },
    getRecordedActivity: () => recordedActivity,
    getRecordingSince(sampleCount, eventCount) {
      if (!start) return null;
      return { ...start, ...(snapshot && { profileSnapshot: snapshot }), endedAtMs: recordedActivity?.endedAtMs ?? lastEventMs,
        activeDurationMs: session.activeElapsedMs, samples: structuredClone(samples.slice(sampleCount)),
        timerEvents: timerEvents.slice(eventCount) };
    },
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

export function summarizeRecordedPower(activity: RecordedActivity, rideFtpW: number | null = null): PowerMetrics {
  return calculatePowerMetrics(recordedPowerSpans(activity), activity.profileSnapshot ? activity.profileSnapshot.ftpW : rideFtpW);
}
