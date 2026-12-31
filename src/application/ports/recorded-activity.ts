import type { RiderProfile } from '../../domain/profile/rider-settings';
import type { RouteCursor } from '../../domain/route/route-cursor';

export interface RideSample {
  readonly cumulativeDistanceM?: number;
  readonly routePosition?: RouteCursor;
  /** Observation time in the same monotonic clock as the ride. */
  readonly observedAtMs: number;
  readonly selectedPowerW: number | null;
  readonly cadenceRpm: number | null;
  readonly heartRateBpm: number | null;
  readonly plannedTargetW: number | null;
}

export interface RecordedRideSample extends RideSample {
  readonly activeOffsetMs: number;
  readonly wallOffsetMs: number;
}

export interface RecordedTimerEvent {
  readonly type: 'start' | 'stop';
  readonly wallOffsetMs: number;
  /** Number of samples recorded before this transition, including at the same clock time. */
  readonly sampleCount: number;
}

export interface RecordedActivity {
  readonly profileSnapshot?: RiderProfile & {
    readonly presetVersion: number;
    readonly dragAreaM2: number;
    readonly rollingResistanceRatio: number;
  };
  /** Monotonic times. Offsets in samples and timer events are relative to this ride's start. */
  readonly startedAtMs: number;
  readonly endedAtMs: number;
  /** UTC anchor for the monotonic recording timeline. */
  readonly startedAtUtcMs: number;
  readonly activeDurationMs: number;
  readonly samples: readonly RecordedRideSample[];
  readonly timerEvents: readonly RecordedTimerEvent[];
}

export function recordedDistanceM(sample: RideSample): number | null {
  return sample.cumulativeDistanceM ?? sample.routePosition?.cumulativeDistanceM ?? null;
}
