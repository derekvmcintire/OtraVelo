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

it('retries only the failed pause checkpoint and recovers at the original pause time', async () => {
  const name = crypto.randomUUID();
  const db = value(await openIndexedLibrary(name));
  const clock = createManualClock();
  const append = vi.fn(db.journal.append).mockImplementationOnce(db.journal.append)
    .mockResolvedValueOnce({ ok: false, error: { code: 'storage-failed' } });
  const ride = createRideDashboards({ name: 'Paused', section: null, blocks: null }, clock, reading,
    undefined, { sessionId: 'paused', journal: { ...db.journal, append } });
  clock.advanceBy(4000);
  const paused = ride.togglePause();
  await vi.waitFor(() => expect(ride.snapshot().checkpointFailed).toBe(true));
  for (let i = 1; i <= 30; i++) {
    clock.advanceBy(500);
    ride.tick();
    if (i === 10) await vi.waitFor(() => expect(ride.snapshot().checkpointFailed).toBe(false));
  }
  expect(ride.snapshot()).toEqual(paused);
  expect(append).toHaveBeenCalledTimes(3);
  db.close();
  const reopened = value(await openIndexedLibrary(name));
  value(await reopened.journal.recover('paused', 2));
  const { activity } = value(await reopened.journal.read('paused'));
  expect(activity).toMatchObject({ endedAtMs: 4000, activeDurationMs: 4000,
    timerEvents: [{ type: 'start', sampleCount: 0 }, { type: 'stop', sampleCount: 2, wallOffsetMs: 4000 }] });
  expect(activity.samples.map(sample => sample.wallOffsetMs)).toEqual([0, 4000]);
  reopened.close();
});

it.each(['resume', 'end'])('bounds paused failures and serializes %s behind a pending retry', async action => {
  const db = value(await openIndexedLibrary(crypto.randomUUID()));
  const clock = createManualClock();
  const append = vi.fn(db.journal.append).mockImplementationOnce(db.journal.append)
    .mockResolvedValue({ ok: false, error: { code: 'storage-failed' } });
  const ride = createRideDashboards({ name: 'Paused', section: null, blocks: null }, clock, reading,
    undefined, { sessionId: 'paused', journal: { ...db.journal, append } });
  clock.advanceBy(4000);
  ride.togglePause();
  await vi.waitFor(() => expect(ride.snapshot().checkpointFailed).toBe(true));
  for (let i = 1; i <= 20; i++) {
    clock.advanceBy(500);
    expect(ride.tick().checkpointFailed).toBe(true);
    await Promise.resolve();
    expect(append).toHaveBeenCalledTimes(2 + Math.floor(i / 10));
  }
  await append.mock.results[3].value;
  append.mockImplementation(db.journal.append);
  clock.advanceBy(5000);
  ride.tick();
  if (action === 'resume') ride.togglePause();
  ride.end();
  value(await ride.saveRecording());
  const { activity, checkpoint } = value(await db.journal.read('paused'));
  expect(checkpoint.revision).toBe(action === 'resume' ? 4 : 3);
  expect(activity).toEqual(ride.getRecordedActivity());
  db.close();
});

it.each([false, true])('reopens every lap through History and backup, interrupted=%s', async interrupted => {
  const name = crypto.randomUUID();
  const db = value(await openIndexedLibrary(name));
  const clock = createManualClock();
  let power: number | null = 100;
  const ride = createRideDashboards({ name: 'Laps', blocks: null, section: null }, clock,
    () => ({ ...reading(), selectedPowerW: power }), undefined, { sessionId: 'laps', journal: db.journal });
  clock.advanceBy(1000);
  power = 0;
  ride.markLap();
  clock.advanceBy(2000);
  ride.togglePause();
  clock.advanceBy(7000);
  power = null;
  ride.togglePause();
  ride.markLap();
  clock.advanceBy(5000);
  ride.tick();
  const laps = [
    { number: 1, durationMs: 1000, averagePowerW: 100 },
    { number: 2, durationMs: 2000, averagePowerW: 0 },
    { number: 3, durationMs: 5000, averagePowerW: null },
  ];
  if (interrupted) {
    await vi.waitFor(async () => expect(value(await db.journal.list())[0]?.timing.activeDurationMs).toBe(8000));
  } else {
    ride.end();
    expect(ride.getRecordedActivity()?.lapBreakdown?.laps).toEqual(laps);
    const saved = value(await ride.saveRecording());
    expect(value(await ride.saveRecording(true))).toEqual(saved);
  }
  db.close();
  const reopened = value(await openIndexedLibrary(name));
  const history = createRideHistory(reopened.journal, encodeFitActivity);
  const [row] = value(await history.list());
  if (interrupted) value(await history.recover(row.sessionId, row.revision));
  const { activity } = value(await history.read('laps'));
  expect(activity.lapBreakdown?.laps).toEqual(laps);
  const legacy = { ...activity, lapBreakdown: undefined };
  expect(summarizeRide(activity)).toEqual(summarizeRide(legacy));
  expect(await value(history.exportFit(activity)).arrayBuffer()).toEqual(await value(history.exportFit(legacy)).arrayBuffer());
  const copy = value(await openIndexedLibrary(crypto.randomUUID()));
  value(await copy.backup.restoreFile(value(await reopened.backup.exportFile())));
  expect(value(await copy.journal.read('laps')).activity).toEqual(activity);
  copy.close();
  reopened.close();
});
