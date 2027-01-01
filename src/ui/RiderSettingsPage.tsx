import { useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import type { LibraryRepository, SavedSettings } from '../application/ports/library';
import { bikePhysicsPresets } from '../domain/physics/virtual-speed';
import { defaultProfile, defaultPreferences, validRiderSettings } from '../domain/profile/rider-settings';
import type { ControlMode } from '../domain/profile/rider-settings';
import { LibraryBackup } from './LibraryBackup';
import { displayWeight, kilograms } from './rider-weight';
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
  const profile = initial?.settings.profile ?? defaultProfile;
  const [bikeType, setBikeType] = useState(profile.bikeType);
  const [imperial, setImperial] = useState(profile.units === 'imperial');
  const [massKg, setMassKg] = useState(profile.riderMassKg);
  const [weight, setWeight] = useState(() => displayWeight(massKg, imperial));
  const prefs = initial?.settings.preferences ?? defaultPreferences;

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const number = (key: string) => Number(fields.get(key));
    const settings = {
      profile: { ftpW: fields.get('ftp') === '' ? null : number('ftp'), riderMassKg: massKg,
        bikeMassKg: number('bike'), bikeType,
        ...(fields.get('drag') === '' ? {} : { dragAreaM2: number('drag') }), units: fields.get('units') },
      preferences: {
        replay: { scalePct: prefs.replay.scalePct, averagingMs: number('averaging') * 1000, mode: fields.get('replayMode') },
        custom: { scalePct: prefs.custom.scalePct, mode: fields.get('customMode') },
        free: { difficultyPct: prefs.free.difficultyPct, mode: fields.get('freeMode') },
      },
    };
    if (!validRiderSettings(settings)) { setStatus('Enter positive weights and CdA, or leave CdA blank. Check FTP and averaging.'); return; }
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
        <label>FTP (W, optional)<input name="ftp" type="number" step="any" defaultValue={profile.ftpW ?? ''} /></label>
        <label>Rider weight ({imperial ? 'lb' : 'kg'})<input required name="rider" type="number" step="any"
          value={weight} onChange={event => {
            setWeight(event.target.value);
            setMassKg(kilograms(event.target.valueAsNumber, imperial));
          }} /></label>
        <label>Ride display units<select name="units" value={imperial ? 'imperial' : 'metric'}
          onChange={event => {
            const pounds = event.target.value === 'imperial';
            setImperial(pounds);
            setWeight(displayWeight(massKg, pounds));
          }}>
          <option value="metric">Metric</option><option value="imperial">Imperial</option>
        </select></label>
      </fieldset>
      <fieldset><legend>Bike profile</legend>
        <label>Bike weight (kg)<input required name="bike" type="number" step="any" defaultValue={profile.bikeMassKg} /></label>
        <label>Bike type<select name="type" value={bikeType}
          onChange={event => setBikeType(event.target.value as typeof bikeType)}>
          {Object.entries(bikeNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select></label>
        <label>CdA (m², optional)<input name="drag" type="number" step="any" min="0"
          placeholder={String(bikePhysicsPresets[bikeType].dragAreaM2)} defaultValue={profile.dragAreaM2} /></label>
        <small>Preset CdA is {bikePhysicsPresets[bikeType].dragAreaM2} m². Your override applies across bike types.
          Clear it to use the selected preset.</small>
      </fieldset></div>
      <div><fieldset><legend>Power replay</legend>
        <label>Averaging (s)<input name="averaging" required type="number" min=".001" step=".001" defaultValue={prefs.replay.averagingMs / 1000} /></label>
        {modeField('replayMode', 'Replay control', prefs.replay.mode)}
      </fieldset>
      <fieldset><legend>Custom workout</legend>
        {modeField('customMode', 'Workout control', prefs.custom.mode)}
      </fieldset>
      <fieldset><legend>Free ride</legend>
        {modeField('freeMode', 'Free ride control', prefs.free.mode, true)}
      </fieldset>
      </div>
      <div><button disabled={busy}>{onSaved ? 'Save and return to workout' : 'Save settings'}</button><output aria-live="polite">{status}</output></div>
    </form>
    <LibraryBackup backup={library.backup} />
  </main>;
}
