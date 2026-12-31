import 'fake-indexeddb/auto';
import FitParser from 'fit-file-parser';
import { expect, it, vi } from 'vitest';
import { decodeFitActivity } from '../../src/adapters/fit/decode-fit-activity';
import { encodeFitActivity } from '../../src/adapters/fit/encode-fit-activity';
import { createManualClock } from '../../src/adapters/manual-clock';
import { openIndexedLibrary } from '../../src/adapters/persistence/indexed-library';
import type { LibraryResult } from '../../src/application/ports/library';
import { historyTotals } from '../../src/application/ride/history-period';
import { createRideDashboards } from '../../src/application/ride/ride-dashboards';
import { summarizeRide } from '../../src/application/ride/ride-history';

function value<T>(result: LibraryResult<T>): T {
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

it.each([false, true])('preserves GPS-free replay distance through restore, interrupted = %s', async interrupted => {
  const name = crypto.randomUUID();
  const db = value(await openIndexedLibrary(name));
  const clock = createManualClock();
  const ride = createRideDashboards({ name: 'Indoor', section: null, blocks: [{ durationMs: 10000, targetW: 200 }] },
    clock, () => ({ selectedPowerW: 185, cadenceRpm: null, heartRateBpm: null }),
    undefined, { sessionId: 'indoor', journal: db.journal });
  for (let i = 0; i < 20; i++) {
    clock.advanceBy(500);
    ride.tick();
  }
  const { distanceM } = ride.snapshot();
  expect(distanceM).toBeCloseTo(38.38, 2);
  if (interrupted) {
    await vi.waitFor(async () => expect(value(await db.journal.list())[0]?.timing.activeDurationMs).toBe(10000));
  } else {
    ride.end();
    value(await ride.saveRecording());
  }
  db.close();
  const reopened = value(await openIndexedLibrary(name));
  if (interrupted) value(await reopened.journal.recover('indoor', 3));
  const restored = value(await openIndexedLibrary(crypto.randomUUID()));
  value(await restored.backup.restoreFile(value(await reopened.backup.exportFile())));
  for (const library of [reopened, restored]) {
    const { checkpoint, activity } = value(await library.journal.read('indoor'));
    expect(summarizeRide(activity).distanceM).toBe(distanceM);
    expect(summarizeRide({ ...activity, samples: [activity.samples[0]] }).distanceM).toBe(0);
    expect(summarizeRide({ ...activity, samples: [{ ...activity.samples[0], cumulativeDistanceM: undefined }] }).distanceM).toBeNull();
    const range = { startMs: 0, endMs: clock.nowUtcMs() };
    expect(await historyTotals([checkpoint], range, library.journal.read)).toMatchObject({ distanceM, incomplete: false });
    const exported = encodeFitActivity(activity);
    if (!exported.ok) throw new Error(exported.error.code);
    const decoded = await decodeFitActivity(exported.value);
    if (!decoded.ok) throw new Error(decoded.error.code);
    expect(decoded.value.records.every(record => record.position === null)).toBe(true);
    expect(decoded.value.records[0].distanceM).toBe(0);
    const rounded = Math.round(distanceM * 100) / 100;
    expect(decoded.value.records.at(-1)?.distanceM).toBe(rounded);
    const fit = await new FitParser({ strict: true, force: false }).parseAsync(await exported.value.arrayBuffer());
    expect(fit.sessions).toMatchObject([{ total_distance: rounded }]);
    expect(fit.laps).toMatchObject([{ total_distance: rounded }]);
    library.close();
  }
});
