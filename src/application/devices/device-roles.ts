import { roles } from '../ports/device-pairing';
import type { DeviceDescriptor, DeviceRole, SensorReading } from '../ports/device-pairing';

export interface DeviceState {
  readonly connections: Readonly<Record<string, 'connected' | 'disconnected'>>;
  readonly selected: Readonly<Record<DeviceRole, string | null>>;
}
export const initialDeviceState: DeviceState = {
  connections: {}, selected: { power: null, trainer: null, heartRate: null, cadence: null },
};

export function selectRole(state: DeviceState, role: DeviceRole, device: DeviceDescriptor | null): DeviceState {
  if (device && (!device.roles.includes(role) || state.connections[device.id] !== 'connected')) return state;
  return { ...state, selected: { ...state.selected, [role]: device?.id ?? null } };
}

export function setConnected(state: DeviceState, id: string, connected: boolean): DeviceState {
  return { ...state, connections: { ...state.connections, [id]: connected ? 'connected' : 'disconnected' } };
}

export function suggestRoles(state: DeviceState, devices: readonly DeviceDescriptor[],
  clearedRoles: readonly DeviceRole[]): DeviceState {
  const selected = { ...state.selected };
  for (const role of roles) {
    if (selected[role] !== null || clearedRoles.includes(role)) continue;
    const candidates = devices.filter(device => device.roles.includes(role) && state.connections[device.id] === 'connected');
    if (candidates.length === 1) selected[role] = candidates[0].id;
  }
  return { ...state, selected };
}

export function connectedSource(state: DeviceState, role: DeviceRole, devices: readonly DeviceDescriptor[]): string | null {
  const id = state.selected[role];
  return id && state.connections[id] === 'connected'
    && devices.some(device => device.id === id && device.roles.includes(role)) ? id : null;
}

export function selectedReadings(state: DeviceState, readings: ReadonlyMap<string, SensorReading>, devices: readonly DeviceDescriptor[]): {
  selectedPowerW: number | null; heartRateBpm: number | null; cadenceRpm: number | null;
} {
  function current(role: DeviceRole): SensorReading | undefined {
    const id = connectedSource(state, role, devices);
    return id ? readings.get(id) : undefined;
  }
  return { selectedPowerW: current('power')?.powerW ?? null,
    heartRateBpm: current('heartRate')?.heartRateBpm ?? null, cadenceRpm: current('cadence')?.cadenceRpm ?? null };
}
