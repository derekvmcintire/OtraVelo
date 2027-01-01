import { connectedSource } from '../devices/device-roles';
import { maxPhysicsStepMs, stepVirtualSpeed } from '../../domain/physics/virtual-speed';
import { defaultProfile, defaultPreferences, maxDifficultyPct, trainerGradeRatio } from '../../domain/profile/rider-settings';
import type { ControlMode, RiderProfile } from '../../domain/profile/rider-settings';
import { createRouteCursor } from '../../domain/route/route-cursor';
import type { RouteCursor } from '../../domain/route/route-cursor';
import type { RouteSection } from '../../domain/route/route';
import { createRideLaps } from '../../domain/session/ride-laps';
import type { RideLaps } from '../../domain/session/ride-laps';
import type { RideSession } from '../../domain/session/ride-session';
import { scaleRemainingBlocks } from '../../domain/workout/replay-blocks';
import type { ReplayBlock } from '../../domain/workout/replay-blocks';
import type { LibraryResult } from '../ports/library-result';
import type { RideCheckpoint, RideJournal } from '../ports/ride-journal';
import type { RideClock } from '../ports/clock';
import type { RideSample } from '../ports/recorded-activity';
import type { PairingSession } from '../devices/pairing-session';
import type { TrainerLimits, TrainerTarget } from '../ports/trainer-control';
import { journalRide } from './journaled-ride';
import { createRideSessionController, plannedTargetAt } from './ride-session';
import type { TrainerCoordinator } from './trainer-coordinator';

export const dashboardTickMs = 500;

export function supportsWorkoutTiming(blocks: readonly ReplayBlock[]): boolean {
  return blocks.every(block => block.durationMs >= dashboardTickMs);
}

export interface DashboardPlan {
  readonly name: string;
  readonly section: RouteSection | null;
  readonly blocks: readonly ReplayBlock[] | null;
  readonly profile?: RiderProfile;
  readonly mode?: ControlMode;
  readonly difficultyPct?: number;
  readonly terrainPct?: number;
}

type Adjustment = { kind: 'intensity' | 'difficulty' | 'resistance'; valuePct: number };

type Readings = Pick<RideSample, 'selectedPowerW' | 'cadenceRpm' | 'heartRateBpm'>;

