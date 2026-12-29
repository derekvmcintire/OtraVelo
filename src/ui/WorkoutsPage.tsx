import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import type { RouteEntry, RouteLibrary } from '../application/library/route-library';
import type { LibraryItem } from '../application/ports/library';
import type { CoursePreview } from '../application/ports/route-import';
import type { RiderSettings } from '../domain/profile/rider-settings';
import { resolveIntervals } from '../domain/workout/custom-intervals';
import type { ReplayBlock } from '../domain/workout/replay-blocks';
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

function CustomCourse({ entries, library }: {
  entries: readonly RouteEntry[]; library: RouteLibrary;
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
      ? <CourseSectionPicker key={course.id} segments={loaded.preview.segments} />
      : <p role="alert">Could not open this course. Choose another course or reload.</p>}
  </>;
}

function SavedWorkout({ item, library, entries, settings }: {
  item: LibraryItem; library: RouteLibrary; entries: readonly RouteEntry[]; settings: RiderSettings | null | undefined;
}): ReactElement {
  const [workout, setWorkout] = useState<Awaited<ReturnType<RouteLibrary['workout']>>>();
  useEffect(() => {
    let active = true;
    void library.workout(item).then(result => { if (active) setWorkout(result); });
    return () => { active = false; };
  }, [item, library]);

  if (!workout) return <p role="status">Loading workout…</p>;
  if (!workout.ok) return <p role="alert">Could not open this workout. Reload to try again.</p>;
  if (workout.value.type === 'replay') {
    const { sourceId, blocks } = workout.value;
    const source = entries.find(entry => entry.id === sourceId);
    return <>
      <h3>Saved power replay</h3>
      <p>FIT source {source ? <a href={'#routes/' + encodeURIComponent(sourceId)}>{source.name}</a> : 'unavailable'}</p>
      <WorkoutTargets blocks={blocks} />
    </>;
  }
  const blocks = resolveIntervals(workout.value.intervals, settings?.profile.ftpW ?? null);
  return <>
    <h3>Prepare custom workout</h3>
    {settings === undefined ? <p role="status">Loading rider settings…</p> : <WorkoutTargets blocks={blocks} />}
    <CustomCourse entries={entries} library={library} />
  </>;
}

export function WorkoutsPage({ library, entries, settings, workoutId }: {
  library: RouteLibrary; entries: readonly RouteEntry[]; settings: RiderSettings | null | undefined; workoutId?: string;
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
      <SavedWorkout key={selected.id} item={selected} library={library} entries={entries} settings={settings} />
    </> : !listed ? <p role="status">Loading workouts…</p>
      : !listed.ok ? <p role="alert">Could not load saved workouts. Reload to try again.</p>
      : workoutId ? <p role="alert">This saved workout is unavailable.</p>
      : <p>{items.length ? 'Choose a saved workout.' : 'Saved custom workouts and power replays appear here.'}</p>}
    </section>
  </div></main>;
}
