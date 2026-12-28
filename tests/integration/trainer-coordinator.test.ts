import { expect, it, vi } from 'vitest';
import { createFakeDevice } from '../../src/adapters/fake-device';
import type { FakeDeviceScript } from '../../src/adapters/fake-device';
import { createManualClock } from '../../src/adapters/manual-clock';
import type { TrainerLimits, TrainerTarget } from '../../src/application/ports/trainer-control';
import { createReplayRideSessionController } from '../../src/application/ride/ride-session';
import { createTrainerCoordinator } from '../../src/application/ride/trainer-coordinator';

const erg = { mode: 'erg', powerW: 200 } as const;
const terrain = { mode: 'terrain', gradeRatio: -0.04 } as const;
const manual = { mode: 'manual', resistancePct: 15 } as const;
const release = { mode: 'uncontrolled' } as const;
const limits: TrainerLimits = { powerW: [0, 400], gradeRatio: [-0.1, 0.1], resistancePct: [0, 50] };

function ack(expectedTarget: TrainerTarget, delayMs = 0) {
  return { expectedTarget, delayMs, outcome: 'acknowledged' } as const;
}

function setup(replies: FakeDeviceScript['commandReplies'], capabilities = limits) {
  const clock = createManualClock();
  const device = createFakeDevice(clock, { observations: [], commandReplies: replies });
  const sends = vi.spyOn(device, 'sendCommand');
  const trainer = createTrainerCoordinator(device, clock, capabilities, 500, 'ride-a');
  const ride = createReplayRideSessionController(clock, [{ durationMs: 1_000, targetW: 200 }], 100, trainer);
  ride.dispatch({ type: 'start' });
  function deliver() {
    for (const event of device.drainEvents()) {
      if (event.type !== 'power') trainer.handle(event);
    }
  }
  function record() {
    ride.recordSample({ observedAtMs: clock.nowMs(), selectedPowerW: 185, cadenceRpm: 80, heartRateBpm: null });
  }
  return { clock, sends, trainer, ride, deliver, record };
}

it.each([erg, terrain, manual, release])('finishes a workout in $mode and records subsequent free riding', mode => {
  const releasesErg = mode.mode === 'erg';
  const replies = [ack(mode)];
  if (mode.mode !== 'uncontrolled') replies.push(ack(release));
  const { trainer, clock, sends, ride, deliver, record } = setup(replies);
  expect(trainer.request(mode)).toEqual({ ok: true });
  expect(trainer.state()).toMatchObject({ requested: mode, acknowledged: release, pendingId: 'ride-a/1' });
  deliver();
  expect(trainer.state().acknowledged).toEqual(mode);
  record();
  clock.advanceBy(1_000);
  record(); // Recording itself crosses the workout boundary.
  expect(sends).toHaveBeenCalledTimes(releasesErg ? 2 : 1);
  if (releasesErg) expect(trainer.state()).toMatchObject({ requested: release, acknowledged: erg });
  deliver();
  expect(trainer.state().acknowledged).toEqual(releasesErg ? release : mode);
  clock.advanceBy(200);
  record();
  ride.dispatch({ type: 'end' });
  deliver();
  expect(ride.getRecordedActivity()).toMatchObject({ activeDurationMs: 1_200,
    samples: [{ plannedTargetW: 200 }, { plannedTargetW: null }, { plannedTargetW: null, selectedPowerW: 185 }] });
  expect(trainer.state()).toMatchObject({ acknowledged: release, error: null });
});

it('serializes a rejected switch across completion and releases the still-confirmed ERG', () => {
  const { trainer, clock, deliver, ride, sends } = setup([ack(erg),
    { expectedTarget: manual, delayMs: 20, outcome: 'rejected' }, ack(release, 5)]);
  trainer.request(erg);
  deliver();
  clock.advanceBy(990);
  trainer.request(manual);
  expect(trainer.request(terrain)).toMatchObject({ error: { code: 'command-pending' } });
  clock.advanceBy(10);
  ride.dispatch({ type: 'tick' });
  expect(sends).toHaveBeenCalledTimes(2);
  clock.advanceBy(10);
  deliver();
  expect(trainer.state()).toMatchObject({ acknowledged: erg, requested: release, pendingId: 'ride-a/3' });
  clock.advanceBy(5);
  deliver();
  expect(trainer.state().acknowledged).toEqual(release);
});

