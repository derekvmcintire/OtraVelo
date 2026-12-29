import { roles } from '../../application/ports/device-pairing';
import type { DeviceRole, DeviceSetup, DeviceSetupStore } from '../../application/ports/device-pairing';

const key = 'otravelo.device-setup.v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRole(value: unknown): value is DeviceRole {
  return roles.some(role => role === value);
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function parseSetup(raw: string): DeviceSetup | null {
  const value: unknown = JSON.parse(raw);
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.selected)) return null;
  const selected = { power: null, trainer: null, heartRate: null, cadence: null } as Record<DeviceRole, string | null>;
  for (const role of roles) {
    const id = value.selected[role];
    if (id !== null && !isId(id)) return null;
    selected[role] = id;
  }
  if (!Array.isArray(value.clearedRoles) || !value.clearedRoles.every(isRole)
    || !Array.isArray(value.disconnectedIds) || !value.disconnectedIds.every(isId)) return null;
  return { selected, clearedRoles: value.clearedRoles, disconnectedIds: value.disconnectedIds };
}

export function createDeviceSetupStore(storage: () => Pick<Storage, 'getItem' | 'setItem'>): DeviceSetupStore {
  return {
    load() {
      const raw = storage().getItem(key);
      return raw === null ? null : parseSetup(raw);
    },
    save(setup) {
      storage().setItem(key, JSON.stringify({ version: 1, ...setup }));
    },
  };
}
