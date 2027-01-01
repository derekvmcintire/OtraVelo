import { createSettingsReader } from './settings-reader';
import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type { LibraryItem, LibraryRepository, SavedSettings } from '../application/ports/library';
import { resolveIntervals, validInterval, validIntervals } from '../domain/workout/custom-intervals';
import { maxCustomIntervals, maxIntervalMs, maxWorkoutMs } from '../domain/workout/workout-limits';
import type { WorkoutInterval } from '../domain/workout/custom-intervals';
import { RiderSettingsPage } from './RiderSettingsPage';
import { appendCopy, moveInterval } from './interval-order';
import './interval-builder.css';
import { WorkoutPowerProfile } from './WorkoutPowerProfile';

const firstInterval: WorkoutInterval = { durationMs: 60_000, target: 100, unit: 'watts' };

export function IntervalBuilder({ library, initialFtpW, saved }: {
  library: LibraryRepository; initialFtpW: number | null; saved: readonly LibraryItem[];
}): ReactElement {
  const [items, setItems] = useState(saved);
  const [current, setCurrent] = useState<LibraryItem | null>(null);
  const [name, setName] = useState('');
  const [rows, setRows] = useState<readonly WorkoutInterval[]>([firstInterval]);
  const [unit, setUnit] = useState<WorkoutInterval['unit'] | 'mixed'>('watts');
  const [targetEdited, setTargetEdited] = useState(false);
  const cancelRefresh = useRef<() => void>(undefined);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [ftpW, setFtpW] = useState(initialFtpW);
  const [editingProfile, setEditingProfile] = useState<SavedSettings | null>();
  const [message, setMessage] = useState('');
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const reader = createSettingsReader(library.loadSettings);
    cancelRefresh.current = reader.cancel;
    function refresh(): void {
      void reader.refresh().then(result => {
        if (!result) return;
        setRefreshFailed(!result.ok);
        if (result.ok) setFtpW(result.value?.settings.profile.ftpW ?? null);
        else setFtpW(null);
      });
    }
    window.addEventListener('focus', refresh);
    return () => { reader.cancel(); window.removeEventListener('focus', refresh); };
  }, [library]);
  const missingFtp = ftpW === null && unit === 'percent-ftp';
  const valid = validIntervals(rows);
  const blocks = resolveIntervals(rows, ftpW);
  const totalMs = rows.reduce((sum, row) => sum + row.durationMs, 0);
  const allTargetsKnown = blocks.every(block => block.targetW !== null);

  function changeRows(next: WorkoutInterval[]): void {
    if (!next.length) setTargetEdited(false);
    setRows(next);
    setMessage('');
  }
  function edit(index: number, change: Partial<WorkoutInterval>): void {
    if (change.target !== undefined) setTargetEdited(true);
    changeRows(rows.map((row, i) => i === index ? { ...row, ...change } : row));
  }
  function move(from: number, to: number): void {
    if (from !== to) changeRows(moveInterval(rows, from, to));
  }
  function endDrag(): void {
    setDragFrom(null);
    setDropAt(null);
  }
  function copy(index: number): void {
    const next = appendCopy(rows, index);
    if (next) changeRows(next);
    else setMessage('Cannot copy. Check interval values and workout limits.');
  }
  async function open(id: string): Promise<void> {
    const item = items.find(row => row.id === id);
    setMessage('');
    if (!item) { setCurrent(null); setName(''); setUnit('watts'); setTargetEdited(false); setRows([firstInterval]); return; }
    setBusy(true);
    const result = await library.read(id, item.version);
    setBusy(false);
    if (!result.ok || result.value.kind !== 'workout' || result.value.type !== 'custom') {
      setMessage('Could not open the saved workout.'); return;
    }
    const intervals = result.value.intervals;
    const firstUnit = intervals[0].unit;
    setUnit(intervals.every(row => row.unit === firstUnit) ? firstUnit : 'mixed');
    setTargetEdited(false);
    setCurrent(item); setName(item.name); setRows(intervals);
  }
  async function save(): Promise<void> {
    if (!valid || !name.trim() || (!current && missingFtp)) return;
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
  useEffect(() => {
    let active = true;
    function navigate(): void {
      if (location.hash !== '#settings') {
        setEditingProfile(undefined);
        return;
      }
      void library.loadSettings().then(result => {
        if (!active || location.hash !== '#settings') return;
        if (result.ok) setEditingProfile(result.value);
        else {
          setMessage('Could not open rider settings. Try again.');
          location.hash = '';
        }
      });
    }
    navigate();
    window.addEventListener('hashchange', navigate);
    return () => { active = false; window.removeEventListener('hashchange', navigate); };
  }, [library]);

  function returnToBuilder(): void {
    location.hash = '';
    setEditingProfile(undefined);
  }
  if (editingProfile !== undefined) return <RiderSettingsPage library={library} initial={editingProfile}
    onBack={returnToBuilder} onSaved={saved => {
      cancelRefresh.current?.();
      setRefreshFailed(false);
      setFtpW(saved.settings.profile.ftpW);
      returnToBuilder();
    }} />;
  return <main className="interval-builder"><a href="./#workouts">← Workouts</a><h1>Interval builder</h1>
    <fieldset disabled={busy}><div className="workout-fields">
      <label>Open workout<select value={current?.id ?? ''} onChange={e => void open(e.target.value)}>
        <option value="">New workout</option>{items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label>Workout name<input value={name} onChange={e => { setName(e.target.value); setMessage(''); }} /></label>
    </div>
    <p>{ftpW === null ? <a href="#settings">Set FTP in Rider Settings</a> : <>Rider FTP <strong>{ftpW} W</strong></>}</p>
    {refreshFailed && <p role="alert">Could not refresh rider settings. Return to this tab to retry.</p>}
    {unit !== 'mixed' && <label className="workout-unit">Workout target unit
      <select value={unit} disabled={!!current || targetEdited || rows.length > 1}
        onChange={event => {
          const next = event.target.value === 'percent-ftp' ? 'percent-ftp' : 'watts';
          setUnit(next);
          changeRows(rows.map(row => ({ ...row, unit: next })));
        }}>
        <option value="watts">Watts</option><option value="percent-ftp" disabled={ftpW === null}>% FTP</option>
      </select>
    </label>}
    <h2>Power profile</h2>
    {valid && <WorkoutPowerProfile blocks={blocks} showScale={false} />}
    <div className="builder-grid"><section><h2>Intervals</h2><ol>{rows.map((row, index) => <li key={index}
      className={dropAt === index ? 'drop-target' : undefined}
      onDragOver={event => {
        if (dragFrom === null) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setDropAt(index);
      }}
      onDrop={event => {
        if (dragFrom === null) return;
        event.preventDefault();
        move(dragFrom, index);
        endDrag();
      }}>
      <span className="interval-grip" draggable={!busy} title="Drag to reorder" onDragEnd={endDrag}
        onDragStart={event => {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('application/x-workout-interval', String(index));
          setDragFrom(index);
        }}>⠿</span>
      <div className="interval-fields">
        <label>Duration (min)<input type="number" min="0" step="any" value={Number.isFinite(row.durationMs) ? row.durationMs / 60_000 : ''}
          onChange={e => edit(index, { durationMs: e.target.valueAsNumber * 60_000 })} /></label>
        {/* Native number controls step from min. Keep the offset of manually entered watts. */}
        <label>Target<input disabled={ftpW === null && row.unit === 'percent-ftp'} type="number" step={row.unit === 'watts' ? 10 : 'any'}
          min={row.unit === 'watts' && Number.isFinite(row.target) ? row.target % 10 : 0}
          value={Number.isFinite(row.target) ? row.target : ''}
          onChange={e => edit(index, { target: row.unit === 'watts' ? Math.max(0, e.target.valueAsNumber) : e.target.valueAsNumber })} /></label>
        {unit === 'mixed' && <label>Target unit<select value={row.unit} onChange={e => edit(index, { unit: e.target.value === 'watts' ? 'watts' : 'percent-ftp' })}>
          <option value="watts">Watts</option><option value="percent-ftp" disabled={ftpW === null}>% FTP</option></select></label>}
        {row.unit === 'percent-ftp' && <strong>{validInterval(row) && blocks[index].targetW !== null ? Math.round(blocks[index].targetW) + ' W'
          : ftpW === null ? 'FTP required' : '—'}</strong>}
      </div><div className="row-actions">
        <button disabled={index === 0} onClick={() => move(index, index - 1)}>Move up</button>
        <button disabled={index === rows.length - 1} onClick={() => move(index, index + 1)}>Move down</button>
        <button disabled={rows.length >= maxCustomIntervals || totalMs + row.durationMs > maxWorkoutMs || (ftpW === null && row.unit === 'percent-ftp')} onClick={() => copy(index)}>Copy</button>
        <button onClick={() => changeRows(rows.filter((_, i) => i !== index))}>Delete</button>
      </div>
      {!validInterval(row) && <span role="alert">Enter a duration above zero and up to {maxIntervalMs / 60000} minutes, and a nonnegative target.</span>}
      </li>)}</ol>
      <button disabled={rows.length >= maxCustomIntervals || missingFtp}
        onClick={() => changeRows([...rows, { ...firstInterval, unit: unit === 'mixed' ? 'watts' : unit }])}>Add interval</button></section><section><h2>Workout summary</h2>
      {totalMs > maxWorkoutMs && <p role="alert">Shorten the workout to fit the total time limit.</p>}
      <p>{valid ? (totalMs / 60_000).toLocaleString(undefined, { maximumSignificantDigits: 6 }) + ' min total' : 'Enter at least one valid interval.'}
        {valid && !allTargetsKnown && ' · Set rider FTP to preview percentage targets.'}</p>
      <button className="save-workout" disabled={!valid || !name.trim() || (!current && missingFtp)} onClick={() => void save()}>Save workout</button>
      <output aria-live="polite">{message}</output></section></div>
    </fieldset></main>;
}
