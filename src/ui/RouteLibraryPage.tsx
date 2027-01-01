import { RideSetupSession } from './RideSetup';
import type { MetricPreferences } from '../application/ports/metric-preferences';
import './route-browser.css';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import type { PairingSession } from '../application/devices/pairing-session';
import type { DashboardPlan, RideDashboards } from '../application/ride/ride-dashboards';
import type { RideHistory } from '../application/ride/ride-history';
import { DeviceControl } from './DevicesPage';
import { LibraryHeader } from './LibraryHeader';
import { RideDashboard } from './RideDashboard';
import { RideHistoryPage } from './RideHistoryPage';
import { FinishedRideSummary } from './RideSummary';
import type { RouteEntry, RouteLibrary } from '../application/library/route-library';
import type { CoursePreview } from '../application/ports/route-import';
import type { SavedSettings } from '../application/ports/library';
import { createSettingsReader } from './settings-reader';
import { FreeRidePreparation } from './FreeRidePreparation';
import { ReplayPreparation } from './ReplayPreparation';
import { RouteWorkoutPreparation } from './RouteWorkoutPreparation';
import { WorkoutsPage } from './WorkoutsPage';
import { RouteTrace } from './RouteTrace';
import { CourseElevationProfile, elevationText } from './RouteCrop';
import { courseElevationGain } from '../domain/route/route';
import './route-library.css';
import './ride-chooser.css';

function routeLink(id: string, page = ''): string {
  return '#routes/' + encodeURIComponent(id) + (page ? '/' + page : '');
}

