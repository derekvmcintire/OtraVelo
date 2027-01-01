import { useWorkoutSetup } from './RideSetup';
import { WorkoutStart } from './WorkoutStart';
import './workout-browser.css';
import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import type { DashboardPlan } from '../application/ride/ride-dashboards';
import { replayAxis, replaySections } from '../domain/workout/replay-crop';
import type { RouteSection } from '../domain/route/route';
import { generateReplayBlocks, savedReplayTargets, scaleReplayBlocks } from '../domain/workout/replay-blocks';
import type { RouteEntry, RouteLibrary } from '../application/library/route-library';
import type { LibraryItem } from '../application/ports/library';
import type { CoursePreview } from '../application/ports/route-import';
import type { RiderSettings } from '../domain/profile/rider-settings';
import { resolveIntervals } from '../domain/workout/custom-intervals';
import type { ReplayBlock } from '../domain/workout/replay-blocks';
import { WorkoutPowerProfile } from './WorkoutPowerProfile';
import { workoutLink } from './workout-navigation';
import { previewReplayMetrics } from '../application/workout/replay-preview';
import './custom-setup.css';
import { CourseSectionPicker } from './CourseSectionPicker';

function WorkoutTargets({ blocks }: { blocks: readonly ReplayBlock[] }): ReactElement {
  const durationMin = blocks.reduce((sum, block) => sum + block.durationMs, 0) / 60_000;
  return <>
    <WorkoutPowerProfile blocks={blocks} />
    <div className="course-stats"><span>Workout time <strong>{durationMin.toLocaleString(undefined, { maximumSignificantDigits: 6 })} min</strong></span></div>
    <h3>Planned targets</h3><ol className="planned-targets" aria-label="Planned targets" tabIndex={0}>
      {blocks.map((block, index) => <li key={index}>
        {(block.durationMs / 60_000).toLocaleString(undefined, { maximumSignificantDigits: 6 })} min · {block.targetW === null ? 'Power unavailable' : Math.round(block.targetW) + ' W'}
      </li>)}
    </ol>
  </>;
}

function CustomCourse({ imperial, entries, library, onRide, courseKey }: {
  imperial: boolean; entries: readonly RouteEntry[]; library: RouteLibrary; courseKey?: string; onRide?: (section: RouteSection) => void;
}): ReactElement {
  const [courseId, setCourseId] = useState(courseKey || encodeURIComponent(library.builtin.id));
  const course = entries.find(entry => encodeURIComponent(entry.id) === courseId);
  const [loaded, setLoaded] = useState<{ course: RouteEntry; preview: CoursePreview | null }>({
    course: library.builtin, preview: library.defaultPreview,
  });

  useEffect(() => {
    let active = true;
    if (!course) return;
    void library.preview(course).then(result => {
      if (active) setLoaded({ course, preview: result.ok ? result.value : null });
    });
    return () => { active = false; };
  }, [course, library]);

  return <>
    <div className="course-fields"><label>Course<select value={course ? courseId : ''} onChange={event => setCourseId(event.target.value)}>
      {!course && <option value="">Selected course unavailable · choose another</option>}
      {entries.map(entry => <option key={entry.id} value={encodeURIComponent(entry.id)}>{entry.name}</option>)}
    </select></label></div>
    {!course ? <p role="alert">Choose an available course.</p> : loaded.course !== course ? <p role="status">Loading course…</p> : loaded.preview
      ? <CourseSectionPicker imperial={imperial} key={course.id} segments={loaded.preview.segments} onRide={onRide} />
      : <p role="alert">Could not open this course. Choose another course or reload.</p>}
  </>;
}

