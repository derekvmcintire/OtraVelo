import { useRef, useState, type ReactElement } from 'react';
import { lapMetrics, metricLimit, rideMetrics, workoutMetrics } from '../application/ports/metric-preferences';
import type { Metric, MetricPreferences } from '../application/ports/metric-preferences';
import type { DashboardSnapshot } from '../application/ride/ride-dashboards';
import { workoutIntervalAt } from '../domain/workout/replay-blocks';
import { elapsed } from './ride-time';

const labels: Record<Metric, string> = {
  relativePower: 'Power per kg', power: 'Measured power', target: 'Planned power', distance: 'Distance', speed: 'Virtual speed',
  cadence: 'Cadence', heart: 'Heart rate', grade: 'Course grade', elevation: 'Elevation',
  remaining: 'Interval remaining', next: 'Next target', lapTime: 'Lap Active Time', lapPower: 'Lap Avg Power',
};

function reading(value: number | null, unit: string, precision = 0): string {
  return value === null ? '—' : value.toFixed(precision) + ' ' + unit;
}

export function LiveMetrics({ snapshot, imperial, workout, preferences, riderMassKg }: {
  snapshot: DashboardSnapshot; imperial: boolean; workout: boolean; preferences?: MetricPreferences; riderMassKg?: number;
}): ReactElement {
  const [selected, setSelected] = useState<readonly Metric[]>(() => preferences?.load(workout) ?? (workout
    ? ['power', 'target', 'distance', 'speed', 'cadence', 'heart', 'remaining', 'next', ...lapMetrics]
    : [...rideMetrics, ...lapMetrics]));
  const [previous, setPrevious] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const choice = useRef<HTMLSelectElement>(null);
  const { session, blocks, readings, targetW, speedMps, distanceM, gradeRatio, elevationM, laps } = snapshot;
  const lap = previous ? laps.previous : laps.current;
  const active = session.workout?.status === 'active';
  const interval = blocks && session.workout && active ? workoutIntervalAt(blocks, session.workout.elapsedMs) : null;
  const values: Record<Metric, string> = {
    relativePower: reading(riderMassKg && readings.selectedPowerW !== null ? readings.selectedPowerW / riderMassKg : null, 'W/kg', 2),
    power: reading(readings.selectedPowerW, 'W'), target: reading(targetW, 'W'),
    distance: reading(distanceM / (imperial ? 1_609.344 : 1_000), imperial ? 'mi' : 'km', 3),
    speed: reading(speedMps === null ? null : speedMps * (imperial ? 2.23694 : 3.6), imperial ? 'mph' : 'km/h', 1),
    cadence: reading(readings.cadenceRpm, 'rpm'), heart: reading(readings.heartRateBpm, 'bpm'),
    grade: reading(gradeRatio === null ? null : gradeRatio * 100, '%', 1),
    elevation: reading(imperial && elevationM !== null ? elevationM * 3.28084 : elevationM, imperial ? 'ft' : 'm'),
    remaining: interval ? elapsed(interval.remainingMs) : '—',
    next: !interval ? '—' : interval.next ? reading(interval.next.targetW, 'W') : 'Final interval',
    lapTime: lap ? elapsed(lap.durationMs) : '—', lapPower: reading(lap?.averagePowerW ?? null, 'W'),
  };
  const available = [...rideMetrics, ...(workout ? workoutMetrics : []), ...lapMetrics].filter(id => !selected.includes(id));
  const isLap = (id: Metric) => lapMetrics.some(metric => metric === id);
  const rideGroup = selected.filter(id => !isLap(id));
  const lapGroup = selected.filter(isLap);
  const full = selected.length >= metricLimit;

  function save(next: Metric[]): void {
    setSelected(next);
    preferences?.save(workout, next);
  }
  function move(id: Metric, neighbor: Metric): void {
    const next = [...selected];
    next[selected.indexOf(neighbor)] = id;
    next[selected.indexOf(id)] = neighbor;
    save(next);
  }
  function cards(group: Metric[]): ReactElement {
    return <dl className="dashboard-metrics">{group.map(id =>
      <div key={id} className={id === 'power' ? 'dashboard-primary-metric' : undefined}>
        <dt>{labels[id]}</dt><dd>{values[id]}</dd>
      </div>)}</dl>;
  }
  return <aside className="dashboard-live-metrics" aria-label="Live metrics">
    <button onClick={() => dialog.current?.showModal()}>Edit metrics</button>
    {cards(rideGroup.filter(id => active || !workoutMetrics.some(metric => metric === id)))}
    {lapGroup.length > 0 && <div className="lap-readings">
      <div className="dashboard-views">
        <button aria-pressed={!previous} onClick={() => setPrevious(false)}>Current lap</button>
        <button disabled={!laps.previous} aria-pressed={previous} onClick={() => setPrevious(true)}>Previous lap</button>
      </div>
      {cards(lapGroup)}
    </div>}
    <dialog ref={dialog} className="metric-editor" aria-label="Edit metrics">
      <div className="dashboard-heading"><strong>Edit metrics · {selected.length} / {metricLimit}</strong>
        <button onClick={() => dialog.current?.close()}>Done</button></div>
      {[rideGroup, lapGroup].map((group, index) => group.length > 0 && <section key={index}>
        <h3>{index ? 'Lap' : 'Ride'}</h3>
        {group.map((id, i) => <div className="metric-row" key={id}><span>{labels[id]}</span>
          <button aria-label={'Move ' + labels[id] + ' up'} disabled={!i} onClick={() => move(id, group[i - 1])}>↑</button>
          <button aria-label={'Move ' + labels[id] + ' down'} disabled={i === group.length - 1} onClick={() => move(id, group[i + 1])}>↓</button>
          <button aria-label={'Remove ' + labels[id]} onClick={() => save(selected.filter(item => item !== id))}>Remove</button>
        </div>)}
      </section>)}
      <p role="status">{full ? 'All 10 slots are full. Remove a reading to add another.'
        : !available.length ? 'All available readings are shown.' : 'Changes apply immediately.'}</p>
      <div className="metric-row"><select ref={choice} aria-label="Available metric" disabled={full || !available.length}>
        {available.map(id => <option key={id} value={id}>{labels[id]}</option>)}</select>
        <button disabled={full || !available.length} onClick={() => {
          const id = available.find(item => item === choice.current?.value);
          if (id && !full) save([...selected, id]);
        }}>Add</button></div>
    </dialog>
  </aside>;
}
