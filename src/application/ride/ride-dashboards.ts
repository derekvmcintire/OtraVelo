import { maxPhysicsStepMs, stepVirtualSpeed } from '../../domain/physics/virtual-speed';
import type { ControlMode, RiderProfile } from '../../domain/profile/rider-settings';
import { createRouteCursor } from '../../domain/route/route-cursor';
import type { RouteSection } from '../../domain/route/route';
import type { RideSession } from '../../domain/session/ride-session';
import type { ReplayBlock } from '../../domain/workout/replay-blocks';
import type { RideClock } from '../ports/clock';
import type { RideSample } from '../ports/recorded-activity';
import type { TrainerTarget } from '../ports/trainer-control';
import { createRideSessionController, plannedTargetAt } from './ride-session';
import type { TrainerCoordinator } from './trainer-coordinator';

export interface DashboardPlan {
  readonly name: string;
  readonly section: RouteSection | null;
  readonly blocks: readonly ReplayBlock[] | null;
  readonly profile?: RiderProfile;
  readonly mode?: ControlMode;
  readonly difficultyPct?: number;
}

type Readings = Pick<RideSample, 'selectedPowerW' | 'cadenceRpm' | 'heartRateBpm'>;

export interface DashboardSnapshot {
  readonly session: RideSession;
  readonly readings: Readings;
  readonly targetW: number | null;
  readonly speedMps: number | null;
  readonly distanceM: number;
  readonly sectionDistanceM: number | null;
  readonly gradeRatio: number | null;
  readonly elevationM: number | null;
  readonly confirmedMode: ControlMode | null;
}

const defaultProfile: RiderProfile = {
  ftpW: null, riderMassKg: 75, bikeMassKg: 9, bikeType: 'road', units: 'metric',
};

function sameTarget(target: TrainerTarget, confirmed: TrainerTarget | null): boolean {
  if (!confirmed || target.mode !== confirmed.mode) return false;
  switch (target.mode) {
    case 'erg': return confirmed.mode === 'erg' && target.powerW === confirmed.powerW;
    case 'terrain': return confirmed.mode === 'terrain' && target.gradeRatio === confirmed.gradeRatio;
    case 'manual': return confirmed.mode === 'manual' && target.resistancePct === confirmed.resistancePct;
    case 'uncontrolled': return true;
  }
}

export function createRideDashboards(
  plan: DashboardPlan, clock: RideClock, read: () => Readings, trainer?: TrainerCoordinator,
): RideDashboards {
  const profile = plan.profile ?? defaultProfile;
  const durationMs = plan.blocks?.reduce((total, block) => total + block.durationMs, 0) ?? null;
  const ride = createRideSessionController(clock, durationMs, trainer, profile);
  const cursor = plan.section && createRouteCursor(plan.section);
  let session = ride.dispatch({ type: 'start' });
  let readings = read();
  let speedMps: number | null = 0;
  let distanceM = 0;

  function snapshot(): DashboardSnapshot {
    const position = cursor?.current();
    return {
      session, readings, speedMps, distanceM,
      targetW: session.phase === 'active' ? plannedTargetAt(plan.blocks ?? [], session) : null,
      sectionDistanceM: cursor?.sectionDistanceM() ?? null,
      gradeRatio: position?.gradeRatio ?? null,
      elevationM: position?.elevationM ?? null,
      confirmedMode: trainer ? trainer.state().acknowledged?.mode ?? null : 'uncontrolled',
    };
  }

  function record(): void {
    ride.recordSample({ ...readings, observedAtMs: clock.nowMs(), plannedTargetW: plannedTargetAt(plan.blocks ?? [], session),
      routePosition: cursor?.current() });
  }

  function updateTrainer(): void {
    if (!trainer || session.phase !== 'active') return;
    const position = cursor?.current();
    const targetW = plannedTargetAt(plan.blocks ?? [], session);
    const release = { mode: 'uncontrolled' } as const;
    let target: TrainerTarget = release;
    if (readings.selectedPowerW !== null) {
      if (plan.mode === 'erg' && targetW !== null) target = { mode: 'erg', powerW: targetW };
      if (plan.mode === 'terrain' && position?.gradeRatio != null) {
        target = { mode: 'terrain', gradeRatio: position.gradeRatio * (plan.difficultyPct ?? 100) / 100 };
      }
      if (plan.mode === 'manual') target = { mode: 'manual', resistancePct: 0 };
    }
    const current = trainer.state();
    if (current.pendingId !== null || sameTarget(target, current.acknowledged)) return;
    if (!trainer.request(target).ok && current.acknowledged?.mode !== 'uncontrolled') trainer.request(release);
  }

  function advance(event: 'tick' | 'end'): DashboardSnapshot {
    const previous = session;
    session = ride.dispatch({ type: 'tick' });
    // A suspended tab can advance the workout clock without extrapolating old telemetry.
    const elapsedMs = Math.min(session.activeElapsedMs - previous.activeElapsedMs, maxPhysicsStepMs);
    readings = read();
    const motion = stepVirtualSpeed({ ...profile, speedMps: speedMps ?? 0, durationMs: elapsedMs,
      measuredPowerW: readings.selectedPowerW, gradeRatio: cursor?.current().gradeRatio ?? 0 });
    speedMps = motion.ok && readings.selectedPowerW !== null ? motion.value.speedMps : null;
    if (motion.ok) {
      distanceM += motion.value.distanceM;
      cursor?.advance(motion.value.distanceM);
    }
    record();
    if (event === 'end') session = ride.dispatch({ type: 'end' });
    else updateTrainer();
    return snapshot();
  }

  record();
  updateTrainer();
  return {
    snapshot,
    tick: () => session.phase === 'active' ? advance('tick') : snapshot(),
    end: () => session.phase === 'active' ? advance('end') : snapshot(),
    getRecordedActivity: ride.getRecordedActivity,
  };
}

export interface RideDashboards {
  snapshot(): DashboardSnapshot;
  tick(): DashboardSnapshot;
  end(): DashboardSnapshot;
  getRecordedActivity: ReturnType<typeof createRideSessionController>['getRecordedActivity'];
}
