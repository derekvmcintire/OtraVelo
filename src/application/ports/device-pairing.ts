import type { TrainerLimits } from './trainer-control';

export const roles = ['power', 'trainer', 'heartRate', 'cadence'] as const;
export type DeviceRole = typeof roles[number];
export interface DeviceDescriptor {
  readonly id: string;
  readonly name: string;
  readonly roles: readonly DeviceRole[];
  readonly limits?: TrainerLimits;
}

export interface SensorReading {
  readonly powerW?: number;
  readonly heartRateBpm?: number;
  readonly cadenceRpm?: number;
}