export interface DashboardSnapshot {
  readonly session: RideSession;
  readonly laps: RideLaps;
  readonly readings: Readings;
  readonly targetW: number | null;
  readonly speedMps: number | null;
  readonly distanceM: number;
  readonly sectionDistanceM: number | null;
  readonly routePosition: RouteCursor | null;
  readonly gradeRatio: number | null;
  readonly elevationM: number | null;
  readonly blocks: readonly ReplayBlock[] | null;
  readonly availableModes: readonly ControlMode[];
  readonly selectedMode: ControlMode;
  readonly adjustment: Adjustment | null;
  readonly checkpointFailed: boolean;
  readonly terrainGradeUnconfirmed: boolean;
  readonly confirmedMode: ControlMode | null;
}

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
  recording?: { sessionId: string; journal: RideJournal },
): RideDashboards {
  const profile = plan.profile ?? defaultProfile;
  const durationMs = plan.blocks?.reduce((total, block) => total + block.durationMs, 0) ?? null;
  const ride = createRideSessionController(clock, durationMs, trainer, profile);
  const laps = createRideLaps();
  const breakdown = () => ({ version: 1 as const, laps: laps.recorded() });
  const journal = recording && journalRide(recording.sessionId, clock, ride, recording.journal, breakdown);
  let finalSave: Promise<LibraryResult<RideCheckpoint | null>> | undefined;
  let checkpointFailed = false;
  const cursor = plan.section && createRouteCursor(plan.section);
  let session = ride.dispatch({ type: 'start' });
  let readings = read();
  let speedMps: number | null = 0;
  let distanceM = 0;
  let blocks = plan.blocks;
  let intensityPct = 100;
  const terrainPct = plan.terrainPct ?? 100;
  let difficultyPct = plan.difficultyPct ?? defaultPreferences.free.difficultyPct;
  let resistancePct = 0;
  let selectedMode: ControlMode = plan.mode ?? 'uncontrolled';

  function availableModes(): ControlMode[] {
    const modes: ControlMode[] = ['uncontrolled'];
    if (session.workout?.status === 'active' && trainer?.supportsMode('erg')) modes.push('erg');
    if (cursor && (selectedMode === 'terrain' || cursor.current().gradeRatio !== null)
      && trainer?.supportsMode('terrain')) modes.push('terrain');
    if (trainer?.supportsMode('manual')) modes.push('manual');
    return modes;
  }

  function adjustment(): Adjustment | null {
    if (selectedMode === 'terrain') return { kind: 'difficulty', valuePct: difficultyPct };
    if (selectedMode === 'manual') return { kind: 'resistance', valuePct: resistancePct };
    return session.workout?.status === 'active' ? { kind: 'intensity', valuePct: intensityPct } : null;
  }

  if ((selectedMode === 'terrain' && cursor?.current().gradeRatio == null) || !availableModes().includes(selectedMode)) {
    selectedMode = 'uncontrolled';
  }

  function requestedGrade(sourceGradeRatio: number): number {
    return trainerGradeRatio(trainerGradeRatio(sourceGradeRatio, terrainPct), difficultyPct);
  }

  function snapshot(): DashboardSnapshot {
    const position = cursor?.current();
    const control = trainer?.state();
    return {
      session, laps: laps.snapshot(), readings, speedMps, distanceM, blocks, selectedMode,
      availableModes: availableModes(), adjustment: adjustment(), checkpointFailed,
      targetW: session.phase === 'active' ? plannedTargetAt(blocks ?? [], session) : null,
      sectionDistanceM: cursor?.sectionDistanceM() ?? null,
      routePosition: position ?? null,
      gradeRatio: position?.gradeRatio == null ? null : trainerGradeRatio(position.gradeRatio, terrainPct),
      elevationM: position?.elevationM ?? null,
      terrainGradeUnconfirmed: selectedMode === 'terrain' && session.phase === 'active' && control?.pendingId === null
        && (position?.gradeRatio == null || control.acknowledged?.mode !== 'terrain'
          || control.acknowledged.gradeRatio !== requestedGrade(position.gradeRatio)),
      confirmedMode: control ? (control.pendingId === null ? control.acknowledged?.mode ?? null : null) : 'uncontrolled',
    };
  }

  function record(): void {
    const recorded = ride.recordSample({ ...readings, observedAtMs: clock.nowMs(), plannedTargetW: plannedTargetAt(blocks ?? [], session),
      cumulativeDistanceM: distanceM, routePosition: cursor?.current() });
    // The recorder timestamps the sample after the motion tick.
    laps.advance(recorded.activeElapsedMs, readings.selectedPowerW);
  }

  function capture(split = false): Promise<LibraryResult<RideCheckpoint | null>> | undefined {
    return journal?.capture(session.phase, split).then(result => {
      checkpointFailed = !result.ok;
      return result;
    });
  }

  function updateTrainer(): void {
    if (!trainer || session.phase !== 'active') return;
    const position = cursor?.current();
    const targetW = plannedTargetAt(blocks ?? [], session);
    const release = { mode: 'uncontrolled' } as const;
    let target: TrainerTarget = release;
    if (readings.selectedPowerW === null) {
      trainer.releaseControl();
      return;
    }
    if (selectedMode === 'erg' && targetW !== null) target = { mode: 'erg', powerW: targetW };
    if (selectedMode === 'terrain' && position?.gradeRatio != null) {
      target = { mode: 'terrain', gradeRatio: requestedGrade(position.gradeRatio) };
    }
    if (selectedMode === 'manual') target = { mode: 'manual', resistancePct };
    const current = trainer.state();
    if (current.error === 'disconnected' || current.pendingId !== null || sameTarget(target, current.acknowledged)) return;
    if (!trainer.request(target).ok && current.acknowledged?.mode !== 'uncontrolled') trainer.request(release);
  }

  function advanceMotion(): void {
    const previous = session;
    session = ride.dispatch({ type: 'tick' });
    // A suspended tab can advance the workout clock without extrapolating old telemetry.
    const elapsedMs = Math.min(session.activeElapsedMs - previous.activeElapsedMs, maxPhysicsStepMs);
    laps.advance(session.activeElapsedMs, readings.selectedPowerW);
    readings = read();
    const motion = stepVirtualSpeed({ ...profile, speedMps: speedMps ?? 0, durationMs: elapsedMs,
      measuredPowerW: readings.selectedPowerW, gradeRatio: trainerGradeRatio(cursor?.current().gradeRatio ?? 0, terrainPct) });
    speedMps = motion.ok && readings.selectedPowerW !== null ? motion.value.speedMps : null;
    if (motion.ok) {
      distanceM += motion.value.distanceM;
      cursor?.advance(motion.value.distanceM);
    }
    if (selectedMode === 'erg' && session.workout?.status === 'complete') selectedMode = 'uncontrolled';
  }

  function tick(split = false): DashboardSnapshot {
    if (session.phase === 'active') {
      advanceMotion();
      record();
      if (split) laps.finish(false);
      void capture(split);
      updateTrainer();
    } else if (session.phase === 'paused' && checkpointFailed) {
      void capture();
    }
    return snapshot();
  }

  record();
  void capture();
  updateTrainer();
  return {
    snapshot,
    reconcileTrainer(limits, releaseCurrent) {
      if (!trainer || session.phase === 'finalizing') return snapshot();
      // Changing the controlled device always requires an explicit new mode selection.
      if (releaseCurrent) trainer.request({ mode: 'uncontrolled' });
      selectedMode = 'uncontrolled';
      trainer.handle({ type: 'disconnected' });
      if (limits) {
        trainer.handle({ type: 'reconnected', limits });
        trainer.request({ mode: 'uncontrolled' });
      }
      return snapshot();
    },
    tick: () => tick(),
    markLap: () => tick(true),
    togglePause() {
      if (session.phase === 'active') {
        advanceMotion();
        record();
        session = ride.dispatch({ type: 'pause' });
        laps.advance(session.activeElapsedMs, readings.selectedPowerW);
      } else if (session.phase === 'paused') {
        session = ride.dispatch({ type: 'resume' });
        readings = read();
        record();
        updateTrainer();
      }
      if (session.phase !== 'finalizing') void capture();
      return snapshot();
    },
    end() {
      if (session.phase === 'finalizing') return snapshot();
      if (session.phase === 'active') {
        advanceMotion();
        record();
      }
      session = ride.dispatch({ type: 'end' });
      laps.advance(session.activeElapsedMs, readings.selectedPowerW);
      laps.finish(true);
      finalSave = capture();
      return snapshot();
    },
    selectMode(mode) {
      if (session.phase === 'finalizing') return snapshot();
      if (session.phase === 'active') advanceMotion();
      else readings = read();
      if (readings.selectedPowerW === null) selectedMode = 'uncontrolled';
      else if (availableModes().includes(mode)) selectedMode = mode;
      updateTrainer();
      return snapshot();
    },
    adjust(direction) {
      if (session.phase === 'finalizing') return snapshot();
      if (session.phase === 'active') advanceMotion();
      const active = adjustment();
      if (!active) return snapshot();
      const nextPct = Math.max(0, active.valuePct + direction * 5);
      switch (active.kind) {
        case 'intensity':
          intensityPct = nextPct;
          blocks = scaleRemainingBlocks(plan.blocks ?? [], blocks ?? [], session.activeElapsedMs, intensityPct);
          break;
        case 'difficulty': difficultyPct = Math.min(maxDifficultyPct, nextPct); break;
        case 'resistance': resistancePct = Math.min(100, nextPct); break;
      }
      record();
      void capture();
      updateTrainer();
      return snapshot();
    },
    saveRecording(retry = false) {
      if (session.phase === 'finalizing' && retry) finalSave = capture();
      return finalSave ?? Promise.resolve({ ok: false, error: { code: 'invalid-entry' } });
    },
    getRecordedActivity() {
      const activity = ride.getRecordedActivity();
      return activity && { ...activity, lapBreakdown: breakdown() };
    },
  };
}

