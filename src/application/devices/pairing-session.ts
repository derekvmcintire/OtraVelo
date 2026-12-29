import type { RideClock } from '../ports/clock';
import { createRideSessionController } from '../ride/ride-session';
import type { RideSessionController } from '../ride/ride-session';
import { connectedSource, initialDeviceState, selectRole, selectedReadings, setConnected, suggestRoles } from './device-roles';
import type { DeviceState } from './device-roles';
import type { DeviceDescriptor, DeviceRole, DeviceSetupStore, SensorReading } from '../ports/device-pairing';
import type { RecordedActivity } from '../ports/recorded-activity';
import type { TrainerLimits } from '../ports/trainer-control';

interface PairingSnapshot extends DeviceState {
  readonly ready: boolean;
  readonly setupSaveFailed: boolean;
  readonly active: boolean;
  readonly limits: TrainerLimits;
  readonly readings: ReturnType<typeof selectedReadings>;
}
export interface PairingSession {
  readonly devices: readonly DeviceDescriptor[];
  snapshot(): PairingSnapshot;
  subscribe(listener: () => void): () => void;
  connect(device: DeviceDescriptor, connected: boolean): void;
  assign(role: DeviceRole, device: DeviceDescriptor | null): void;
  start(): boolean;
  end(): RecordedActivity | null;
}

export function createPairingSession(devices: readonly DeviceDescriptor[], clock: RideClock,
  sample: () => ReadonlyMap<string, SensorReading>, options: {
    store?: DeviceSetupStore;
    reconnect?: (device: DeviceDescriptor) => boolean;
  } = {}): PairingSession {
  let state: DeviceState = initialDeviceState;
  let clearedRoles: readonly DeviceRole[] = [];
  const disconnectedIds = new Set<string>();
  let setupSaveFailed = false;
  try {
    const saved = options.store?.load();
    if (saved) {
      state = { ...state, selected: saved.selected };
      clearedRoles = saved.clearedRoles;
      for (const id of saved.disconnectedIds) disconnectedIds.add(id);
      for (const id of new Set(Object.values(saved.selected))) {
        if (id === null) continue;
        state = setConnected(state, id, false);
        const device = devices.find(candidate => candidate.id === id);
        if (device && !disconnectedIds.has(id)) {
          try {
            if (options.reconnect?.(device)) state = setConnected(state, id, true);
          } catch {
            // Permission denial or an unavailable device must not prevent other reconnects.
          }
        }
      }
      state = suggestRoles(state, devices, clearedRoles);
    }
  } catch {
    setupSaveFailed = true;
  }
  function persist(): void {
    try {
      options.store?.save({ selected: state.selected, clearedRoles, disconnectedIds: [...disconnectedIds] });
      setupSaveFailed = false;
    } catch {
      setupSaveFailed = true;
    }
  }
  let ride: RideSessionController | null = null;
  const listeners = new Set<() => void>();
  function notify(): void { for (const listener of listeners) listener(); }
  function snapshot(): PairingSnapshot {
    const trainer = devices.find(device => device.id === connectedSource(state, 'trainer', devices));
    return { ...state, setupSaveFailed, active: !!ride, ready: !!connectedSource(state, 'power', devices), limits: trainer?.limits ?? {},
      readings: selectedReadings(state, sample(), devices) };
  }
  function record(): void {
    ride?.recordSample({ observedAtMs: clock.nowMs(), ...selectedReadings(state, sample(), devices), plannedTargetW: null });
  }
  return {
    devices, snapshot,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    connect(device: DeviceDescriptor, connected: boolean): void {
      state = setConnected(state, device.id, connected);
      if (connected) {
        disconnectedIds.delete(device.id);
        state = suggestRoles(state, devices, clearedRoles);
      } else {
        disconnectedIds.add(device.id);
      }
      persist();
      record();
      notify();
    },
    assign(role: DeviceRole, device: DeviceDescriptor | null): void {
      const next = selectRole(state, role, device);
      if (next === state) return;
      state = next;
      clearedRoles = device ? clearedRoles.filter(value => value !== role) : [...new Set([...clearedRoles, role])];
      persist();
      record();
      notify();
    },
    start(): boolean {
      if (ride || !connectedSource(state, 'power', devices)) return false;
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