function SavedWorkout({ item, library, entries, settings, onRide, preparing, courseKey }: {
  preparing: boolean; courseKey?: string;
  item: LibraryItem; library: RouteLibrary; entries: readonly RouteEntry[]; settings: RiderSettings | null | undefined;
  onRide: (plan: DashboardPlan) => void;
}): ReactElement {
  const [workout, setWorkout] = useState<Awaited<ReturnType<RouteLibrary['workout']>>>();
  useEffect(() => {
    let active = true;
    void library.workout(item).then(result => { if (active) setWorkout(result); });
    return () => { active = false; };
  }, [item, library]);

  const [courseError, setCourseError] = useState(false);
  const [replaySection, setReplaySection] = useState<{ section: RouteSection | null; original?: readonly ReplayBlock[] }>();
  const replay = workout?.ok && workout.value.type === 'replay' ? workout.value : null;
  const { terrainPct, controlMode, valid, remember, controls, difficultyPct, scalePct } = useWorkoutSetup(replay ? 'replay' : 'custom', settings, replay?.selection?.scalePct);
  useEffect(() => {
    if (!replay) return;
    const sourceId = replay.sourceId;
    const entry = 'routeId' in replay
      ? { id: replay.routeId, version: replay.routeVersion, kind: 'route' as const, name: '' }
      : entries.find(row => row.id === sourceId);
    if (!entry) return;
    let active = true;
    void library.preview(entry).then(result => {
      if (!active) return;
      if (!result.ok) { setCourseError(true); return; }
      const { segments, replaySource } = result.value;
      const axis = replaySource && replayAxis(replaySource);
      const records = replaySource?.records;
      const spanMs = (records?.at(-1)?.timestampMs ?? 0) - (records?.[0]?.timestampMs ?? 0);
      const ratio = (ms: number) => axis ? axis.distanceM(ms) / axis.lengthM : ms / spanMs;
      const window = replay.selection;
      const sections = window && spanMs > 0
        ? replaySections(segments, ratio(window.startMs), ratio(window.endMs)) : replaySections(segments, 0, 1);
      const original = window && replaySource && generateReplayBlocks(replaySource, window.averagingMs, window);
      setReplaySection({ section: sections[0] ?? null, original: original?.ok ? original.value : undefined });
    });
    return () => { active = false; };
  }, [entries, library, replay]);

  if (!workout) return <p role="status">Loading workout…</p>;
  if (!workout.ok) return <p role="alert">Could not open this workout. Reload to try again.</p>;
  if (!preparing) {
    const blocks = workout.value.type === 'replay' ? workout.value.blocks
      : scaleReplayBlocks(resolveIntervals(workout.value.intervals, settings?.profile.ftpW ?? null),
        scalePct);
    return <><WorkoutTargets blocks={blocks} /><a className="primary" href={workoutLink(item.id, true, courseKey)}>Prepare ride</a></>;
  }
  if (workout.value.type === 'replay') {
    const { sourceId, selection } = workout.value;
    const targets = savedReplayTargets(workout.value, replaySection?.original, scalePct);
    const blocks = valid && targets ? targets : [];
    const source = entries.find(entry => entry.id === sourceId);
    return <>
      <h3>Saved power replay</h3>
      {controls}
      {replaySection && !targets && <p role="alert">Could not rescale this replay. Restore the saved scale of {selection?.scalePct}%.</p>}
      <p>FIT source {source ? <a href={'#routes/' + encodeURIComponent(sourceId)}>{source.name}</a> : 'unavailable'}</p>
      {valid && targets && <WorkoutTargets blocks={blocks} />}
      {courseError && <p role="alert">Could not reopen the replay course.</p>}
      <WorkoutStart blocks={blocks}><div className="ride-options"><button disabled={settings === undefined || !replaySection || !blocks.length}
        onClick={() => { if (replaySection) { remember(); onRide({ name: item.name, blocks, section: replaySection.section,
          profile: settings?.profile, mode: controlMode, difficultyPct, terrainPct }); } }}>
        Start power replay</button></div></WorkoutStart>
    </>;
  }
  const blocks = scaleReplayBlocks(resolveIntervals(workout.value.intervals, settings?.profile.ftpW ?? null),
    scalePct);
  const estimates = previewReplayMetrics(blocks, settings?.profile.ftpW ?? null);
  return <div className="custom-setup">
    <section><h2>Selected course</h2><WorkoutStart blocks={blocks}><CustomCourse imperial={settings?.profile.units === 'imperial'} entries={entries} library={library} courseKey={courseKey} onRide={!valid || settings === undefined || !blocks.length ? undefined
      : section => onRide({ name: item.name, blocks, section, profile: settings?.profile,
        mode: controlMode, difficultyPct, terrainPct })} /></WorkoutStart></section>
    <section><h2>Workout setup</h2>
      {settings === undefined ? <p role="status">Loading rider settings…</p> : <>
        {controls}
        {valid && <>
        <WorkoutTargets blocks={blocks} />
        <div className="course-stats">
          <span>FTP<strong>{settings?.profile.ftpW ?? '—'} W</strong></span>
          <span>Average power<strong>{estimates.averagePowerW?.toFixed(0) ?? '—'} W</strong></span>
          <span>Estimated NP<strong>{estimates.normalizedPowerW?.toFixed(0) ?? '—'} W</strong></span>
          <span>Estimated TSS<strong>{estimates.trainingStressScore?.toFixed(1) ?? '—'}</strong></span>
        </div></>}
      </>}
    </section>
  </div>;
}

export function WorkoutsPage({ library, entries, settings, workoutId, workoutPage, courseKey, onRide }: {
  library: RouteLibrary; entries: readonly RouteEntry[]; settings: RiderSettings | null | undefined; workoutId?: string; workoutPage?: string; courseKey?: string;
  onRide: (plan: DashboardPlan) => void;
}): ReactElement {
  const [listed, setListed] = useState<Awaited<ReturnType<RouteLibrary['listWorkouts']>>>();
  useEffect(() => {
    let active = true;
    void library.listWorkouts().then(result => { if (active) setListed(result); });
    return () => { active = false; };
  }, [library]);
  const items = listed?.ok ? listed.value : [];
  const selected = !workoutId ? items[0] : items.find(item => encodeURIComponent(item.id) === workoutId);

  const preparing = workoutPage === 'prepare' && !!selected;
  if (preparing && selected) return <main className="workout-browser workout-preparation">
    <a href={workoutLink(selected.id, false, courseKey)}>Back to Workouts</a><h1>{selected.name}</h1>
    <SavedWorkout key={selected.id + '/' + (courseKey ?? '')} item={selected} library={library} entries={entries}
      settings={settings} onRide={onRide} preparing courseKey={courseKey} />
  </main>;
  return <main className="workout-browser"><h1>Workouts</h1><div className="library-layout">
    <aside aria-label="Saved workouts">
      {items.length > 0 && <ul>{items.map(item => <li key={item.id}>
        <a href={workoutLink(item.id, false, courseKey)} aria-current={item === selected ? 'true' : undefined}>{item.name}<small>{item === selected ? 'Selected workout' : 'View workout ›'}</small></a>
      </li>)}</ul>}
      <a className="primary" href="?view=builder">Interval builder</a>
    </aside>
    <section aria-label="Workout preview">{selected ? <>
      <h2>{selected.name}</h2>
      <SavedWorkout key={selected.id} item={selected} library={library} entries={entries} settings={settings} onRide={onRide} preparing={false} courseKey={courseKey} />
    </> : !listed ? <p role="status">Loading workouts…</p>
      : !listed.ok ? <p role="alert">Could not load saved workouts. Reload to try again.</p>
      : workoutId ? <p role="alert">This saved workout is unavailable.</p>
      : <p>{items.length ? 'Choose a saved workout.' : 'Saved custom workouts and power replays appear here.'}</p>}
    </section>
  </div></main>;
}
