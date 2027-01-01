import { createSettingsReader } from '../../src/ui/settings-reader';
import { resolveIntervals } from '../../src/domain/workout/custom-intervals';
import { createRideDashboards } from '../../src/application/ride/ride-dashboards';
import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { createManualClock } from '../../src/adapters/manual-clock';
import { openIndexedLibrary } from '../../src/adapters/persistence/indexed-library';
import { createReplayRideSessionController, summarizeRecordedPower } from '../../src/application/ride/ride-session';
import { bikePhysicsPresets } from '../../src/domain/physics/virtual-speed';
import { defaultProfile, defaultPreferences } from '../../src/domain/profile/rider-settings';
import type { RiderSettings } from '../../src/domain/profile/rider-settings';
import type { LibraryResult } from '../../src/application/ports/library';

function value<T>(row: LibraryResult<T>): T {
  if (!row.ok) throw new Error(row.error.code);
  return row.value;
}

const settings: RiderSettings = {
  profile: { ftpW: 250, bikeType: 'tt', riderMassKg: 70, bikeMassKg: 8, units: 'imperial' },
  preferences: { ...defaultPreferences, replay: { scalePct: 91, averagingMs: 15_000, mode: 'erg' },
    custom: { scalePct: 110, mode: 'manual' }, free: { difficultyPct: 45, mode: 'terrain' } },
};

it('reopens the single settings row, rejects invalid and stale saves and supports all six bike presets', async () => {
  const name = crypto.randomUUID();
  const db = value(await openIndexedLibrary(name));
  expect(value(await db.loadSettings())).toBeNull();
  let revision = 0;
  for (const bikeType of ['road', 'mountain', 'gravel', 'track', 'fat', 'tt'] as const) {
    revision = value(await db.saveSettings({ ...settings, profile: { ...settings.profile, bikeType } }, revision)).revision;
  }
  db.close();
  const reopened = value(await openIndexedLibrary(name));
  expect(await reopened.saveSettings(settings, 0)).toMatchObject({ error: { code: 'version-conflict' } });
  expect(await reopened.saveSettings({ ...settings, profile: { ...settings.profile, riderMassKg: 0 } }, revision))
    .toMatchObject({ error: { code: 'invalid-entry' } });
  expect(value(await reopened.loadSettings())).toEqual({ settings, revision });
  reopened.close();
});

it('summarizes a completed replay with its original FTP after the saved profile changes', async () => {
  const db = value(await openIndexedLibrary(crypto.randomUUID()));
  const { settings: { profile } } = value(await db.saveSettings(settings, 0));
  const clock = createManualClock();
  const ride = createReplayRideSessionController(clock, [{ durationMs: 30_000, targetW: 200 }], 100, undefined, profile);
  ride.dispatch({ type: 'start' });
  for (let second = 0; second < 30; second++) {
    ride.recordSample({ observedAtMs: clock.nowMs(), selectedPowerW: 200, cadenceRpm: null, heartRateBpm: null });
    clock.advanceBy(1000);
  }
  ride.dispatch({ type: 'end' });
  const activity = ride.getRecordedActivity();
  if (!activity) throw new Error('Missing activity');
  value(await db.saveSettings({ ...settings, profile: { ...profile, ftpW: 400 } }, 1));
  expect(activity.profileSnapshot).toMatchObject({ ftpW: 250, ...bikePhysicsPresets.tt, presetVersion: 1 });
  expect(summarizeRecordedPower(activity, 400).intensityFactor).toBe(.8);
  db.close();
});

