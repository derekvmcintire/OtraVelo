import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import type { LibraryItem, LibraryRepository } from '../application/ports/library';
import { resolveIntervals, validInterval } from '../domain/workout/custom-intervals';
import type { WorkoutInterval } from '../domain/workout/custom-intervals';
import './interval-builder.css';

const firstInterval: WorkoutInterval = { durationMs: 60_000, target: 100, unit: 'watts' };

export function IntervalBuilder({ library, initialFtpW, saved }: {
  library: LibraryRepository; initialFtpW: number | null; saved: readonly LibraryItem[];
}): ReactElement {
  const [items, setItems] = useState(saved);
  const [current, setCurrent] = useState<LibraryItem | null>(null);
  const [name, setName] = useState('');
  const [rows, setRows] = useState<readonly WorkoutInterval[]>([firstInterval]);
  const [ftpW, setFtpW] = useState(initialFtpW);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    function refresh(): void {
      void library.loadSettings().then(result => {
        if (!active) return;
        if (result.ok) setFtpW(result.value?.settings.profile.ftpW ?? null);
        else setMessage('Could not refresh rider settings. Reload before using the power preview.');
      });
    }
    window.addEventListener('focus', refresh);
    return () => { active = false; window.removeEventListener('focus', refresh); };
  }, [library]);
  const valid = rows.length > 0 && rows.every(validInterval);
  const blocks = resolveIntervals(rows, ftpW);
  const totalMs = rows.reduce((sum, row) => sum + row.durationMs, 0);
  const peakW = blocks.reduce((max, block) => Math.max(max, block.targetW ?? 0), 1);
  const allTargetsKnown = blocks.every(block => block.targetW !== null);

  function changeRows(next: WorkoutInterval[]): void { setRows(next); setMessage(''); }
  function edit(index: number, change: Partial<WorkoutInterval>): void {
    changeRows(rows.map((row, i) => i === index ? { ...row, ...change } : row));
  }
  function move(index: number, delta: number): void {
    const next = [...rows];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    changeRows(next);
  }
  async function open(id: string): Promise<void> {
    const item = items.find(row => row.id === id);
    setMessage('');
    if (!item) { setCurrent(null); setName(''); setRows([firstInterval]); return; }
    setBusy(true);
    const result = await library.read(id, item.version);
    setBusy(false);
    if (!result.ok || result.value.kind !== 'workout' || result.value.type !== 'custom') {
      setMessage('Could not open the saved workout.'); return;
    }
    setCurrent(item); setName(item.name); setRows(result.value.intervals);
  }
  async function save(): Promise<void> {
    if (!valid || !name.trim()) return;
    setBusy(true);
    const result = await library.save(current?.id ?? crypto.randomUUID(), name, current?.version ?? 0,
      { kind: 'workout', type: 'custom', intervals: rows });
    setBusy(false);
    if (!result.ok) {
      setMessage(result.error.code === 'version-conflict' ? 'Another tab edited this workout. Reload to open its latest version.'
        : 'Could not save this workout. Try again.'); return;
    }
    setCurrent(result.value); setName(result.value.name);
    setItems(previous => [...previous.filter(item => item.id !== result.value.id), result.value]);
    setMessage('Workout saved.');
  }
  return <main className="interval-builder"><a href="./#workouts">← Workouts</a><h1>Interval builder</h1>
    <fieldset disabled={busy}><div className="workout-fields">
      <label>Open workout<select value={current?.id ?? ''} onChange={e => void open(e.target.value)}>
        <option value="">New workout</option>{items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label>Workout name<input value={name} onChange={e => { setName(e.target.value); setMessage(''); }} /></label>
      <span>Rider FTP <strong>{ftpW === null ? 'Unset' : ftpW + ' W'}</strong></span>
    </div>
    <h2>Power profile</h2>
    {valid && <div className="power-profile" aria-label="Planned power by duration" role="img">
      {blocks.map(({ targetW, durationMs }, index) => <span key={index}
        title={durationMs / 1000 + ' s · ' + (targetW === null ? 'FTP needed' : Math.round(targetW) + ' W')}
        style={{ width: 100 * durationMs / totalMs + '%', height: targetW === null ? '100%' : 100 * targetW / peakW + '%',
          background: targetW === null ? 'repeating-linear-gradient(45deg,#526375 0 3px,transparent 3px 7px)'
            : targetW >= peakW * .8 ? '#dea452' : '#6398be' }} />)}
    </div>}
    <div className="builder-grid"><section><h2>Intervals</h2><ol>{rows.map((row, index) => <li key={index}>
      <div className="interval-fields">
        <label>Duration (s)<input type="number" min="0" step="any" value={Number.isFinite(row.durationMs) ? row.durationMs / 1000 : ''}
          onChange={e => edit(index, { durationMs: e.target.valueAsNumber * 1000 })} /></label>
        <label>Target<input type="number" min="0" step="any" value={Number.isFinite(row.target) ? row.target : ''}
          onChange={e => edit(index, { target: e.target.valueAsNumber })} /></label>
        <label>Target unit<select value={row.unit} onChange={e => edit(index, { unit: e.target.value === 'watts' ? 'watts' : 'percent-ftp' })}>
          <option value="watts">Watts</option><option value="percent-ftp">% FTP</option></select></label>
        <strong>{validInterval(row) && blocks[index].targetW !== null ? Math.round(blocks[index].targetW) + ' W' : '—'}</strong>
      </div><div className="row-actions">
        <button disabled={index === 0} onClick={() => move(index, -1)}>Move up</button>
        <button disabled={index === rows.length - 1} onClick={() => move(index, 1)}>Move down</button>
        <button onClick={() => changeRows([...rows.slice(0, index + 1), { ...row }, ...rows.slice(index + 1)])}>Copy</button>
        <button onClick={() => changeRows(rows.filter((_, i) => i !== index))}>Delete</button>
      </div>
      {!validInterval(row) && <span role="alert">Enter a positive duration and a target of zero or more.</span>}
      </li>)}</ol>
      <button onClick={() => changeRows([...rows, firstInterval])}>Add interval</button></section><section><h2>Workout summary</h2>
      <p>{valid ? (totalMs / 1000) + ' s total' : 'Enter at least one valid interval.'}
        {valid && !allTargetsKnown && ' · Set rider FTP to preview percentage targets.'}</p>
      <button className="save-workout" disabled={!valid || !name.trim()} onClick={() => void save()}>Save workout</button>
      <output aria-live="polite">{message}</output></section></div>
    </fieldset></main>;
}