export interface RideDashboards {
  snapshot(): DashboardSnapshot;
  tick(): DashboardSnapshot;
  reconcileTrainer(limits: TrainerLimits | null, releaseCurrent: boolean): DashboardSnapshot;
  end(): DashboardSnapshot;
  togglePause(): DashboardSnapshot;
  markLap(): DashboardSnapshot;
  selectMode(mode: ControlMode): DashboardSnapshot;
  adjust(direction: -1 | 1): DashboardSnapshot;
  saveRecording(retry?: boolean): Promise<LibraryResult<RideCheckpoint | null>>;
  getRecordedActivity: ReturnType<typeof createRideSessionController>['getRecordedActivity'];
}

/** Wire the simulated pairing state to a single ride coordinator. */
export function createPairedRide(plan: DashboardPlan, clock: RideClock, devices: PairingSession,
  trainer: TrainerCoordinator, recording?: { sessionId: string; journal: RideJournal }): RideDashboards | null {
  if ((plan.blocks && !supportsWorkoutTiming(plan.blocks)) || !devices.snapshot().ready) return null;
  const activeTrainer = () => connectedSource(devices.snapshot(), 'trainer', devices.devices);
  let trainerId = activeTrainer();
  const ride = createRideDashboards(plan, clock, () => devices.snapshot().readings, trainer, recording);
  const unsubscribe = devices.subscribe(() => {
    const state = devices.snapshot();
    const next = connectedSource(state, 'trainer', devices.devices);
    if (next === trainerId) {
      if (state.readings.selectedPowerW === null) ride.selectMode('uncontrolled');
      return;
    }
    const releaseCurrent = trainerId !== null && state.connections[trainerId] === 'connected';
    trainerId = next;
    ride.reconcileTrainer(next ? state.limits : null, releaseCurrent);
  });
  return { ...ride, end() { unsubscribe(); return ride.end(); } };
}
