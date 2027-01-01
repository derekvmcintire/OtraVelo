import { useWorkoutSetup } from './RideSetup';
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

import { initialAverageSeconds, validAverageSeconds } from './replay-averaging';
import { RouteTrace } from './RouteTrace';
import { routeSectionPoints, sectionElevationGain, type Route, type RouteSection } from '../domain/route/route';
import { replayAxis, replaySections } from '../domain/workout/replay-crop';
import { elevationText, RouteCrop, type Bounds } from './RouteCrop';

export function ReplayPreparation({ segments, source, entry, library, settings, onRide }: {
  segments: readonly Route[]; source: ReplaySource; entry: RouteEntry; library: RouteLibrary; settings: RiderSettings | null;
  onRide: (blocks: readonly ReplayBlock[], section: RouteSection | null, difficultyPct: number, mode: 'erg' | 'terrain', terrainPct: number) => void;
}): ReactElement {
  const spanMs = (source.records.at(-1)?.timestampMs ?? 0) - (source.records[0]?.timestampMs ?? 0);
  const initial = settings?.preferences.replay ?? defaultPreferences.replay;
  const axis = useMemo(() => replayAxis(source), [source]);
  const limit = axis?.lengthM ?? spanMs;
  const [bounds, setBounds] = useState<Bounds>([0, limit]);
  const sections = replaySections(segments, bounds[0] / limit, bounds[1] / limit);
  const imperial = settings?.profile.units === 'imperial';
  const gainM = sections.reduce<number | null>((sum, section) => {
    const gain = sectionElevationGain(section);
    return sum === null || gain === null ? null : sum + gain;
  }, sections.length ? 0 : null);
  const [draftAveraging, setAveraging] = useState<string>();
  const { terrainPct, controlMode, valid, controls, scalePct, difficultyPct } = useWorkoutSetup('replay', settings);
  const averaging = draftAveraging ?? String(initialAverageSeconds(initial.averagingMs));
  const [name, setName] = useState(entry.name + ' replay');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [startMs, endMs] = bounds.map(value => axis ? axis.timeMs(value) : Math.round(value));
  const seconds = Number(averaging);
  const averagingMs = validAverageSeconds(seconds) ? seconds * 1000 : 0;
  const preview = useMemo(() => {
    if (!valid || !averagingMs) return null;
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
  }, [source, startMs, endMs, averagingMs, scalePct, settings, valid]);

  async function save(): Promise<void> {
    if (!preview) return;
    setSaving(true);
    const result = await library.saveReplay(entry, name, { startMs, endMs, averagingMs, scalePct }, preview.blocks);
    setMessage(result.ok ? 'Workout saved.' : 'Could not save the workout. Try again.');
    setSaving(false);
  }
  return <div className="replay-preparation"><section><h3>Selected course</h3>
    {segments.length ? <div className="course-trace"><RouteTrace segments={sections.map(section => ({
      points: routeSectionPoints(section),
    }))} /></div> : <p>No GPS track in this file.</p>}
    <RouteCrop course={segments} bounds={bounds} limit={limit} seconds={!axis} imperial={imperial}
      onChange={setBounds} />
    {segments.length > 0 && <p aria-live="polite">Elevation gain <strong>{elevationText(gainM, imperial)}</strong></p>}</section>
    <section><h3>Power replay</h3><div className="replay-inputs">
      <label>Averaging (s) {averagingMs > 0 && <strong>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</strong>}
        <input type="number" min="30" step="30" max={maxIntervalMs / 1000} required aria-invalid={!averagingMs}
          value={averaging} onChange={e => setAveraging(e.target.value)} /></label>
      {controls}
    </div>
    {!averagingMs ? <p role="alert">Enter a multiple of 30 seconds from 30 to {maxIntervalMs / 1000}.</p>
      : !withinReplayLimits(endMs - startMs, averagingMs) && endMs > startMs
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
    {preview && <WorkoutStart blocks={preview.blocks}><div className="ride-options"><button onClick={() => onRide(preview.blocks, sections[0] ?? null, difficultyPct, controlMode, terrainPct)}>Start Ride</button></div></WorkoutStart>}
    <form onSubmit={e => { e.preventDefault(); void save(); }}><label>Workout name <input value={name}
      onChange={e => setName(e.target.value)} /></label> <button disabled={!preview || !name.trim() || saving}>Save workout</button></form>
    <p role="status">{message}</p></section></div>;
}
