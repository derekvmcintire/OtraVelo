import { WorkoutStart } from './WorkoutStart';
import './replay-layout.css';
import { useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import type { RouteEntry, RouteLibrary } from '../application/library/route-library';
import { previewReplayMetrics } from '../application/workout/replay-preview';
import { defaultPreferences } from '../domain/profile/rider-settings';
import type { RiderSettings } from '../domain/profile/rider-settings';
import { generateReplayBlocks, scaleReplayBlocks } from '../domain/workout/replay-blocks';
import { maxIntervalMs, maxReplayBlocks, maxWorkoutMs, withinReplayLimits } from '../domain/workout/workout-limits';
import type { ReplayBlock, ReplaySource } from '../domain/workout/replay-blocks';

import { RouteTrace } from './RouteTrace';
import type { Route } from '../domain/route/route';

export function ReplayPreparation({ segments, source, entry, library, settings, onRide }: {
  segments: readonly Route[]; source: ReplaySource; entry: RouteEntry; library: RouteLibrary; settings: RiderSettings | null;
  onRide: (blocks: readonly ReplayBlock[]) => void;
}): ReactElement {
  const spanMs = (source.records.at(-1)?.timestampMs ?? 0) - (source.records[0]?.timestampMs ?? 0);
  const initial = settings?.preferences.replay ?? defaultPreferences.replay;
  const [start, setStart] = useState('0');
  const [end, setEnd] = useState(String(spanMs / 1000));
  const [draftAveraging, setAveraging] = useState<string>();
  const [draftScale, setScale] = useState<string>();
  const averaging = draftAveraging ?? String(initial.averagingMs / 1000);
  const scale = draftScale ?? String(initial.scalePct);
  const [name, setName] = useState(entry.name + ' replay');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const startMs = start === '' ? NaN : Math.round(Number(start) * 1000);
  const endMs = end === '' ? NaN : Math.round(Number(end) * 1000);
  const averagingMs = Math.round(Number(averaging) * 1000);
  const scalePct = scale === '' ? NaN : Number(scale);
  const preview = useMemo(() => {
    if (!Number.isFinite(scalePct) || scalePct < 0) return null;
    const result = generateReplayBlocks(source, averagingMs, { startMs, endMs });
    if (!result.ok || !result.value.some(block => block.targetW !== null)) return null;
    const blocks = scaleReplayBlocks(result.value, scalePct);
    const durationMs = blocks.reduce((sum, block) => sum + block.durationMs, 0);
    let elapsedMs = 0;
    const peak = blocks.reduce((max, block) => Math.max(max, block.targetW ?? 0), 1);
    const path = blocks.map(({ durationMs: length, targetW }) => {
      const x = elapsedMs / durationMs * 600;
      elapsedMs += length;
      return targetW === null ? '' : 'M' + x + ' ' + (75 - targetW / peak * 70) + 'H' + elapsedMs / durationMs * 600;
    }).join(' ');
    return { blocks, durationMs, path, peak, metrics: previewReplayMetrics(blocks, settings?.profile.ftpW ?? null) };
  }, [source, startMs, endMs, averagingMs, scalePct, settings]);

  async function save(): Promise<void> {
    if (!preview) return;
    setSaving(true);
    const result = await library.saveReplay(entry, name, { startMs, endMs, averagingMs, scalePct }, preview.blocks);
    setMessage(result.ok ? 'Workout saved.' : 'Could not save the workout. Try again.');
    setSaving(false);
  }
  function boundary(label: string, value: string, update: (value: string) => void): ReactElement {
    return <label>{label} (s)<input aria-label={label + ' range'} type="range" min="0" max={spanMs / 1000}
      step="0.001" value={value || 0} onChange={e => update(e.target.value)} />
      <input aria-label={label + ' seconds'} type="number" min="0" max={spanMs / 1000}
        step="0.001" value={value} onChange={e => update(e.target.value)} /></label>;
  }
  return <div className="replay-preparation"><section><h3>Full course</h3>
    {segments.length ? <div className="course-trace"><RouteTrace segments={segments} /></div> : <p>No GPS track in this file.</p>}
    <h3>Replay window</h3>
    <div className="replay-inputs">{boundary('Start', start, setStart)}{boundary('End', end, setEnd)}</div></section>
    <section><h3>Power replay</h3><div className="replay-inputs">
      <label>Averaging (s)<input type="number" min="0.001" step="0.001" value={averaging} onChange={e => setAveraging(e.target.value)} /></label>
      <label>Power scale (%)<input type="number" min="0" step="any" value={scale} onChange={e => setScale(e.target.value)} /></label>
    </div>
    {!withinReplayLimits(endMs - startMs, averagingMs) && averagingMs > 0 && endMs > startMs
      ? <p role="alert">Choose up to {maxWorkoutMs / 3600000} hours with an averaging time up to {maxIntervalMs / 3600000} hours.
        Increase averaging or shorten the window to stay within {maxReplayBlocks} blocks.</p>
      : preview ? <><small>Planned power · 0–{preview.peak.toFixed(0)} W</small><svg role="img" aria-label="Planned power over workout time" viewBox="0 0 600 80">
      <path d={preview.path} fill="none" stroke="currentColor" strokeWidth="2" /></svg>
      <div className="course-stats">
        <span>Workout time<strong>{preview.durationMs / 1000} s</strong></span>
        <span>Average power<strong>{preview.metrics.averagePowerW?.toFixed(0)} W</strong></span>
        <span>Normalized power<strong>{preview.metrics.normalizedPowerW?.toFixed(0) ?? '—'} W</strong></span>
        <span>IF<strong>{preview.metrics.intensityFactor?.toFixed(2) ?? '—'}</strong></span>
        <span>TSS<strong>{preview.metrics.trainingStressScore?.toFixed(1) ?? '—'}</strong></span>
      </div></> : <p role="alert">Choose a valid source window with recorded power, a positive averaging time and a nonnegative scale.</p>}
    {preview && <WorkoutStart blocks={preview.blocks}><div className="ride-options"><button onClick={() => onRide(preview.blocks)}>Start Ride</button></div></WorkoutStart>}
    <form onSubmit={e => { e.preventDefault(); void save(); }}><label>Workout name <input value={name}
      onChange={e => setName(e.target.value)} /></label> <button disabled={!preview || !name.trim() || saving}>Save workout</button></form>
    <p role="status">{message}</p></section></div>;
}
