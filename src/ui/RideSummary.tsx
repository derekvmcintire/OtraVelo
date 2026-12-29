import { useEffect, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import type { RecordedActivity } from '../application/ports/recorded-activity';
import type { RideCheckpoint } from '../application/ports/ride-journal';
import type { RideDashboards } from '../application/ride/ride-dashboards';
import { summarizeRide } from '../application/ride/ride-history';
import type { RideHistory } from '../application/ride/ride-history';
import { rideDuration, rideSummaryLink } from './ride-history-format';
import './ride-dashboard.css';

function value(reading: number | null, digits: number, unit = ''): string {
  return reading === null ? '—' : reading.toFixed(digits) + unit;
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

  return <main>
    <h1>Ride summary</h1>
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
    <div className="ride-options">
      {actions}
      <button disabled={activity.samples.length === 0} onClick={download}>Download FIT</button>
    </div>
    {activity.samples.length === 0 && <p>No samples were saved for FIT export.</p>}
    {exportError && <p role="alert">Could not create the FIT file from this recording.</p>}
  </main>;
}

export function FinishedRideSummary({ ride, name, history, onClose }: {
  ride: RideDashboards; name: string; history: RideHistory; onClose: () => void;
}): ReactElement {
  const [save, setSave] = useState<RideCheckpoint | 'saving' | 'failed'>('saving');
  const activity = ride.getRecordedActivity();

  useEffect(() => {
    let mounted = true;
    void ride.saveRecording().then(result => {
      if (mounted) setSave(result.ok && result.value ? result.value : 'failed');
    });
    return () => { mounted = false; };
  }, [ride]);

  async function retry(): Promise<void> {
    setSave('saving');
    const result = await ride.saveRecording(true);
    setSave(result.ok && result.value ? result.value : 'failed');
  }

  if (!activity) return <main><p role="alert">The ride recording is unavailable.</p><button onClick={onClose}>Back to preparation</button></main>;
  const actions = save === 'saving' ? null : save === 'failed'
    ? <button onClick={() => void retry()}>Retry save</button>
    : <><button onClick={onClose}>Back to preparation</button>
      <a href={rideSummaryLink(save.sessionId)} onClick={onClose}>View in History</a></>;
  return <RideSummary activity={activity} history={history} name={name} actions={actions}>
    {save === 'saving' ? <p role="status">Saving ride…</p>
      : save === 'failed' ? <p role="alert">Could not save this ride. Keep this tab open and retry.</p>
      : <p role="status">Ride saved.</p>}
  </RideSummary>;
}
