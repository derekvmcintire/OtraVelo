import { maxDifficultyPct } from '../domain/profile/rider-settings';
import { dashboardTickMs } from '../application/ride/ride-dashboards';
import { useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import type { DashboardPlan, DashboardSnapshot, RideDashboards } from '../application/ride/ride-dashboards';
import { routeSectionPoints } from '../domain/route/route';
import { RouteTrace } from './RouteTrace';
import { firstPassTrace } from './route-trace-progress';
import './ride-dashboard.css';
import './desktop-theme.css';
import { workoutIntervalAt } from '../domain/workout/replay-blocks';

const adjustmentLabels = { intensity: 'Workout intensity', difficulty: 'Terrain difficulty', resistance: 'Manual resistance' };
const modeLabels = { uncontrolled: 'Uncontrolled', erg: 'ERG', terrain: 'Terrain', manual: 'Manual' };

function elapsed(ms: number): string {
  const seconds = Math.floor(ms / 1_000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function reading(value: number | null, unit: string, precision = 0): string {
  return value === null ? '—' : value.toFixed(precision) + ' ' + unit;
}

function WorkoutChart({ blocks, workout }: {
  blocks: NonNullable<DashboardPlan['blocks']>;
  workout: NonNullable<DashboardSnapshot['session']['workout']>;
}): ReactElement {
  const maxW = blocks.reduce((peak, block) => Math.max(peak, block.targetW ?? 0), 0);
  let offsetMs = 0;
  const path = blocks.map(({ durationMs, targetW }) => {
    const startX = 800 * offsetMs / workout.durationMs;
    offsetMs += durationMs;
    return targetW === null ? '' : 'M' + startX + ' ' + (164 - 148 * targetW / Math.max(1, maxW)) + 'H' + 800 * offsetMs / workout.durationMs;
  }).join(' ');
  const x = 800 * workout.elapsedMs / workout.durationMs;
  return <section className="dashboard-panel"><div className="dashboard-heading"><h2>Workout timeline</h2>
    <span>0–{Math.round(maxW)} W</span></div>
    <svg role="img" aria-label="Planned power over time with workout cursor" viewBox="0 0 800 180" preserveAspectRatio="none">
      <path className="dashboard-trace" d={path} /><line className="dashboard-cursor" x1={x} x2={x} y2="180" />
    </svg>
    <div className="dashboard-axis"><span>{elapsed(workout.elapsedMs)} elapsed</span><span>{elapsed(workout.durationMs)} planned</span></div>
  </section>;
}

function TerrainChart({ section, points, snapshot, imperial, zoom, setZoom }: {
  points: ReturnType<typeof routeSectionPoints>;
  section: DashboardPlan['section']; snapshot: DashboardSnapshot; imperial: boolean;
  zoom: number; setZoom: (zoom: number) => void;
}): ReactElement {
  if (!section || snapshot.sectionDistanceM === null) {
    return <section className="dashboard-panel"><h2>Terrain profile</h2><p>This ride has no course geometry.</p></section>;
  }

  const spanM = section.lengthM / zoom;
  const startM = Math.max(0, Math.min(section.lengthM - spanM, snapshot.sectionDistanceM - spanM / 2));
  const unit = imperial ? 'mi' : 'km';
  const divisor = imperial ? 1_609.344 : 1_000;
  const x = (distanceM: number) => 800 * (distanceM - startM) / spanM;
  const limits = points.reduce(([min, max], point) => point.elevationM === null ? [min, max]
    : [Math.min(min, point.elevationM), Math.max(max, point.elevationM)], [Infinity, -Infinity]);
  const [lowM, highM] = limits;
  const y = (elevationM: number) => 164 - 148 * (elevationM - lowM) / Math.max(1, highM - lowM);
  const path = points.map((point, index) => point.elevationM === null ? ''
    : (points[index - 1]?.elevationM != null ? 'L' : 'M') + x(point.distanceM) + ' ' + y(point.elevationM)).join(' ');
  const cursorX = x(snapshot.sectionDistanceM);

  return <section className="dashboard-panel"><div className="dashboard-heading"><h2>Terrain profile</h2>
    <label>Distance zoom <select value={zoom} onChange={event => setZoom(Number(event.target.value))}>
      <option value={1}>Full section</option><option value={2}>2×</option><option value={4}>4×</option>
    </select></label></div>
    {path === '' && <p>Elevation is unavailable for this course.</p>}
    <svg role="img" aria-label="Course elevation over distance with route cursor" viewBox="0 0 800 180" preserveAspectRatio="none">
      <path className="dashboard-trace" d={path} /><line className="dashboard-cursor" x1={cursorX} x2={cursorX} y2="180" />
    </svg>
    <div className="dashboard-axis"><span>{(startM / divisor).toFixed(2)} {unit}</span><span>{((startM + spanM) / divisor).toFixed(2)} {unit}</span></div>
  </section>;
}

export function RideDashboard({ plan, ride, onEnd }: {
  plan: DashboardPlan; ride: RideDashboards; onEnd: () => void;
}): ReactElement {
  const [snapshot, setSnapshot] = useState(ride.snapshot);
  const [view, setView] = useState(plan.blocks ? 'workout' : 'terrain');
  const [zoom, setZoom] = useState(1);
  const section = plan.section;
  const terrain = useMemo(() => {
    const points = section ? routeSectionPoints(section) : [];
    // Include the closing connector for loops with distinct endpoints.
    const trace = section?.isClosed ? [...points, points[0]] : points;
    return { points, segments: section ? [{ points: trace }] : [] };
  }, [section]);
  const { session, readings, targetW, speedMps, distanceM, gradeRatio, elevationM, confirmedMode, selectedMode, availableModes, adjustment, blocks, checkpointFailed } = snapshot;
  const paused = session.phase === 'paused';
  const imperial = plan.profile?.units === 'imperial';
  const distanceUnit = imperial ? 'mi' : 'km';

  useEffect(() => {
    let previousWorkout = ride.snapshot().session.workout?.status;
    const timer = setInterval(() => {
      const next = ride.tick();
      if (previousWorkout === 'active' && next.session.workout?.status === 'complete') setView(current => current === 'workout' ? 'terrain' : current);
      previousWorkout = next.session.workout?.status;
      setSnapshot(next);
    }, dashboardTickMs);
    return () => clearInterval(timer);
  }, [ride]);

  useEffect(() => {
    function shortcut(event: KeyboardEvent): void {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      if (document.querySelector('dialog[open]')) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable ||
        target.closest('input, textarea, select, [role="textbox"], [role="combobox"], [role="spinbutton"]'))) return;
      if (event.key === ' ') {
        if (target instanceof Element && target.closest('button, a, [role="button"]')) return;
        event.preventDefault();
        setSnapshot(ride.togglePause());
      } else if (event.key === '+' || event.key === '=' || event.key === '-') {
        if (!ride.snapshot().adjustment) return;
        event.preventDefault();
        setSnapshot(ride.adjust(event.key === '-' ? -1 : 1));
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [ride]);

  const ridden = snapshot.routePosition && snapshot.sectionDistanceM !== null
    ? firstPassTrace(terrain.points, snapshot.routePosition, snapshot.sectionDistanceM) : undefined;
  const course = <section className="dashboard-panel"><h2>Course position</h2>
    {snapshot.routePosition ? <div className="course-trace">
      <RouteTrace segments={terrain.segments} rider={snapshot.routePosition} ridden={ridden} />
      {ridden && <p className="route-progress-key"><span>Ridden</span> · Upcoming</p>}
    </div> : <p>GPS track unavailable for this ride.</p>}
  </section>;
  const elevation = <TerrainChart section={section} points={terrain.points} snapshot={snapshot}
    imperial={imperial} zoom={zoom} setZoom={setZoom} />;
  const workoutView = view === 'workout' && blocks !== null && session.workout !== null;
  const interval = blocks && session.workout?.status === 'active' ? workoutIntervalAt(blocks, session.workout.elapsedMs) : null;
  return <main className="ride-dashboard" data-view={view}>
    <div className="dashboard-heading dashboard-title"><div><h1>{plan.name}</h1>
      <p role="status">{paused ? 'Ride paused' : session.workout?.status === 'active' ? 'Workout in progress'
        : session.workout ? 'Workout complete · Free riding' : 'Free riding'}</p></div>
      {snapshot.terrainGradeUnconfirmed && <p role="status">Requested terrain grade unconfirmed. Check trainer limits and connection.</p>}
      {checkpointFailed && <p role="alert">Could not checkpoint this ride. Recording continues while saving retries.</p>}
    </div>
    <dl className="dashboard-metrics dashboard-live-metrics">
      <div className="dashboard-primary-metric"><dt>Measured power</dt><dd>{reading(readings.selectedPowerW, 'W')}</dd></div>
      {session.workout?.status === 'active' && !paused && <div><dt>Planned power</dt><dd>{reading(targetW, 'W')}</dd></div>}
      <div><dt>Distance</dt><dd>{reading(distanceM / (imperial ? 1_609.344 : 1_000), distanceUnit, 3)}</dd></div>
      <div><dt>Virtual speed</dt><dd>{reading(speedMps === null ? null : speedMps * (imperial ? 2.23694 : 3.6), imperial ? 'mph' : 'km/h', 1)}</dd></div>
      <div><dt>Cadence</dt><dd>{reading(readings.cadenceRpm, 'rpm')}</dd></div>
      <div><dt>Heart rate</dt><dd>{reading(readings.heartRateBpm, 'bpm')}</dd></div>
      <div><dt>Course grade</dt><dd>{reading(gradeRatio === null ? null : gradeRatio * 100, '%', 1)}</dd></div>
      <div><dt>Elevation</dt><dd>{reading(imperial && elevationM !== null ? elevationM * 3.28084 : elevationM, imperial ? 'ft' : 'm')}</dd></div>
      {workoutView && interval && <><div><dt>Interval remaining</dt><dd>{elapsed(interval.remainingMs)}</dd></div>
        <div><dt>Next target</dt><dd>{interval.next ? reading(interval.next.targetW, 'W') : 'Final interval'}</dd></div></>}
    </dl>
    <div className="dashboard-heading dashboard-mode"><div className="dashboard-views" role="group" aria-label="Ride dashboard">
      {plan.blocks && <button aria-pressed={view === 'workout'} onClick={() => setView('workout')}>Workout</button>}
      <button aria-pressed={view === 'terrain'} onClick={() => setView('terrain')}>Terrain</button>
      <button aria-pressed={view === 'laps'} onClick={() => setView('laps')}>Laps</button>
    </div><p>Trainer mode <strong>{confirmedMode === null ? 'Unknown' : modeLabels[confirmedMode]}</strong></p></div>
    <div className="dashboard-charts">
      {view === 'laps' ? <section className="dashboard-panel"><h2>Lap metrics</h2>
        {[snapshot.laps.current, snapshot.laps.previous].map((lap, index) => lap && <div key={lap.number}>
          <h3>{index === 0 ? 'Current' : 'Last completed'} lap · {lap.number}</h3>
          <dl className="dashboard-metrics"><div><dt>Active lap time</dt><dd>{elapsed(lap.durationMs)}</dd></div>
            <div><dt>Average measured power</dt><dd>{reading(lap.averagePowerW, 'W')}</dd></div></dl>
        </div>)}
        {!snapshot.laps.previous && <p>No completed laps yet.</p>}
      </section> : <>{course}{elevation}{workoutView && blocks && session.workout && <WorkoutChart blocks={blocks} workout={session.workout} />}</>}
    </div>
    <section className="dashboard-controls" aria-label="Ride controls">
      <div className="dashboard-elapsed">Ride time<strong>{elapsed(session.activeElapsedMs)}</strong></div>
      <button aria-keyshortcuts="Space" onClick={() => setSnapshot(ride.togglePause())}>{paused ? 'Resume' : 'Pause'}</button>
      <button disabled={paused} onClick={() => setSnapshot(ride.markLap())}>Lap</button>
      <label>Control mode <select value={selectedMode} onChange={event => {
        const mode = availableModes.find(value => value === event.target.value);
        if (mode) setSnapshot(ride.selectMode(mode));
      }}>
        {availableModes.map(mode => <option key={mode} value={mode}>{modeLabels[mode]}</option>)}
      </select></label>
      {adjustment && <div className="dashboard-adjustment">
        <output aria-live="polite">{adjustmentLabels[adjustment.kind]} <strong>{adjustment.valuePct}%</strong></output>
        <button aria-label="Decrease active adjustment" aria-keyshortcuts="-" disabled={adjustment.valuePct === 0}
          onClick={() => setSnapshot(ride.adjust(-1))}>−</button>
        <button aria-label="Increase active adjustment" aria-keyshortcuts="+ ="
          disabled={adjustment.kind === 'difficulty' ? adjustment.valuePct >= maxDifficultyPct
            : adjustment.kind === 'resistance' && adjustment.valuePct >= 100} onClick={() => setSnapshot(ride.adjust(1))}>+</button>
      </div>}
      <span className="dashboard-shortcuts">Space pause/resume{adjustment && ' · +/− adjust'}</span>
      <button className="dashboard-end" onClick={onEnd}>End ride</button>
    </section>
  </main>;
}
