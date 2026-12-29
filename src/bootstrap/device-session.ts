import { simulatedDevices, sampleSimulatedDevices } from '../adapters/simulated-pairing';
import { createDeviceSetupStore } from '../adapters/persistence/device-setup';
import { createPairingSession } from '../application/devices/pairing-session';
import type { PairingSession } from '../application/devices/pairing-session';
import type { RideClock } from '../application/ports/clock';

export function startDeviceSession(clock: RideClock): PairingSession {
  return createPairingSession(simulatedDevices, clock, sampleSimulatedDevices, {
    store: createDeviceSetupStore(() => localStorage),
    reconnect: device => simulatedDevices.some(candidate => candidate.id === device.id),
  });
}
