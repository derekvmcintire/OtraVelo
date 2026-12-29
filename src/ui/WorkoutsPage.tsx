import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import type { DashboardPlan } from '../application/ride/ride-dashboards';
import { createRouteSection } from '../domain/route/route';
import type { RouteSection } from '../domain/route/route';
import { scaleReplayBlocks } from '../domain/workout/replay-blocks';
import type { RouteEntry, RouteLibrary } from '../application/library/route-library';
import type { LibraryItem } from '../application/ports/library';
import type { CoursePreview } from '../application/ports/route-import';
import type { RiderSettings } from '../domain/profile/rider-settings';
import { resolveIntervals } from '../domain/workout/custom-intervals';
import type { ReplayBlock } from '../domain/workout/replay-blocks';
import { previewReplayMetrics } from '../application/workout/replay-preview';
import './custom-setup.css';
import { CourseSectionPicker } from './CourseSectionPicker';

function WorkoutTargets({ blocks }: { blocks: readonly ReplayBlock[] }): ReactElement {
  const durationS = blocks.reduce((sum, block) => sum + block.durationMs, 0) / 1000;
  return <>
    <div className="course-stats"><span>Workout time <strong>{durationS} s</strong></span></div>
    <details><summary>Planned targets</summary><ol>
      {blocks.map((block, index) => <li key={index}>
        {block.durationMs / 1000} s · {block.targetW === null ? 'Power unavailable' : Math.round(block.targetW) + ' W'}
      </li>)}
    </ol></details>
  </>;
}

function CustomCourse({ entries, library, onRide }: {
  entries: readonly RouteEntry[]; library: RouteLibrary; onRide?: (section: RouteSection) => void;
}): ReactElement {
  const [courseId, setCourseId] = useState(library.builtin.id);
  const course = entries.find(entry => entry.id === courseId) ?? library.builtin;
  const [loaded, setLoaded] = useState<{ course: RouteEntry; preview: CoursePreview | null }>({
    course: library.builtin, preview: library.defaultPreview,
  });

  useEffect(() => {
    let active = true;
    void library.preview(course).then(result => {
      if (active) setLoaded({ course, preview: result.ok ? result.value : null });
    });
    return () => { active = false; };
  }, [course, library]);

  return <>
    <div className="course-fields"><label>Course<select value={course.id} onChange={event => setCourseId(event.target.value)}>
      {entries.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
    </select></label></div>
    {loaded.course !== course ? <p role="status">Loading course…</p> : loaded.preview
      ? <CourseSectionPicker key={course.id} segments={loaded.preview.segments} onRide={onRide} />
      : <p role="alert">Could not open this course. Choose another course or reload.</p>}
  </>;
}

function SavedWorkout({ item, library, entries, settings, onRide }: {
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
  const [replaySection, setReplaySection] = useState<{ section: RouteSection | null }>();
  const replay = workout?.ok && workout.value.type === 'replay' ? workout.value : null;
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
      const route = result.value.segments[0];
      const section = route && createRouteSection(route, 0, route.lengthM);
      setReplaySection({ section: section?.ok ? section.value : null });
    });
    return () => { active = false; };
  }, [entries, library, replay]);

  if (!workout) return <p role="status">Loading workout…</p>;
  if (!workout.ok) return <p role="alert">Could not open this workout. Reload to try again.</p>;
  if (workout.value.type === 'replay') {
    const { sourceId, blocks } = workout.value;
    const source = entries.find(entry => entry.id === sourceId);
    return <>
      <h3>Saved power replay</h3>
      <p>FIT source {source ? <a href={'#routes/' + encodeURIComponent(sourceId)}>{source.name}</a> : 'unavailable'}</p>
      <WorkoutTargets blocks={blocks} />
      {courseError && <p role="alert">Could not reopen the replay course.</p>}
      <div className="ride-options"><button disabled={settings === undefined || !replaySection || !blocks.length}
        onClick={() => { if (replaySection) onRide({ name: item.name, blocks, section: replaySection.section,
          profile: settings?.profile, mode: settings?.preferences.replay.mode, difficultyPct: settings?.preferences.free.difficultyPct }); }}>
        Start power replay</button></div>
    </>;
  }
  const blocks = scaleReplayBlocks(resolveIntervals(workout.value.intervals, settings?.profile.ftpW ?? null),
    settings?.preferences.custom.scalePct ?? 100);
  const estimates = previewReplayMetrics(blocks, settings?.profile.ftpW ?? null);
  return <div className="custom-setup">
    <div><h3>Selected course</h3>
    <CustomCourse entries={entries} library={library} onRide={settings === undefined || !blocks.length ? undefined
      : section => onRide({ name: item.name, blocks, section, profile: settings?.profile,
        mode: settings?.preferences.custom.mode, difficultyPct: settings?.preferences.free.difficultyPct })} />
    </div>
    <div><h3>Prepare custom workout</h3>
      {settings === undefined ? <p role="status">Loading rider settings…</p> : <>
        <WorkoutTargets blocks={blocks} />
        <div className="course-stats">
          <span>Power scale<strong>{settings?.preferences.custom.scalePct ?? 100}%</strong></span>
          <span>FTP<strong>{settings?.profile.ftpW ?? '—'} W</strong></span>
          <span>Average power<strong>{estimates.averagePowerW?.toFixed(0) ?? '—'} W</strong></span>
          <span>Estimated NP<strong>{estimates.normalizedPowerW?.toFixed(0) ?? '—'} W</strong></span>
          <span>Estimated TSS<strong>{estimates.trainingStressScore?.toFixed(1) ?? '—'}</strong></span>
        </div>
      </>}
    </div>
  </div>;
}

export function WorkoutsPage({ library, entries, settings, workoutId, onRide }: {
  library: RouteLibrary; entries: readonly RouteEntry[]; settings: RiderSettings | null | undefined; workoutId?: string;
  onRide: (plan: DashboardPlan) => void;
}): ReactElement {
  const [listed, setListed] = useState<Awaited<ReturnType<RouteLibrary['listWorkouts']>>>();
  useEffect(() => {
    let active = true;
    void library.listWorkouts().then(result => { if (active) setListed(result); });
    return () => { active = false; };
  }, [library]);
  const items = listed?.ok ? listed.value : [];
  const selected = items.find(item => encodeURIComponent(item.id) === workoutId);

  return <main><h1>Workouts</h1><div className="library-layout">
    <aside aria-label="Saved workouts">
      {items.length > 0 && <ul>{items.map(item => <li key={item.id}>
        <a href={'#workouts/' + encodeURIComponent(item.id)} aria-current={item === selected ? 'true' : undefined}>{item.name}</a>
      </li>)}</ul>}
      <a className="primary" href="?view=builder">Interval builder</a>
    </aside>
    <section aria-label="Workout preview">{selected ? <>
      <h2>{selected.name}</h2>
      <SavedWorkout key={selected.id} item={selected} library={library} entries={entries} settings={settings} onRide={onRide} />
    </> : !listed ? <p role="status">Loading workouts…</p>
      : !listed.ok ? <p role="alert">Could not load saved workouts. Reload to try again.</p>
      : workoutId ? <p role="alert">This saved workout is unavailable.</p>
      : <p>{items.length ? 'Choose a saved workout.' : 'Saved custom workouts and power replays appear here.'}</p>}
    </section>
  </div></main>;
}