it('refreshes targets across two connections and freezes the launched bike and power profile', async () => {
  const name = crypto.randomUUID();
  const first = value(await openIndexedLibrary(name));
  const other = value(await openIndexedLibrary(name));
  const reader = createSettingsReader(first.loadSettings);
  const intervals = [{ unit: 'percent-ftp', target: 88, durationMs: 30000 },
    { unit: 'watts', target: 177, durationMs: 30000 }] as const;
  value(await first.saveSettings(settings, 0));
  const preview = value((await reader.refresh())!)!;
  expect(resolveIntervals(intervals, preview.settings.profile.ftpW).map(b => b.targetW)).toEqual([220, 177]);
  const profile = { ...settings.profile, ftpW: 300, dragAreaM2: 0.27, bikeType: 'gravel' as const, riderMassKg: 80 };
  value(await other.saveSettings({ ...settings, profile }, 1));
  const latest = value((await reader.refresh())!)!;
  expect(latest.revision).not.toBe(preview.revision);
  const blocks = resolveIntervals(intervals, latest.settings.profile.ftpW);
  expect(blocks.map(b => b.targetW)).toEqual([264, 177]);
  const ride = createRideDashboards({ name: 'Custom', blocks, section: null, profile: latest.settings.profile },
    createManualClock(), () => ({ selectedPowerW: 185, cadenceRpm: null, heartRateBpm: null }));
  value(await other.saveSettings({ ...settings, profile: { ...settings.profile, ftpW: null } }, 2));
  const cleared = value((await reader.refresh())!)!;
  expect(resolveIntervals(intervals, cleared.settings.profile.ftpW).map(b => b.targetW)).toEqual([null, 177]);
  expect(ride.tick().targetW).toBe(264);
  ride.end();
  expect(ride.getRecordedActivity()?.profileSnapshot).toMatchObject({ ...profile, rollingResistanceRatio: bikePhysicsPresets.gravel.rollingResistanceRatio });
  first.close(); other.close();
});

it('ignores superseded reads, preserves failure and cancels pending refreshes', async () => {
  const db = value(await openIndexedLibrary(crypto.randomUUID()));
  const load = vi.fn(db.loadSettings);
  const reader = createSettingsReader(load);
  let finish!: () => void;
  load.mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve({ ok: true, value: null });
  }));
  const stale = reader.refresh();
  load.mockResolvedValueOnce({ ok: false, error: { code: 'storage-failed' } });
  expect(await reader.refresh()).toMatchObject({ error: { code: 'storage-failed' } });
  finish();
  expect(await stale).toBeUndefined();
  const pending = reader.refresh();
  reader.cancel();
  expect(await pending).toBeUndefined();
  db.close();
});

it('cancels a delayed launch when replay scale changes without cancelling a preview refresh', async () => {
  const db = value(await openIndexedLibrary(crypto.randomUUID()));
  value(await db.saveSettings(settings, 0));
  const reader = createSettingsReader(db.loadSettings);
  const launch = vi.fn();
  async function start(scalePct: number) {
    const result = await reader.refresh('launch');
    if (result?.ok) launch(scalePct);
  }
  const pending = start(100);
  reader.cancelLaunch();
  await pending;
  expect(launch).not.toHaveBeenCalled();
  const preview = reader.refresh();
  reader.cancelLaunch();
  expect(await preview).toMatchObject({ ok: true });
  await start(80);
  expect(launch).toHaveBeenCalledExactlyOnceWith(80);
  db.close();
});

it('stores terrain difficulty through 200% and rejects invalid replacements', async () => {
  const db = value(await openIndexedLibrary(crypto.randomUUID()));
  const preferences = (difficultyPct: number) => ({ ...settings.preferences, free: { ...settings.preferences.free, difficultyPct } });
  expect(defaultPreferences.free.difficultyPct).toBe(100);
  const saved = value(await db.saveSettings({ ...settings, preferences: preferences(200) }, 0));
  for (const invalid of [-1, 200.01, NaN, Infinity]) {
    expect(await db.saveSettings({ ...settings, preferences: preferences(invalid) }, saved.revision))
      .toMatchObject({ error: { code: 'invalid-entry' } });
  }
  expect(value(await db.loadSettings())?.settings.preferences.free.difficultyPct).toBe(200);
  db.close();
});

it('saves one change without FTP and rejects invalid drag areas', async () => {
  const db = value(await openIndexedLibrary(crypto.randomUUID()));
  const profile = { ...defaultProfile, riderMassKg: 73 };
  value(await db.saveSettings({ profile, preferences: defaultPreferences }, 0));
  for (const dragAreaM2 of [0, -1, NaN, Infinity]) {
    expect(await db.saveSettings({ ...settings, profile: { ...profile, dragAreaM2 } }, 1))
      .toMatchObject({ error: { code: 'invalid-entry' } });
  }
  expect(value(await db.loadSettings())?.settings.profile).toEqual({
    riderMassKg: 73, bikeMassKg: 9, units: 'metric', bikeType: 'road', ftpW: null,
  });
  db.close();
});
