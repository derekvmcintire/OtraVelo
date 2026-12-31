import { expect, it } from 'vitest';
import { createManualClock } from '../../src/adapters/manual-clock';
import { simulatedDevices, sampleSimulatedDevices } from '../../src/adapters/simulated-pairing';
import { createPairingSession } from '../../src/application/devices/pairing-session';
import { createPairedRide } from '../../src/application/ride/ride-dashboards';
import { createTrainerCoordinator } from '../../src/application/ride/trainer-coordinator';
import type { TrainerTarget } from '../../src/application/ports/trainer-control';

it('loses trainer confirmation immediately and never replays ERG after reconnection', () => {
  const clock = createManualClock();
  const devices = createPairingSession(simulatedDevices, clock, sampleSimulatedDevices);
  const [smartTrainer, meter] = simulatedDevices;
  devices.connect(smartTrainer, true);
  devices.connect(meter, true);
  devices.assign('power', meter);
  devices.assign('trainer', smartTrainer);
  const commands: TrainerTarget[] = [];
  const trainer = createTrainerCoordinator({
    sendCommand(commandId, target) {
      commands.push(target);
      trainer.handle({ type: 'command-reply', commandId, atMs: clock.nowMs(), outcome: 'acknowledged' });
    },
  }, clock, devices.snapshot().limits, 1000, 'review');
  const ride = createPairedRide({ name: 'Workout', section: null, mode: 'erg',
    blocks: [{ durationMs: 10_000, targetW: 200 }] }, clock, devices, trainer);
  if (!ride) throw new Error('Could not start ride');
  expect(ride.snapshot().confirmedMode).toBe('erg');
  devices.connect(smartTrainer, false);
  expect(ride.snapshot()).toMatchObject({ selectedMode: 'uncontrolled', confirmedMode: null, availableModes: ['uncontrolled'] });
  devices.connect(smartTrainer, true);
  clock.advanceBy(500);
  expect(ride.tick()).toMatchObject({ selectedMode: 'uncontrolled', confirmedMode: 'uncontrolled', readings: { selectedPowerW: 190 } });
  expect(commands).toEqual([{ mode: 'erg', powerW: 200 }, { mode: 'uncontrolled' }]);
  ride.selectMode('erg');
  expect(ride.snapshot().confirmedMode).toBe('erg');
  devices.assign('trainer', null);
  expect(commands.at(-1)).toEqual({ mode: 'uncontrolled' });
  expect(ride.snapshot().availableModes).toEqual(['uncontrolled']);
  ride.end();
  devices.assign('trainer', smartTrainer);
  expect(ride.snapshot().availableModes).toEqual(['uncontrolled']);
});

it('does not launch a plan with a target shorter than the display cadence', () => {
  const clock = createManualClock();
  const devices = createPairingSession(simulatedDevices, clock, sampleSimulatedDevices);
  devices.connect(simulatedDevices[0], true);
  const trainer = createTrainerCoordinator({ sendCommand() { throw new Error('Unexpected command'); } },
    clock, devices.snapshot().limits, 1000, 'timing');
  const blocks = [{ durationMs: 600, targetW: 120 }, { durationMs: 300, targetW: 330 }, { durationMs: 600, targetW: 150 }];
  expect(createPairedRide({ name: 'Short', section: null, mode: 'erg', blocks }, clock, devices, trainer)).toBeNull();
  expect(trainer.state().error).toBeNull();
});

it('allows trainer pairing after a power-only start without enabling control automatically', () => {
  const clock = createManualClock();
  const devices = createPairingSession(simulatedDevices, clock, sampleSimulatedDevices);
  const [smartTrainer, meter] = simulatedDevices;
  devices.connect(meter, true);
  devices.assign('power', meter);
  const trainer = createTrainerCoordinator({ sendCommand(id) {
    trainer.handle({ type: 'command-reply', commandId: id, atMs: clock.nowMs(), outcome: 'acknowledged' });
  } }, clock, {}, 1000, 'power-only');
  const ride = createPairedRide({ name: 'Free', section: null, blocks: null }, clock, devices, trainer);
  if (!ride) throw new Error('Could not start ride');
  devices.connect(smartTrainer, true);
  devices.assign('trainer', smartTrainer);
  expect(ride.snapshot()).toMatchObject({ selectedMode: 'uncontrolled', confirmedMode: 'uncontrolled', availableModes: ['uncontrolled', 'manual'] });
});

function pairedWorkout() {
  const clock = createManualClock();
  const [smartTrainer, meter] = simulatedDevices;
  const devices = createPairingSession(simulatedDevices, clock, () => new Map([[meter.id, { powerW: 0 }]]));
  devices.connect(smartTrainer, true);
  devices.connect(meter, true);
  devices.assign('power', meter);
  devices.assign('trainer', smartTrainer);
  const commands: TrainerTarget[] = [];
  const trainer = createTrainerCoordinator({
    sendCommand(_, target) { commands.push(target); },
  }, clock, devices.snapshot().limits, 1000, 'interval');
  const ride = createPairedRide({ name: 'Intervals', section: null,
    blocks: [{ durationMs: 1000, targetW: 100 }, { durationMs: 1000, targetW: 300 }] }, clock, devices, trainer);
  if (!ride) throw new Error('Could not start ride');
  function acknowledge() {
    const commandId = trainer.state().pendingId;
    if (!commandId) throw new Error('No pending command');
    trainer.handle({ type: 'command-reply', commandId, atMs: clock.nowMs(), outcome: 'acknowledged' });
  }
  return { ride, clock, commands, devices, meter, acknowledge };
}

it('selects ERG using the current interval even with zero power and no intervening tick', () => {
  const { ride, clock, commands } = pairedWorkout();
  clock.advanceBy(900);
  ride.tick();
  clock.advanceBy(250);
  expect(ride.selectMode('erg').readings.selectedPowerW).toBe(0);
  expect(commands).toEqual([{ mode: 'erg', powerW: 300 }]);
});

it('does not send ERG after completion, during pause or after losing pedal power', () => {
  const { ride, clock, commands } = pairedWorkout();
  clock.advanceBy(2001);
  ride.selectMode('erg');
  expect(commands).toEqual([]);
  const missing = pairedWorkout();
  missing.devices.connect(missing.meter, false);
  missing.ride.selectMode('erg');
  expect(missing.commands).toEqual([]);
  const other = pairedWorkout();
  other.ride.togglePause();
  other.ride.selectMode('erg');
  expect(other.commands).toEqual([]);
  other.devices.connect(other.meter, false);
  other.ride.togglePause();
  other.ride.selectMode('erg');
  expect(other.commands).toEqual([]);
});

it.each([true, false])('releases control immediately on meter loss, pending ERG = %s', pending => {
  const { ride, commands, devices, meter, acknowledge } = pairedWorkout();
  ride.selectMode('erg');
  if (!pending) acknowledge();
  devices.connect(meter, false);
  expect(ride.snapshot()).toMatchObject({ confirmedMode: null, readings: { selectedPowerW: null } });
  ride.selectMode('erg');
  if (pending) {
    expect(commands).toHaveLength(1);
    acknowledge();
  }
  expect(commands).toEqual([{ mode: 'erg', powerW: 100 }, { mode: 'uncontrolled' }]);
  acknowledge();
  expect(ride.snapshot().confirmedMode).toBe('uncontrolled');
});
