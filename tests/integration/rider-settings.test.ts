import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { createManualClock } from '../../src/adapters/manual-clock';
import { openIndexedLibrary } from '../../src/adapters/persistence/indexed-library';
import { createReplayRideSessionController, summarizeRecordedPower } from '../../src/application/ride/ride-session';
import { bikePhysicsPresets } from '../../src/domain/physics/virtual-speed';
import { defaultPreferences } from '../../src/domain/profile/rider-settings';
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
