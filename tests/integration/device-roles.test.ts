import { expect, it } from 'vitest';
import { createManualClock } from '../../src/adapters/manual-clock';
import { simulatedDevices, sampleSimulatedDevices } from '../../src/adapters/simulated-pairing';
import { createPairingSession } from '../../src/application/devices/pairing-session';

it('starts with power alone and only exposes trainer modes for a connected control role', () => {
  const s = createPairingSession(simulatedDevices, createManualClock(), sampleSimulatedDevices);
  const [trainer, meter] = simulatedDevices;
  expect(s.start()).toBe(false);
  s.connect(meter, true);
  s.assign('power', meter);
  s.assign('trainer', meter);
  expect(s.start()).toBe(true);
  expect(s.snapshot()).toMatchObject({ limits: {}, selected: { power: 'meter', trainer: null } });
  s.connect(trainer, true);
  s.assign('trainer', trainer);
  expect(s.snapshot().limits).toEqual(trainer.limits);
  s.connect(trainer, false);
  expect(s.snapshot()).toMatchObject({ active: true, limits: {}, readings: { selectedPowerW: 190 } });
});

it('records missing channels on loss and resumes only the explicitly selected device', () => {
  const clock = createManualClock();
  const s = createPairingSession(simulatedDevices, clock, sampleSimulatedDevices);
  const [trainer, meter, strap] = simulatedDevices;
  for (const device of simulatedDevices) s.connect(device, true);
  s.assign('power', meter);
  s.assign('heartRate', strap);
  s.assign('cadence', trainer);
  s.start();
  clock.advanceBy(1000);
  s.connect(strap, false);
  s.connect(meter, false);
  expect(s.snapshot()).toMatchObject({ active: true, selected: { power: 'meter' },
    readings: { selectedPowerW: null, heartRateBpm: null, cadenceRpm: 80 } });
  s.connect(strap, true);
  s.connect(meter, true);
  const activity = s.end();
  expect(activity?.samples.map(row => [row.selectedPowerW, row.heartRateBpm])).toEqual([
    [190, 125], [190, null], [null, null], [null, 125], [190, 125],
  ]);
});