export function RouteLibraryPage({ metrics, library, devices, launchRide, history, offlineReady }: {
  offlineReady?: Promise<boolean>;
  metrics?: MetricPreferences;
  library: RouteLibrary; history: RideHistory; devices: PairingSession; launchRide: (plan: DashboardPlan) => RideDashboards | null;
}): ReactElement {
  const [entries, setEntries] = useState<readonly RouteEntry[]>([library.builtin]);
  const [saved, setSaved] = useState<SavedSettings | null>();
  const settings = saved === undefined ? undefined : saved?.settings ?? null;
  const [settingsError, setSettingsError] = useState(false);
  const [reviewChanges, setReviewChanges] = useState(false);
  const reader = useMemo(() => createSettingsReader(library.settings), [library]);
  const [hash, setHash] = useState(location.hash);
  const [message, setMessage] = useState('');
  const [ride, setRide] = useState<{ plan: DashboardPlan; session: RideDashboards; ended: boolean } | null>(null);
  const [recordingSaved, setRecordingSaved] = useState(false);
  const [offline, setOffline] = useState<boolean | null>(null);
  const [needsPower, setNeedsPower] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState<{ id: string; preview: CoursePreview | null }>({
    id: library.builtin.id, preview: library.defaultPreview,
  });
  const [tab, id, page, courseKey] = hash.split('/');
  const [devicesOpen, setDevicesOpen] = useState(tab === '#devices');
  const workoutsOpen = tab === '#workouts';
  const historyOpen = tab === '#history';
  const selected = entries.find(row => encodeURIComponent(row.id) === id) ?? library.builtin;
  const preview = loaded.id === selected.id ? loaded.preview : null;

  useEffect(() => {
    const onHash = () => { setHash(location.hash); setReviewChanges(false); setNeedsPower(false); };
    addEventListener('hashchange', onHash);
    let active = true;
    void library.list().then(result => {
      if (!active) return;
      if (result.ok) setEntries(result.value);
      else setMessage('Could not load saved routes. Reload to try again.');
    });
    return () => { active = false; removeEventListener('hashchange', onHash); };
  }, [library]);
  useEffect(() => {
    let active = true;
    void library.preview(selected).then(result => {
      if (active) setLoaded({ id: selected.id, preview: result.ok ? result.value : null });
    });
    return () => { active = false; };
  }, [library, selected]);

  useEffect(() => {
    let active = true;
    void offlineReady?.then(ready => { if (active) setOffline(ready); });
    return () => { active = false; };
  }, [offlineReady]);

  async function importFile(file: File): Promise<void> {
    setBusy(true); setMessage('');
    const result = await library.importFile(file);
    setBusy(false);
    if (result.ok) {
      setEntries(previous => [...previous, result.value]);
      location.hash = routeLink(result.value.id);
    } else setMessage(result.error.code === 'unsupported-format' ? 'Select a FIT or GPX file.'
      : result.error.code === 'unusable-course' ? 'This file has no usable route or timed power to replay.'
      : 'The import could not be saved. Try again.');
  }

  const refresh = useCallback(async (purpose: 'preview' | 'launch' = 'preview') => {
    const result = await reader.refresh(purpose);
    if (!result) return undefined;
    setSettingsError(!result.ok);
    if (!result.ok) return undefined;
    setSaved(result.value);
    return result.value;
  }, [reader]);

  useEffect(() => {
    if (ride) return;
    const reload = () => { void refresh(); };
    reload();
    window.addEventListener('focus', reload);
    window.addEventListener('pageshow', reload);
    return () => {
      reader.cancel();
      window.removeEventListener('focus', reload);
      window.removeEventListener('pageshow', reload);
    };
  }, [reader, refresh, ride, hash]);

  async function startRide(plan: DashboardPlan): Promise<void> {
    const latest = await refresh('launch');
    if (latest === undefined || location.hash !== hash) return;
    // A backup restore can also replace settings with the same revision.
    if (latest?.revision !== saved?.revision || JSON.stringify(latest) !== JSON.stringify(saved)) {
      setReviewChanges(true);
      setNeedsPower(false);
      return;
    }
    setReviewChanges(false);
    const session = launchRide(plan);
    setNeedsPower(!session);
    if (session) { setRecordingSaved(false); setRide({ session, plan, ended: false }); }
  }

  const totalM = preview?.segments.reduce((sum, segment) => sum + segment.lengthM, 0) ?? 0;
  const configuring = ['choose', 'free', 'custom', 'replay'].includes(page);
  const rideType = page === 'custom' && preview?.options.freeRide ? 'custom'
    : preview?.options.replay && (page === 'replay' || !preview.options.freeRide) ? 'replay' : 'free';
  return <RideSetupSession><div className="route-library">
    <LibraryHeader current={ride ? undefined : workoutsOpen ? 'workouts' : historyOpen ? 'history' : 'routes'}
      riding={!!ride && !ride.ended} saving={ride?.ended && !recordingSaved}
      onNavigate={() => { if (ride?.ended && recordingSaved) setRide(null); }}>
      <DeviceControl session={devices} open={devicesOpen} onOpenChange={open => {
        setDevicesOpen(open);
        if (!open && devices.snapshot().ready) setNeedsPower(false);
      }} />
      {!ride && offlineReady && <p className="offline-status" role="status">{offline === null
        ? 'Preparing offline access…' : offline ? 'Available offline' : 'Offline setup unavailable'}</p>}
    </LibraryHeader>
    {ride && (ride.ended ? <FinishedRideSummary ride={ride.session} name={ride.plan.name} history={history} onSaved={setRecordingSaved} onClose={() => setRide(null)} />
      : <RideDashboard metrics={metrics} ride={ride.session} plan={ride.plan} onEnd={() => {
        ride.session.end();
        setRide({ ...ride, ended: true });
      }} />)}
    <div hidden={ride !== null} onChangeCapture={reader.cancelLaunch}>
    {settingsError && <p role="alert" className="ride-start-message">Could not refresh rider settings. Check them before starting.
      {' '}<button onClick={() => void refresh()}>Retry</button></p>}
    {!historyOpen && !settingsError && (page === 'prepare' || configuring) && settings !== undefined &&
      <p className="ride-start-message" role="status">
        {reviewChanges && 'Settings changed. Review the updated plan and start again. '}
        {settings ? <>FTP {settings.profile.ftpW === null ? 'unset' : settings.profile.ftpW + ' W'} · {settings.profile.bikeType} ·
          Rider {settings.profile.riderMassKg} kg · Bike {settings.profile.bikeMassKg} kg</> : 'Using the default rider profile.'}
      </p>}
    {needsPower && !historyOpen && <p className="ride-start-message" role="alert">
      Select a connected simulated power source in <button onClick={() => setDevicesOpen(true)}>Devices</button> to start.
    </p>}
    {workoutsOpen ? <WorkoutsPage library={library} entries={entries} settings={settings} workoutId={id} workoutPage={page} courseKey={courseKey} onRide={startRide} />
      : historyOpen ? <RideHistoryPage history={history} encodedId={id} />
      : <main className={page ? undefined : 'route-browser'}><h1>Route library</h1><div className="library-layout">
      <aside><h2>Routes</h2><ul>{entries.map(entry => <li key={entry.id}>
        <a href={routeLink(entry.id)} aria-current={selected.id === entry.id ? 'true' : undefined}>{entry.name}
          <small>{entry.kind === 'builtin' ? 'Built-in course' : entry.kind === 'source' ? 'Imported file' : 'Saved route'}</small>
        </a></li>)}</ul>
        <a className="build-link" href="?view=builder">Build workout</a>
        <label className="import-file">{busy ? 'Importing…' : 'Import FIT or GPX'}
          <input type="file" accept=".fit,.gpx" disabled={busy} onChange={event => {
            const file = event.target.files?.[0]; event.target.value = ''; if (file) void importFile(file);
          }} /></label>
        {message && <p role="alert">{message}</p>}
      </aside>
      <section aria-label="Route preview">{!page && <small>Selected route</small>}<h2>{selected.name}</h2>
        {configuring && preview ? <div className="route-configuration">
          <fieldset className="ride-types">
            <legend>Ride setup</legend>
            {Object.entries({ free: 'Free ride', replay: 'Power replay', custom: 'Custom workout' }).map(([type, label]) =>
              <label key={type}><input type="radio" name="rideType" value={type} checked={rideType === type}
                disabled={type === 'replay' ? !preview.options.replay : !preview.options.freeRide}
                onChange={() => { location.hash = routeLink(selected.id, type); }} />{label}</label>)}
          </fieldset>
          {!preview.options.replay && <p>Power replay requires recorded power.</p>}
          {!preview.options.freeRide && <p>Free rides and custom workouts require course geometry.</p>}
          {settings === undefined ? (settingsError ? null : <p>Loading preferences…</p>) : rideType === 'replay' && preview.replaySource ?
            <ReplayPreparation key={selected.id}
          segments={preview.segments} source={preview.replaySource} entry={selected} library={library} settings={settings}
          onRide={(blocks, section, difficultyPct, mode, terrainPct) => {
            startRide({ name: selected.name, blocks, section, profile: settings?.profile,
              mode, difficultyPct, terrainPct });
          }} /> : rideType === 'custom' ? <RouteWorkoutPreparation key={selected.id}
            segments={preview.segments} settings={settings} library={library} onRide={startRide} />
          : <FreeRidePreparation imperial={settings?.profile.units === 'imperial'} key={selected.id}
            segments={preview.segments} difficultyPct={settings?.preferences.free.difficultyPct}
            onRide={plan => startRide({ ...plan, name: selected.name, blocks: null, profile: settings?.profile,
              mode: 'terrain' })} />}
          <a href={routeLink(selected.id)}>Back to route</a>
        </div> : preview ? <><div className="course-trace"><RouteTrace segments={preview.segments} /></div>
          <div className="course-stats"><span>Course distance <strong>{totalM ? (totalM / 1000).toFixed(2) + ' km' : 'Unavailable'}</strong></span>
          <span>Elevation gain <strong>{elevationText(courseElevationGain(preview.segments), settings?.profile.units === 'imperial')}</strong></span>
          <span>Recorded power replay <strong>{preview.options.replay ? 'Available' : 'Unavailable'}</strong></span></div>
          <CourseElevationProfile course={preview.segments} imperial={settings?.profile.units === 'imperial'} />
          <a className="primary" href={routeLink(selected.id, 'choose')}>Ride This Route</a>
        </> : <p role="status">{loaded.id === selected.id ? 'Could not preview this route.' : 'Loading route…'}</p>}
      </section>
    </div></main>}
    </div>
  </div></RideSetupSession>;
}