it('reports a rejected mode switch, and a failed release can be retried explicitly', () => {
  const { trainer, clock, deliver, ride, sends } = setup([ack(erg),
    { expectedTarget: terrain, delayMs: 0, outcome: 'rejected' },
    { expectedTarget: release, delayMs: 0, outcome: 'rejected' }, ack(release)]);
  trainer.request(erg);
  deliver();
  trainer.request(terrain);
  deliver();
  expect(trainer.state()).toMatchObject({ acknowledged: erg, requested: terrain, error: 'command-rejected' });
  clock.advanceBy(1_000);
  ride.dispatch({ type: 'tick' });
  deliver();
  expect(trainer.state()).toMatchObject({ acknowledged: erg, requested: release, error: 'command-rejected' });
  ride.dispatch({ type: 'tick' });
  expect(sends).toHaveBeenCalledTimes(3);
  trainer.request(release);
  deliver();
  expect(trainer.state().acknowledged).toEqual(release);
});

it('ignores stale acknowledgments across disconnect, fresh selection and timeout', () => {
  const { trainer, clock, deliver, sends } = setup([ack(erg, 50), ack(manual, 100), ack(terrain, 501)]);
  trainer.request(erg);
  trainer.handle({ type: 'disconnected' });
  expect(trainer.state().acknowledged).toBeNull();
  expect(trainer.request(manual)).toMatchObject({ error: { code: 'disconnected' } });
  trainer.handle({ type: 'reconnected' });
  expect(sends).toHaveBeenCalledTimes(1);
  trainer.request(manual);
  clock.advanceBy(50);
  deliver();
  expect(trainer.state()).toMatchObject({ acknowledged: null, pendingId: 'ride-a/2' });
  clock.advanceBy(50);
  deliver();
  expect(trainer.state().acknowledged).toEqual(manual);
  trainer.request(terrain);
  clock.advanceBy(500);
  expect(trainer.state()).toMatchObject({ acknowledged: null, error: 'confirmation-lost' });
  clock.advanceBy(1);
  deliver();
  expect(trainer.state().acknowledged).toBeNull();
});

it('checks mode support and numerical limits before sending and requires an active workout for ERG', () => {
  const { trainer, clock, sends, ride } = setup([], { powerW: [0, 300], resistancePct: [0, 30] });
  for (const target of [terrain, { ...erg, powerW: 301 }, { ...manual, resistancePct: NaN }]) {
    expect(trainer.request(target)).toMatchObject({ error: { code: 'unsupported-target' } });
  }
  clock.advanceBy(1_000);
  ride.dispatch({ type: 'tick' });
  expect(trainer.request(erg)).toMatchObject({ error: { code: 'no-active-workout' } });
  ride.dispatch({ type: 'pause' });
  expect(trainer.request(manual)).toMatchObject({ error: { code: 'inactive-ride' } });
  expect(sends).toHaveBeenCalledTimes(0);
});

it('waits for a late ERG selection before releasing and never sends old commands on reconnect', () => {
  const { trainer, clock, deliver, ride, sends } = setup([ack(erg, 20), ack(release)]);
  clock.advanceBy(990);
  trainer.request(erg);
  clock.advanceBy(10);
  ride.dispatch({ type: 'tick' });
  expect(sends).toHaveBeenCalledTimes(1);
  clock.advanceBy(10);
  deliver();
  deliver();
  expect(trainer.state()).toMatchObject({ acknowledged: release, error: null });

  trainer.handle({ type: 'disconnected' });
  trainer.handle({ type: 'reconnected' });
  ride.dispatch({ type: 'end' });
  expect(sends).toHaveBeenCalledTimes(2);
  expect(trainer.state().acknowledged).toBeNull();
});
