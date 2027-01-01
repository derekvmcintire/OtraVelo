import { useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import type { LibraryRepository, SavedSettings } from '../application/ports/library';
import { maxDifficultyPct, defaultPreferences, validRiderSettings } from '../domain/profile/rider-settings';
import type { ControlMode } from '../domain/profile/rider-settings';
import { LibraryBackup } from './LibraryBackup';
import './rider-settings.css';

const bikeNames = { road: 'Road', tt: 'Time trial', mountain: 'Mountain', gravel: 'Gravel', track: 'Track', fat: 'Fat bike' };
const modeNames = { uncontrolled: 'Uncontrolled', erg: 'ERG', terrain: 'Terrain', manual: 'Manual' };

function modeField(name: string, label: string, initial: ControlMode, free = false): ReactElement {
  return <label>{label}<select name={name} defaultValue={initial}>
    {Object.entries(modeNames).filter(([key]) => !free || key !== 'erg').map(([key, title]) =>
      <option key={key} value={key}>{title}</option>)}
  </select></label>;
}

export function RiderSettingsPage({ library, initial, onBack, onSaved }: {
  library: LibraryRepository; initial: SavedSettings | null;
  onBack?: () => void; onSaved?: (saved: SavedSettings) => void;
}): ReactElement {
  const [revision, setRevision] = useState(initial?.revision ?? 0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const profile = initial?.settings.profile;
  const prefs = initial?.settings.preferences ?? defaultPreferences;

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const number = (key: string) => Number(fields.get(key));
    const settings = {
      profile: { ftpW: fields.get('ftp') === '' ? null : number('ftp'), riderMassKg: number('rider'),
        bikeMassKg: number('bike'), bikeType: fields.get('type'), units: fields.get('units') },
      preferences: {
        replay: { scalePct: number('replayScale'), averagingMs: number('averaging') * 1000, mode: fields.get('replayMode') },
        custom: { scalePct: number('customScale'), mode: fields.get('customMode') },
        free: { difficultyPct: number('difficulty'), mode: fields.get('freeMode') },
      },
    };
    if (!validRiderSettings(settings)) { setStatus('Check the weights and preparation values.'); return; }
    setBusy(true);
    const result = await library.saveSettings(settings, revision);
    setBusy(false);
    if (result.ok) { setRevision(result.value.revision); setStatus('Settings saved.'); onSaved?.(result.value); }
    else setStatus(result.error.code === 'version-conflict'
      ? 'Settings changed in another tab. Reload before saving.' : 'Could not save settings. Try again.');
  }

  return <main className="rider-settings">
    {onBack ? <button disabled={busy} onClick={onBack}>← Interval builder</button> : <a href="./">← OtraVelo</a>}<h1>Rider settings</h1>
    <form onSubmit={save}>
      <div><fieldset><legend>Rider profile</legend>
        <label>FTP (W, optional)<input name="ftp" type="number" step="any" defaultValue={profile?.ftpW ?? ''} /></label>
        <label>Rider weight (kg)<input required name="rider" type="number" step="any" defaultValue={profile?.riderMassKg} /></label>
        <label>Ride display units<select name="units" defaultValue={profile?.units ?? 'metric'}>
          <option value="metric">Metric</option><option value="imperial">Imperial</option>
        </select></label>
      </fieldset>
      <fieldset><legend>Bike profile</legend>
        <label>Bike weight (kg)<input required name="bike" type="number" step="any" defaultValue={profile?.bikeMassKg} /></label>
        <label>Bike type<select name="type" defaultValue={profile?.bikeType ?? 'road'}>
          {Object.entries(bikeNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select></label>
      </fieldset></div>
      <div><fieldset><legend>Power replay</legend>
        <label>Scale (%)<input name="replayScale" required type="number" min="0" step="any" defaultValue={prefs.replay.scalePct} /></label>
        <label>Averaging (s)<input name="averaging" required type="number" min=".001" step=".001" defaultValue={prefs.replay.averagingMs / 1000} /></label>
        {modeField('replayMode', 'Replay control', prefs.replay.mode)}
      </fieldset>
      <fieldset><legend>Custom workout</legend>
        <label>Scale (%)<input name="customScale" required type="number" min="0" step="any" defaultValue={prefs.custom.scalePct} /></label>
        {modeField('customMode', 'Workout control', prefs.custom.mode)}
      </fieldset>
      <fieldset><legend>Free ride</legend>
        <label>Gradient difficulty (%)<input required name="difficulty" type="number" min="0" max={maxDifficultyPct} step="any" defaultValue={prefs.free.difficultyPct} /></label>
        {modeField('freeMode', 'Free ride control', prefs.free.mode, true)}
      </fieldset>
      </div>
      <div><button disabled={busy}>{onSaved ? 'Save and return to workout' : 'Save settings'}</button><output aria-live="polite">{status}</output></div>
    </form>
    <LibraryBackup backup={library.backup} />
  </main>;
}
