import { createContext, useContext, useState, type ReactElement, type ReactNode } from 'react';
import { defaultPreferences, maxDifficultyPct, type RiderSettings } from '../domain/profile/rider-settings';

type Choice = 'custom' | 'replay' | 'difficulty';
type Choices = Partial<Record<Choice, number>>;
const Setup = createContext<{ values: Choices; change: (key: Choice, value: number) => void }>({ values: {}, change() {} });

export function RideSetupSession({ children }: { children: ReactNode }): ReactElement {
  const [values, setValues] = useState<Choices>({});
  function change(key: Choice, value: number): void {
    setValues(previous => ({ ...previous, [key]: value }));
  }
  return <Setup.Provider value={{ values, change }}>{children}</Setup.Provider>;
}

export function useDifficulty(initial = defaultPreferences.free.difficultyPct): [number, (value: number) => void] {
  const { values, change } = useContext(Setup);
  return [values.difficulty ?? initial, value => change('difficulty', value)];
}

export function useWorkoutSetup(mode: 'custom' | 'replay', settings: RiderSettings | null | undefined,
  savedScalePct?: number): { controlMode: 'erg' | 'terrain'; valid: boolean; remember: () => void; scalePct: number; difficultyPct: number; controls: ReactElement } {
  const { values, change } = useContext(Setup);
  const [difficultyPct, setDifficulty] = useDifficulty(settings?.preferences.free.difficultyPct);
  const [erg, setErg] = useState<boolean>();
  const enabled = erg ?? settings?.preferences[mode].mode === 'erg';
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
    {!enabled && <label>Terrain difficulty ({difficultyPct}%)<input type="range" min="0" max={maxDifficultyPct} step="any"
      value={difficultyPct} onChange={e => setDifficulty(e.target.valueAsNumber)} /></label>}
    <small>{enabled ? 'ERG needs a compatible trainer.' : 'Terrain needs a compatible trainer and course grade.'}
      {' '}Otherwise you can ride uncontrolled.</small>
  </div>;
  return { controlMode: enabled ? 'erg' : 'terrain', valid, remember: () => change(mode, scalePct), scalePct, difficultyPct, controls };
}
