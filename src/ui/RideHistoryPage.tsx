import './history-grid.css';
import { useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import type { LibraryResult } from '../application/ports/library-result';
import type { RideCheckpoint, RideJournal } from '../application/ports/ride-journal';
import type { RideHistory } from '../application/ride/ride-history';
import { historyOrder, rideDuration, rideSummaryLink } from './ride-history-format';
import type { HistoryPeriod } from '../application/ride/history-period';
import { HistoryTotals } from './HistoryTotals';
import { RideSummary } from './RideSummary';

const statusLabels = { recording: 'Unfinished', completed: 'Completed', recovered: 'Recovered' };

export function RideHistoryPage({ history, encodedId }: { history: RideHistory; encodedId?: string }): ReactElement {
  const [period, setPeriod] = useState<HistoryPeriod>('week');
  const [oldest, setOldest] = useState(false);
  if (encodedId) return <SavedRideSummary key={encodedId} history={history} encodedId={encodedId} />;
  return <RideList history={history} period={period} setPeriod={setPeriod} oldest={oldest} setOldest={setOldest} />;
}

function RideList({ history, period, setPeriod, oldest, setOldest }: {
  oldest: boolean; setOldest: (oldest: boolean) => void;
  history: RideHistory; period: HistoryPeriod; setPeriod: (period: HistoryPeriod) => void;
}): ReactElement {
  const [rows, setRows] = useState<LibraryResult<readonly RideCheckpoint[]> | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [error, setError] = useState('');
  const ordered = useMemo(() => rows?.ok ? historyOrder(rows.value, oldest) : [], [rows, oldest]);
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
    <label className="history-order">Order <select value={oldest ? 'old' : 'new'} onChange={e => setOldest(e.target.value === 'old')}>
      <option value="new">Newest first</option><option value="old">Oldest first</option>
    </select></label><h1>History</h1>
    {rows === null ? <p role="status">Loading rides…</p> : !rows.ok ? <p role="alert">Could not load ride history.</p>
      : <div className="history-grid">{rows.value.length === 0 ? <p>No recorded rides yet.</p> : <ul>{ordered.map(row => <li key={row.sessionId}>
        <time dateTime={new Date(row.timing.startedAtUtcMs).toISOString()}>{new Date(row.timing.startedAtUtcMs).toLocaleString()}</time>
        <span>{statusLabels[row.status]} · {rideDuration(row.timing.activeDurationMs)} active</span>
        <div className="ride-options">{row.status === 'recording'
          ? <button disabled={recovering} onClick={() => void recover(row)}>Recover ride</button>
          : <a href={rideSummaryLink(row.sessionId)}>View summary</a>}</div>
      </li>)}</ul>}
      <HistoryTotals rows={rows.value} read={history.read} period={period} setPeriod={setPeriod} /></div>}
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
