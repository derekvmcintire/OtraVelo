import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import type { RideCheckpoint, RideJournal } from '../application/ports/ride-journal';
import { historyRange, historyTotals } from '../application/ride/history-period';
import type { HistoryPeriod, PeriodTotals } from '../application/ride/history-period';
import { rideDuration } from './ride-history-format';

export function HistoryTotals({ rows, read, period, setPeriod }: {
  rows: readonly RideCheckpoint[]; read: RideJournal['read']; period: HistoryPeriod; setPeriod: (period: HistoryPeriod) => void;
}): ReactElement {
  const [totals, setTotals] = useState<PeriodTotals>();
  const { startMs, endMs } = historyRange(period, new Date());
  useEffect(() => {
    let mounted = true;
    setTotals(undefined);
    void historyTotals(rows, { startMs, endMs }, read).then(next => { if (mounted) setTotals(next); });
    return () => { mounted = false; };
  }, [rows, read, startMs, endMs]);
  return <section aria-label="Period totals">
    <h2>Riding totals</h2>
    <label>Period <select value={period} onChange={e => setPeriod(e.target.value as HistoryPeriod)}>
      <option value="week">This week</option><option value="month">This month</option><option value="year">This year</option>
    </select></label>
    <p>{new Date(startMs).toLocaleDateString()} – {new Date(endMs - 1).toLocaleDateString()}</p>
    {totals ? <>
      <dl><dt>Rides</dt><dd>{totals.count}</dd><dt>Active time</dt><dd>{rideDuration(totals.activeMs)}</dd>
        <dt>Recorded distance</dt><dd>{(totals.distanceM / 1000).toLocaleString(undefined, { maximumFractionDigits: 3 })} km</dd></dl>
      {totals.incomplete && <p>Distance is incomplete for this period.</p>}
      {!totals.count && <p>No completed or recovered rides in this period.</p>}
    </> : <p role="status">Loading totals…</p>}
  </section>;
}
