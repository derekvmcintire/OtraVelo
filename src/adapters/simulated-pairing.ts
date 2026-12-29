import type { DeviceDescriptor, SensorReading } from '../application/ports/device-pairing';

export const simulatedDevices: readonly DeviceDescriptor[] = [
  { id: 'trainer', name: 'Smart trainer', roles: ['trainer', 'power', 'cadence'],
    limits: { powerW: [0, 500], gradeRatio: [-0.1, 0.1], resistancePct: [0, 100] } },
  { id: 'meter', name: 'Pedal power meter', roles: ['power', 'cadence'] },
  { id: 'strap', name: 'Heart rate strap', roles: ['heartRate'] },
];

export function sampleSimulatedDevices(): ReadonlyMap<string, SensorReading> {
  return new Map<string, SensorReading>([
    ['trainer', { powerW: 185, cadenceRpm: 80 }],
    ['meter', { powerW: 190, cadenceRpm: 82 }],
    ['strap', { heartRateBpm: 125 }],
  ]);
}
