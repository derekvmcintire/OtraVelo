import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import type { LibraryResult } from '../application/ports/library-result';
import type { RideCheckpoint, RideJournal } from '../application/ports/ride-journal';
import type { RideHistory } from '../application/ride/ride-history';
import { rideDuration, rideSummaryLink } from './ride-history-format';
import { RideSummary } from './RideSummary';

const statusLabels = { recording: 'Unfinished', completed: 'Completed', recovered: 'Recovered' };

export function RideHistoryPage({ history }: { history: RideHistory }): ReactElement {
  const [rows, setRows] = useState<LibraryResult<readonly RideCheckpoint[]> | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let mounted = true;
    void history.list().then(result => { if (mounted) setRows(result); });
    return () => { mounted = false; };
  }, [history, refresh]);

  async function recover(row: RideCheckpoint): Promise<void> {
    setError('');
    setRecovering(true);
    const result = await history.recover(row.sessionId, row.revision);
    setRecovering(false);
    if (result.ok) location.hash = rideSummaryLink(result.value.sessionId);
    else if (result.error.code === 'in-use') setError('This ride is open in another tab. End it there, or close that tab before recovering it.');
    else {
      setError('Could not recover the ride. Try again.');
      setRefresh(previous => previous + 1);
    }
  }

  return <main className="ride-history">
    <h1>History</h1>
    {rows === null ? <p role="status">Loading rides…</p> : !rows.ok ? <p role="alert">Could not load ride history.</p>
      : rows.value.length === 0 ? <p>No recorded rides yet.</p>
      : <ul>{rows.value.map(row => <li key={row.sessionId}>
        <span>{new Date(row.timing.startedAtUtcMs).toLocaleString()}</span>
        <span>{statusLabels[row.status]} · {rideDuration(row.timing.activeDurationMs)} active</span>
        <div className="ride-options">{row.status === 'recording'
          ? <button disabled={recovering} onClick={() => void recover(row)}>Recover ride</button>
          : <a href={rideSummaryLink(row.sessionId)}>View summary</a>}</div>
      </li>)}</ul>}
    {error && <p role="alert">{error}</p>}
  </main>;
}

export function SavedRideSummary({ history, encodedId }: { history: RideHistory; encodedId: string }): ReactElement {
  const [ride, setRide] = useState<Awaited<ReturnType<RideJournal['read']>> | null>(null);
  useEffect(() => {
    let mounted = true;
    async function load(): Promise<void> {
      try {
        const result = await history.read(decodeURIComponent(encodedId));
        if (mounted) setRide(result);
      } catch {
        if (mounted) setRide({ ok: false, error: { code: 'invalid-entry' } });
      }
    }
    void load();
    return () => { mounted = false; };
  }, [encodedId, history]);

  if (ride?.ok && ride.value.checkpoint.status !== 'recording') {
    return <RideSummary history={history} activity={ride.value.activity} recovered={ride.value.checkpoint.status === 'recovered'}
      actions={<a href="#history">Back to History</a>} />;
  }
  return <main><h1>Ride summary</h1>
    {ride === null ? <p role="status">Loading ride…</p> : <p role="alert">{ride.ok
      ? 'Recover the unfinished ride from History first.' : 'Could not open this recording.'}</p>}
    <a href="#history">Back to History</a>
  </main>;
}
