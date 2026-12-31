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
