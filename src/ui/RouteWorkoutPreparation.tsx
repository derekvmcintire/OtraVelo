import { useWorkoutSetup } from './RideSetup';
import { WorkoutStart } from './WorkoutStart';
import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import type { RouteLibrary } from '../application/library/route-library';
import type { DashboardPlan } from '../application/ride/ride-dashboards';
import type { RiderSettings } from '../domain/profile/rider-settings';
import type { Route } from '../domain/route/route';
import { resolveIntervals } from '../domain/workout/custom-intervals';
import type { WorkoutInterval } from '../domain/workout/custom-intervals';
import { scaleReplayBlocks } from '../domain/workout/replay-blocks';
import { CourseSectionPicker } from './CourseSectionPicker';
import { WorkoutPowerProfile } from './WorkoutPowerProfile';

interface Choice { id: string; name: string; intervals: readonly WorkoutInterval[] }

export function RouteWorkoutPreparation({ library, segments, settings, onRide }: {
  library: RouteLibrary; segments: readonly Route[]; settings: RiderSettings | null; onRide: (plan: DashboardPlan) => void;
}): ReactElement {
  const [choices, setChoices] = useState<Choice[]>();
  const [failed, setFailed] = useState(false);
  const [id, setId] = useState('');
  useEffect(() => {
    let mounted = true;
    async function load(): Promise<void> {
      const list = await library.listWorkouts();
      if (!list.ok) { if (mounted) setFailed(true); return; }
      const rows = await Promise.all(list.value.map(async item => {
        const row = await library.workout(item);
        if (!row.ok) return null;
        return row.value.type === 'custom' ? [{ id: item.id, name: item.name, intervals: row.value.intervals }] : [];
      }));
      if (mounted) {
        setChoices(rows.flatMap(row => row ?? []));
        setFailed(rows.includes(null));
      }
    }
    void load();
    return () => { mounted = false; };
  }, [library]);
  const { terrainPct, controlMode, valid, controls, scalePct, difficultyPct } = useWorkoutSetup('custom', settings);
  const selected = choices?.find(row => row.id === id) ?? choices?.[0];
  const blocks = selected && scaleReplayBlocks(resolveIntervals(selected.intervals, settings?.profile.ftpW ?? null),
    scalePct);
  return <>
    {failed && <p role="alert">Could not load all saved workouts. Reload to try again.</p>}
    {selected && blocks ? <>
      <label>Custom workout <select value={selected.id} onChange={e => setId(e.target.value)}>
        {choices?.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></label>
      {controls}
      {valid && <>
      <WorkoutPowerProfile blocks={blocks} />
      <WorkoutStart blocks={blocks}><CourseSectionPicker imperial={settings?.profile.units === 'imperial'} segments={segments} startLabel="Start Ride" onRide={section => onRide({
        name: selected.name, section, blocks, profile: settings?.profile, mode: controlMode,
        difficultyPct, terrainPct,
      })} /></WorkoutStart></>}
    </> : choices ? <p>No saved custom workouts. <a href="?view=builder">Open interval builder</a></p>
      : !failed && <p role="status">Loading workouts…</p>}
  </>;
}
