import './activity-summary.css';
import './desktop-theme.css';
import { activityTrace } from './activity-trace';
import type { RecordedRideSample } from '../application/ports/recorded-activity';
import { useEffect, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import type { RecordedActivity } from '../application/ports/recorded-activity';
import type { RideCheckpoint } from '../application/ports/ride-journal';
import type { RideDashboards } from '../application/ride/ride-dashboards';
import { summarizeRide } from '../application/ride/ride-history';
import type { RideHistory } from '../application/ride/ride-history';
import { rideDuration, rideSummaryLink } from './ride-history-format';
import './ride-dashboard.css';
import { RouteTrace } from './RouteTrace';

function value(reading: number | null, digits: number, unit = ''): string {
  return reading === null ? '—' : reading.toFixed(digits) + unit;
}

interface ChartSeries {
  label: string;
  color: string;
  read: (sample: RecordedRideSample) => number | null;
  stepped?: boolean;
}
function RecordingChart({ activity, min, max, unit, label, series }: {
  activity: RecordedActivity; min: number; max: number; unit: string; label: string;
  series: readonly ChartSeries[];
}): ReactElement {
  const ceiling = Math.max(min + 1, max);
  const durationMin = activity.activeDurationMs / 60_000;
  return <><svg viewBox="0 0 720 140" role="img" aria-label={label}>
    <g className="recording-axis">
      <text x="0" y="14">{Math.round(ceiling)} {unit}</text>
      <text x="0" y="114">{Math.round(min)} {unit}</text>
      <text x="52" y="135">0 min</text>
      <text x="712" y="135" textAnchor="end">{Number(durationMin.toFixed(2))} min</text>
      <line x1="52" y1="10" x2="712" y2="10" />
      <line x1="52" y1="110" x2="712" y2="110" />
    </g>
    <g transform="translate(52 10)">{series.map(entry => {
      const trace = activityTrace(activity.samples, activity.activeDurationMs, entry.read, { min, max: ceiling }, entry.stepped ?? false);
      return <g key={entry.label} stroke={entry.color}>
        <path d={trace.path} strokeDasharray={entry.stepped ? '5 4' : undefined} />
        {trace.isolated.map((point, i) => <circle key={i} cx={point.x} cy={point.y} r="2" fill={entry.color} />)}
      </g>;
    })}</g>
  </svg><ul className="recording-legend">{series.map(entry => <li key={entry.label} style={{ color: entry.color }}>
    {entry.label}{!activity.samples.some(sample => entry.read(sample) !== null) && ' unavailable'}
  </li>)}</ul></>;
}

function ActivityCharts({ activity }: { activity: RecordedActivity }): ReactElement {
  const { samples } = activity;
  const segments: { points: (NonNullable<RecordedRideSample['routePosition']> & { distanceM: number })[] }[] = [];
  let segment: typeof segments[number] | null = null;
  for (const sample of samples) {
    if (!sample.routePosition) { segment = null; continue; }
    if (!segment) { segment = { points: [] }; segments.push(segment); }
    segment.points.push({ ...sample.routePosition, distanceM: sample.routePosition.cumulativeDistanceM });
  }
  const peakW = samples.reduce((peak, sample) => Math.max(peak, sample.selectedPowerW ?? 0, sample.plannedTargetW ?? 0), 1);
  const imperial = activity.profileSnapshot?.units === 'imperial';
  const elevation = (sample: RecordedRideSample) => {
    const elevationM = sample.routePosition?.elevationM ?? null;
    return elevationM === null ? null : elevationM * (imperial ? 3.28084 : 1);
  };
  const [low, high] = samples.reduce(([min, max], sample) => {
    const value = elevation(sample);
    return value === null ? [min, max] : [Math.min(min, value), Math.max(max, value)];
  }, [Infinity, -Infinity]);
  return <div className="activity-charts">
    <section><h2>Power</h2>
      <RecordingChart activity={activity} min={0} max={peakW} unit="W" label="Measured and planned power over active time"
        series={[
          { label: 'Planned', color: 'var(--ov-chart-high)', read: s => s.plannedTargetW, stepped: true },
          { label: 'Measured', color: 'var(--ov-accent)', read: s => s.selectedPowerW },
        ]} />
      <h2>Elevation</h2>
      {Number.isFinite(low) ? <RecordingChart activity={activity} min={low} max={high} unit={imperial ? 'ft' : 'm'}
        label="Elevation over active time" series={[{ label: 'Elevation', color: 'var(--ov-accent)', read: elevation }]} />
        : <p>Elevation unavailable</p>}
    </section>
    <section><h2>Recorded route</h2><div className="course-trace"><RouteTrace segments={segments} /></div></section>
  </div>;
}

export function RideSummary({ activity, history, name, recovered, actions, children }: {
  activity: RecordedActivity; history: RideHistory; name?: string; recovered?: boolean; actions?: ReactNode; children?: ReactNode;
}): ReactElement {
  const [exportError, setExportError] = useState(false);
  const metrics = summarizeRide(activity);
  const imperial = activity.profileSnapshot?.units === 'imperial';

  function download(): void {
    const result = history.exportFit(activity);
    setExportError(!result.ok);
    if (!result.ok) return;
    const url = URL.createObjectURL(result.value);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'otravelo-' + new Date(activity.startedAtUtcMs).toISOString().replaceAll(':', '-') + '.fit';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <main className="activity-summary">
    <h1>Ride summary</h1>
    <div className="ride-options">
      {actions}
      <button disabled={activity.samples.length === 0} onClick={download}>Download FIT</button>
    </div>
    {activity.samples.length === 0 && <p>No samples were saved for FIT export.</p>}
    {exportError && <p role="alert">Could not create the FIT file from this recording.</p>}
    {name && <h2>{name}</h2>}
    <p>{new Date(activity.startedAtUtcMs).toLocaleString()}</p>
    {recovered && <p>Recovered ride. Summary and export include the last saved checkpoint.</p>}
    <dl className="dashboard-metrics">
      <div><dt>Active time</dt><dd>{rideDuration(metrics.activeDurationMs)}</dd></div>
      <div><dt>Distance</dt><dd>{value(metrics.distanceM === null ? null : metrics.distanceM / (imperial ? 1_609.344 : 1_000),
        3, imperial ? ' mi' : ' km')}</dd></div>
      <div><dt>Average measured power</dt><dd>{value(metrics.averagePowerW, 0, ' W')}</dd></div>
      <div><dt>Normalized power</dt><dd>{value(metrics.normalizedPowerW, 0, ' W')}</dd></div>
      <div><dt>Intensity factor</dt><dd>{value(metrics.intensityFactor, 2)}</dd></div>
      <div><dt>Training stress score</dt><dd>{value(metrics.trainingStressScore, 0)}</dd></div>
    </dl>
    {children}
    {!!activity.lapBreakdown?.laps.length && <table className="ride-laps">
      <caption>Laps</caption>
      <thead><tr><th>Lap</th><th>Active time</th><th>Average measured power</th></tr></thead>
      <tbody>{activity.lapBreakdown.laps.map(lap => <tr key={lap.number}>
        <th scope="row">{lap.number}</th><td>{rideDuration(lap.durationMs)}</td><td>{value(lap.averagePowerW, 0, ' W')}</td>
      </tr>)}</tbody>
    </table>}
    {activity.samples.length > 0 && <ActivityCharts activity={activity} />}
  </main>;
}

export function FinishedRideSummary({ ride, name, history, onSaved, onClose }: {
  ride: RideDashboards; name: string; history: RideHistory; onSaved: (saved: boolean) => void; onClose: () => void;
}): ReactElement {
  const [save, setSave] = useState<RideCheckpoint | 'saving' | 'failed'>('saving');
  const activity = ride.getRecordedActivity();

  useEffect(() => {
    let mounted = true;
    void ride.saveRecording().then(result => {
      if (mounted) {
        setSave(result.ok && result.value ? result.value : 'failed');
        onSaved(result.ok && !!result.value);
      }
    });
    return () => { mounted = false; };
  }, [ride, onSaved]);

  async function retry(): Promise<void> {
    setSave('saving');
    const result = await ride.saveRecording(true);
    setSave(result.ok && result.value ? result.value : 'failed');
    onSaved(result.ok && !!result.value);
  }

  if (!activity) return <main><p role="alert">The ride recording is unavailable.</p><button onClick={onClose}>Dismiss</button></main>;
  const actions = save === 'saving' ? null : save === 'failed'
    ? <button onClick={() => void retry()}>Retry save</button>
    : <a href={rideSummaryLink(save.sessionId)} onClick={onClose}>View in History</a>;
  const finalLap = ride.snapshot().laps.previous;
  return <RideSummary activity={activity} history={history} name={name} actions={actions}>
    {finalLap && finalLap.number > 1 && <p>Final lap {finalLap.number} · {rideDuration(finalLap.durationMs)} active
      {' · Average measured power '}{value(finalLap.averagePowerW, 0, ' W')}</p>}
    {save === 'saving' ? <p role="status">Saving ride…</p>
      : save === 'failed' ? <p role="alert">Could not save this ride. Keep this tab open and retry.</p>
      : <p role="status">Ride saved.</p>}
  </RideSummary>;
}
