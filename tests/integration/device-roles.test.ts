import { expect, it, vi } from 'vitest';
import { createManualClock } from '../../src/adapters/manual-clock';
import { simulatedDevices, sampleSimulatedDevices } from '../../src/adapters/simulated-pairing';
import { createDeviceSetupStore } from '../../src/adapters/persistence/device-setup';
import { initialDeviceState, suggestRoles } from '../../src/application/devices/device-roles';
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

it('suggests unique roles and keeps manual overrides and selected power on disconnect', () => {
  const s = createPairingSession(simulatedDevices, createManualClock(), sampleSimulatedDevices);
  const [trainer, meter, strap] = simulatedDevices;
  s.connect(meter, true);
  expect(s.snapshot().selected).toEqual({ power: 'meter', trainer: null, heartRate: null, cadence: 'meter' });
  s.connect(trainer, true);
  s.connect(strap, true);
  expect(s.snapshot().selected).toEqual({ power: 'meter', trainer: 'trainer', heartRate: 'strap', cadence: 'meter' });
  s.assign('power', trainer);
  s.assign('cadence', null);
  s.connect(trainer, false);
  s.connect(meter, true);
  expect(s.snapshot()).toMatchObject({ ready: false, selected: { power: 'trainer', cadence: null },
    readings: { selectedPowerW: null } });
});

it('does not suggest a role when multiple connected devices qualify', () => {
  const state = suggestRoles({ ...initialDeviceState, connections: { trainer: 'connected', meter: 'connected' } },
    simulatedDevices, []);
  expect(state.selected).toEqual({ power: null, trainer: 'trainer', heartRate: null, cadence: null });
});

function simulatedStorage() {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); } };
  return { storage, store: () => createDeviceSetupStore(() => storage) };
}

it('restores selected identities with permitted reconnects, preserving manual clears and explicit disconnect', () => {
  const { store } = simulatedStorage();
  const clock = createManualClock();
  const [trainer, meter, strap] = simulatedDevices;
  const first = createPairingSession(simulatedDevices, clock, sampleSimulatedDevices, { store: store() });
  first.connect(trainer, true);
  first.connect(meter, true);
  first.connect(strap, true);
  first.assign('power', meter);
  first.assign('cadence', null);
  first.connect(trainer, false);
  const reconnect = vi.fn(() => true);
  const second = createPairingSession([...simulatedDevices].reverse(), clock, sampleSimulatedDevices, { store: store(), reconnect });
  expect(reconnect.mock.calls).toHaveLength(2);
  expect(reconnect).toHaveBeenCalledWith(meter);
  expect(reconnect).toHaveBeenCalledWith(strap);
  expect(second.snapshot()).toMatchObject({ ready: true, active: false, limits: {},
    selected: { power: 'meter', trainer: 'trainer', heartRate: 'strap', cadence: null },
    connections: { meter: 'connected', trainer: 'disconnected', strap: 'connected' },
    readings: { selectedPowerW: 190, heartRateBpm: 125, cadenceRpm: null } });
  second.connect(meter, false);
  const third = createPairingSession(simulatedDevices, clock, sampleSimulatedDevices, { store: store(), reconnect });
  third.connect(trainer, true);
  expect(third.snapshot()).toMatchObject({ ready: false, selected: { power: 'meter' }, readings: { selectedPowerW: null } });
  third.connect(meter, true);
  expect(third.snapshot().readings.selectedPowerW).toBe(190);
});

it('keeps absent or denied devices assigned without falling back, allowing explicit reassignment', () => {
  const { store } = simulatedStorage();
  const clock = createManualClock();
  const [trainer, meter, strap] = simulatedDevices;
  const first = createPairingSession(simulatedDevices, clock, sampleSimulatedDevices, { store: store() });
  first.connect(meter, true);
  first.connect(trainer, true);
  first.connect(strap, true);
  const reconnect = vi.fn((device: typeof trainer) => device.id !== 'strap');
  const second = createPairingSession([trainer, strap], clock, sampleSimulatedDevices, { store: store(), reconnect });
  expect(reconnect).not.toHaveBeenCalledWith(meter);
  expect(second.snapshot()).toMatchObject({ ready: false, selected: { power: 'meter', heartRate: 'strap' },
    connections: { meter: 'disconnected', trainer: 'connected', strap: 'disconnected' },
    readings: { selectedPowerW: null, heartRateBpm: null } });
  second.assign('power', trainer);
  expect(second.snapshot().readings.selectedPowerW).toBe(185);
});

it('ignores invalid stored preferences and keeps pairing usable if storage is unavailable', () => {
  const { store, storage } = simulatedStorage();
  storage.setItem('otravelo.device-setup.v1', JSON.stringify({ version: 99, selected: { power: 'meter' } }));
  const reconnect = vi.fn(() => true);
  const clock = createManualClock();
  const s = createPairingSession(simulatedDevices, clock, sampleSimulatedDevices, { store: store(), reconnect });
  expect(reconnect).not.toHaveBeenCalled();
  expect(s.snapshot().selected).toEqual(initialDeviceState.selected);
  const unavailable = createDeviceSetupStore(() => { throw new Error('Storage denied'); });
  const failed = createPairingSession(simulatedDevices, clock, sampleSimulatedDevices, { store: unavailable, reconnect });
  failed.connect(simulatedDevices[1], true);
  expect(failed.snapshot()).toMatchObject({ ready: true, setupSaveFailed: true });
});

it('does not use a restored identity for a capability it no longer advertises', () => {
  const { store } = simulatedStorage();
  const clock = createManualClock();
  const first = createPairingSession(simulatedDevices, clock, sampleSimulatedDevices, { store: store() });
  first.connect(simulatedDevices[0], true);
  const changed = [{ ...simulatedDevices[0], roles: ['cadence'] as const }, simulatedDevices[1]];
  const second = createPairingSession(changed, clock, sampleSimulatedDevices, { store: store(), reconnect: () => true });
  expect(second.snapshot()).toMatchObject({ ready: false, limits: {}, selected: { power: 'trainer', trainer: 'trainer' },
    readings: { selectedPowerW: null, cadenceRpm: 80 } });
});
