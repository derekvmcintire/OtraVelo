import { createContext, useContext, useState, type ReactElement, type ReactNode } from 'react';
import { defaultPreferences, maxDifficultyPct, type RiderSettings } from '../domain/profile/rider-settings';

type Choice = 'custom' | 'replay' | 'difficulty' | 'terrain';
type Choices = Partial<Record<Choice, number>>;
const Setup = createContext<{ values: Choices; change: (key: Choice, value: number) => void }>({ values: {}, change() {} });

export function RideSetupSession({ children }: { children: ReactNode }): ReactElement {
  const [values, setValues] = useState<Choices>({});
  function change(key: Choice, value: number): void {
    setValues(previous => ({ ...previous, [key]: value }));
  }
  return <Setup.Provider value={{ values, change }}>{children}</Setup.Provider>;
}

export function useGradeSetup(initial = defaultPreferences.free.difficultyPct, erg = false): {
  difficultyPct: number; terrainPct: number; gradeControls: ReactElement;
} {
  const { values, change } = useContext(Setup);
  const difficultyPct = values.difficulty ?? initial;
  const terrainPct = values.terrain ?? 100;
  const gradeControls = <>
    <label>Terrain ({terrainPct}%)<input type="range" min="0" max={maxDifficultyPct} step="1"
      value={terrainPct} onChange={event => change('terrain', event.target.valueAsNumber)} />
      <small>Scales the virtual course grade.</small></label>
    {!erg && <label>Trainer ({difficultyPct}%)<input type="range" min="0" max={maxDifficultyPct} step="1"
      value={difficultyPct} onChange={event => change('difficulty', event.target.valueAsNumber)} />
      <small>Scales trainer resistance in Terrain mode.</small></label>}
  </>;
  return { difficultyPct, terrainPct, gradeControls };
}

export function useWorkoutSetup(mode: 'custom' | 'replay', settings: RiderSettings | null | undefined,
  savedScalePct?: number): { controlMode: 'erg' | 'terrain'; valid: boolean; remember: () => void; scalePct: number; difficultyPct: number; terrainPct: number; controls: ReactElement } {
  const { values, change } = useContext(Setup);
  const [erg, setErg] = useState<boolean>();
  const enabled = erg ?? settings?.preferences[mode].mode === 'erg';
  const { difficultyPct, terrainPct, gradeControls } = useGradeSetup(settings?.preferences.free.difficultyPct, enabled);
  const [draft, setDraft] = useState<string>();
  const scalePct = values[mode] ?? savedScalePct ?? (settings?.preferences ?? defaultPreferences)[mode].scalePct;
  const valid = draft === undefined;
  const controls = <div className="course-fields">
    <label>Power scale (%)<input type="number" min="0" step="any" required value={draft ?? scalePct} aria-invalid={!valid}
      onChange={e => {
        const value = e.target.valueAsNumber;
        if (Number.isFinite(value) && value >= 0) {
          setDraft(undefined);
          change(mode, value);
        } else setDraft(e.target.value);
      }} /></label>
    {!valid && <span role="alert">Enter a nonnegative power scale.</span>}
    <label className="erg-toggle"><input type="checkbox" checked={enabled}
      onChange={event => setErg(event.target.checked)} />ERG · Follow power targets</label>
    {gradeControls}
    <small>{enabled ? 'ERG needs a compatible trainer.' : 'Terrain needs a compatible trainer and course grade.'}
      {' '}Otherwise you can ride uncontrolled.</small>
  </div>;
  return { controlMode: enabled ? 'erg' : 'terrain', valid, remember: () => change(mode, scalePct), scalePct, difficultyPct, terrainPct, controls };
}
