import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import type { RideCheckpoint, RideJournal } from '../application/ports/ride-journal';
import { historyRange, historyTotals } from '../application/ride/history-period';
import type { HistoryPeriod, PeriodTotals } from '../application/ride/history-period';
import { rideDuration } from './ride-history-format';

const headings = { week: 'Weekly Summary', month: 'Monthly Summary', year: 'Yearly Summary' };
const calendar = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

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
  return <section className="history-totals" aria-label="Period totals">
    <div className="period-picker" role="group" aria-label="Summary period">
      {(['week', 'month', 'year'] as const).map(key => <button key={key} aria-pressed={key === period}
        onClick={() => setPeriod(key)}>{key[0].toUpperCase() + key.slice(1)}</button>)}
    </div>
    <h2>{headings[period]}</h2>
    <p>{calendar.formatRange(startMs, endMs - 1)}</p>
    {totals ? <>
      <dl>
        <div className="period-distance"><dt>Recorded distance {totals.incomplete && <span>Partial</span>}</dt>
          <dd>{(totals.distanceM / 1000).toLocaleString('en-US', { maximumFractionDigits: 3 })} km</dd></div>
        <div><dt>Rides</dt><dd>{totals.count}</dd></div>
        <div><dt>Active time</dt><dd>{rideDuration(totals.activeMs)}</dd></div>
      </dl>
      {!totals.count && <p>No completed or recovered rides in this period.</p>}
    </> : <p role="status">Loading totals…</p>}
  </section>;
}
