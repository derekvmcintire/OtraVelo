import './route-browser.css';
import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import type { PairingSession } from '../application/devices/pairing-session';
import type { DashboardPlan, RideDashboards } from '../application/ride/ride-dashboards';
import type { RideHistory } from '../application/ride/ride-history';
import { createRouteSection } from '../domain/route/route';
import { DeviceControl } from './DevicesPage';
import { RideDashboard } from './RideDashboard';
import { RideHistoryPage, SavedRideSummary } from './RideHistoryPage';
import { FinishedRideSummary } from './RideSummary';
import type { RouteEntry, RouteLibrary } from '../application/library/route-library';
import type { CoursePreview } from '../application/ports/route-import';
import type { RiderSettings } from '../domain/profile/rider-settings';
import { FreeRidePreparation } from './FreeRidePreparation';
import { ReplayPreparation } from './ReplayPreparation';
import { workoutLink } from './workout-navigation';
import { WorkoutsPage } from './WorkoutsPage';
import { RouteTrace } from './RouteTrace';
import './route-library.css';
import './ride-chooser.css';

function routeLink(id: string, page = ''): string {
  return '#routes/' + encodeURIComponent(id) + (page ? '/' + page : '');
}

export function RouteLibraryPage({ library, devices, launchRide, history, offlineReady }: {
  offlineReady?: Promise<boolean>;
  library: RouteLibrary; history: RideHistory; devices: PairingSession; launchRide: (plan: DashboardPlan) => RideDashboards | null;
}): ReactElement {
  const [entries, setEntries] = useState<readonly RouteEntry[]>([library.builtin]);
  const [settings, setSettings] = useState<RiderSettings | null | undefined>(undefined);
  const [hash, setHash] = useState(location.hash);
  const [message, setMessage] = useState('');
  const [ride, setRide] = useState<{ plan: DashboardPlan; session: RideDashboards; ended: boolean } | null>(null);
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
    const onHash = () => setHash(location.hash);
    addEventListener('hashchange', onHash);
    let active = true;
    void library.settings().then(result => {
      if (active) setSettings(result.ok ? result.value?.settings ?? null : null);
    });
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

  function startRide(plan: DashboardPlan): void {
    const session = launchRide(plan);
    setNeedsPower(!session);
    if (session) setRide({ session, plan, ended: false });
  }

  const totalM = preview?.segments.reduce((sum, segment) => sum + segment.lengthM, 0) ?? 0;
  const picking = page === 'choose';
  const replaySelected = page === 'replay' && preview?.options.replay;
  const freeSelected = page === 'free' && preview?.options.freeRide;
  return <div className="route-library">
    <header>{ride ? <span className="brand">OtraVelo</span> : <a className="brand" href="#routes">OtraVelo</a>}{!ride && <nav aria-label="Library navigation">
      <a href="#routes" aria-current={workoutsOpen || historyOpen ? undefined : 'page'}>Routes</a>
      <a href="#workouts" aria-current={workoutsOpen ? 'page' : undefined}>Workouts</a>
      <a href="#history" aria-current={historyOpen ? 'page' : undefined}>History</a><a href="?view=devices">Bluetooth diagnostics</a>
    </nav>}
      <DeviceControl session={devices} open={devicesOpen} onOpenChange={open => {
        setDevicesOpen(open);
        if (!open && devices.snapshot().ready) setNeedsPower(false);
      }} />
      {!ride && offlineReady && <p className="offline-status" role="status">{offline === null
        ? 'Preparing offline access…' : offline ? 'Available offline' : 'Offline setup unavailable'}</p>}
    </header>
    {ride && (ride.ended ? <FinishedRideSummary ride={ride.session} name={ride.plan.name} history={history} onClose={() => setRide(null)} />
      : <RideDashboard ride={ride.session} plan={ride.plan} onEnd={() => {
        ride.session.end();
        setRide({ ...ride, ended: true });
      }} />)}
    <div hidden={ride !== null}>
    {needsPower && !historyOpen && <p className="ride-start-message" role="alert">
      Select a connected simulated power source in <button onClick={() => setDevicesOpen(true)}>Devices</button> to start.
    </p>}
    {workoutsOpen ? <WorkoutsPage library={library} entries={entries} settings={settings} workoutId={id} workoutPage={page} courseKey={courseKey} onRide={startRide} />
      : historyOpen ? (id ? <SavedRideSummary key={id} encodedId={id} history={history} /> : <RideHistoryPage history={history} />)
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
        {replaySelected && preview?.replaySource ? <>
        {settings === undefined ? <p>Loading preferences…</p> : <ReplayPreparation key={selected.id}
          segments={preview.segments} source={preview.replaySource} entry={selected} library={library} settings={settings}
          onRide={blocks => {
            const route = preview.segments[0];
            const section = route && createRouteSection(route, 0, route.lengthM);
            startRide({ name: selected.name, blocks, section: section?.ok ? section.value : null, profile: settings?.profile,
              mode: settings?.preferences.replay.mode, difficultyPct: settings?.preferences.free.difficultyPct });
          }} />}
        <a href={routeLink(selected.id, 'choose')}>Change ride type</a>
      </> : freeSelected && preview ? <>
          {settings === undefined ? <p>Loading preferences…</p> : <FreeRidePreparation key={selected.id}
            segments={preview.segments} difficultyPct={settings?.preferences.free.difficultyPct}
            onRide={plan => startRide({ ...plan, name: selected.name, blocks: null, profile: settings?.profile,
              mode: settings?.preferences.free.mode })} />}
          <a href={routeLink(selected.id, 'choose')}>Change ride type</a>
          {' · '}<a href={routeLink(selected.id)}>Back to route</a>
        </> : preview ? <><div className="course-trace"><RouteTrace segments={preview.segments} /></div>
          <div className="course-stats"><span>Course distance <strong>{totalM ? (totalM / 1000).toFixed(2) + ' km' : 'Unavailable'}</strong></span>
          <span>Recorded power replay <strong>{preview.options.replay ? 'Available' : 'Unavailable'}</strong></span></div>
          {picking ? <div className="ride-chooser"><h3>Choose a ride type</h3><div className="ride-options">
            <div><h4>Power replay</h4><p>{preview.options.replay ? 'Follow the recorded power targets.' : 'No usable power recording.'}</p>
              <button disabled={!preview.options.replay} onClick={() => { location.hash = routeLink(selected.id, 'replay'); }}>Power replay</button></div>
            <div><h4>Custom workout</h4><p>Choose a workout for this course.</p><a href={workoutLink('', false, encodeURIComponent(selected.id))}>Select workout</a></div>
            <div><h4>Free ride</h4><p>{preview.options.freeRide ? 'Ride this course at your pace.' : 'No usable course geometry.'}</p>
            <button disabled={!preview.options.freeRide} onClick={() => { location.hash = routeLink(selected.id, 'free'); }}>Free ride</button>
            </div></div>
            <a href={routeLink(selected.id)}>Back to route</a></div>
          : <a className="primary" href={routeLink(selected.id, 'choose')}>Choose ride type</a>}
        </> : <p role="status">{loaded.id === selected.id ? 'Could not preview this route.' : 'Loading route…'}</p>}
      </section>
    </div></main>}
    </div>
  </div>;
}
