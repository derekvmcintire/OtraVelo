import type { RideClock } from '../ports/clock';
import { createRideSessionController } from '../ride/ride-session';
import type { RideSessionController } from '../ride/ride-session';
import { connectedSource, initialDeviceState, selectRole, selectedReadings, setConnected } from './device-roles';
import type { DeviceState } from './device-roles';
import type { DeviceDescriptor, DeviceRole, SensorReading } from '../ports/device-pairing';
import type { RecordedActivity } from '../ports/recorded-activity';
import type { TrainerLimits } from '../ports/trainer-control';

interface PairingSnapshot extends DeviceState {
  readonly ready: boolean;
  readonly active: boolean;
  readonly limits: TrainerLimits;
  readonly readings: ReturnType<typeof selectedReadings>;
}
export interface PairingSession {
  readonly devices: readonly DeviceDescriptor[];
  snapshot(): PairingSnapshot;
  connect(device: DeviceDescriptor, connected: boolean): void;
  assign(role: DeviceRole, device: DeviceDescriptor | null): void;
  start(): boolean;
  end(): RecordedActivity | null;
}

export function createPairingSession(devices: readonly DeviceDescriptor[], clock: RideClock,
  sample: () => ReadonlyMap<string, SensorReading>): PairingSession {
  let state: DeviceState = initialDeviceState;
  let ride: RideSessionController | null = null;
  function snapshot(): PairingSnapshot {
    const trainer = devices.find(device => device.id === connectedSource(state, 'trainer'));
    return { ...state, active: !!ride, ready: !!connectedSource(state, 'power'), limits: trainer?.limits ?? {},
      readings: selectedReadings(state, sample()) };
  }
  function record(): void {
    ride?.recordSample({ observedAtMs: clock.nowMs(), ...selectedReadings(state, sample()), plannedTargetW: null });
  }
  return {
    devices, snapshot,
    connect(device: DeviceDescriptor, connected: boolean): void {
      state = setConnected(state, device.id, connected);
      record();
    },
    assign(role: DeviceRole, device: DeviceDescriptor | null): void {
      state = selectRole(state, role, device);
      record();
    },
    start(): boolean {
      if (ride || !connectedSource(state, 'power')) return false;
      ride = createRideSessionController(clock, null);
      ride.dispatch({ type: 'start' });
      record();
      return true;
    },
    end() {
      ride?.dispatch({ type: 'end' });
      const activity = ride?.getRecordedActivity() ?? null;
      ride = null;
      return activity;
    },
  };
}
