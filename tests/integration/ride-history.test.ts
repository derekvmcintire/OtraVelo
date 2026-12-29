import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { decodeFitActivity } from '../../src/adapters/fit/decode-fit-activity';
import { encodeFitActivity } from '../../src/adapters/fit/encode-fit-activity';
import { createManualClock } from '../../src/adapters/manual-clock';
import { openIndexedLibrary } from '../../src/adapters/persistence/indexed-library';
import type { LibraryResult } from '../../src/application/ports/library-result';
import { createRideDashboards } from '../../src/application/ride/ride-dashboards';
import { createRideHistory, summarizeRide } from '../../src/application/ride/ride-history';

function value<T>(result: LibraryResult<T>): T {
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

const reading = () => ({ selectedPowerW: 185, cadenceRpm: 80, heartRateBpm: null });

it('finishes the dashboard ride, retries a failed save once, and exports measured power', async () => {
  const db = value(await openIndexedLibrary(crypto.randomUUID()));
  const history = createRideHistory(db.journal, encodeFitActivity);
  const clock = createManualClock();
  const dashboard = createRideDashboards({
    name: 'Two seconds planned', section: null, blocks: [{ durationMs: 2_000, targetW: 250 }],
  }, clock, reading, undefined, { sessionId: 'complete', journal: db.journal });

  clock.advanceBy(1_000);
  expect(dashboard.tick().targetW).toBe(250);
  clock.advanceBy(1_000);
  expect(dashboard.tick()).toMatchObject({ targetW: null, session: { phase: 'active', workout: { status: 'complete' } } });
  clock.advanceBy(1_000);
  await vi.waitFor(async () => {
    expect(value(await history.list())).toMatchObject([{ sessionId: 'complete', status: 'recording' }]);
  });
  const failure = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new Error('Synthetic save failure'); });
  try {
    dashboard.end();
    expect(await dashboard.saveRecording()).toMatchObject({ error: { code: 'storage-failed' } });
  } finally { failure.mockRestore(); }

  expect(value(await history.list())).toMatchObject([{ sessionId: 'complete', status: 'recording' }]);
  const first = value(await dashboard.saveRecording(true));
  const repeated = value(await dashboard.saveRecording(true));
  expect(first).toEqual(repeated);
  expect(value(await history.list())).toEqual([first]);

  const { activity, checkpoint } = value(await history.read('complete'));
  expect(checkpoint.status).toBe('completed');
  expect(activity.samples.map(sample => sample.plannedTargetW)).toEqual([250, 250, null, null]);
  expect(summarizeRide(activity)).toMatchObject({ activeDurationMs: 3_000, averagePowerW: 185, normalizedPowerW: null });
  const fit = await decodeFitActivity(value(history.exportFit(activity)));
  expect(fit.ok && fit.value.records.map(record => record.powerW)).toEqual([185, 185, 185, 185]);
  db.close();
});

it('reopens an interrupted dashboard ride and saves only the exportable durable portion', async () => {
  const name = crypto.randomUUID();
  const db = value(await openIndexedLibrary(name));
  const clock = createManualClock();
  const journal = { ...db.journal, append: vi.fn(db.journal.append) };
  const ride = createRideDashboards({ name: 'Interrupted ride', section: null, blocks: null },
    clock, reading, undefined, { sessionId: 'partial', journal });
  clock.advanceBy(5_000);
  ride.tick();
  await vi.waitFor(async () => {
    expect(value(await journal.list())).toMatchObject([{ revision: 2, timing: { activeDurationMs: 5_000 } }]);
  });
  clock.advanceBy(2_000);
  ride.tick();
  expect(journal.append).toHaveBeenCalledTimes(2);
  db.close();

  const reopened = value(await openIndexedLibrary(name));
  const history = createRideHistory(reopened.journal, encodeFitActivity);
  const [row] = value(await history.list());
  expect(row.status).toBe('recording');
  expect(value(await history.recover(row.sessionId, row.revision)).status).toBe('recovered');
  const { activity } = value(await history.read(row.sessionId));
  expect(summarizeRide(activity)).toMatchObject({ activeDurationMs: 5_000 });
  const fit = await decodeFitActivity(value(history.exportFit(activity)));
  expect(fit.ok && fit.value.timerEvents.map(event => event.type)).toEqual(['start', 'stop_all']);
  expect(fit.ok && fit.value.records.map(record => record.powerW)).toEqual([185, 185]);
  reopened.close();
});
