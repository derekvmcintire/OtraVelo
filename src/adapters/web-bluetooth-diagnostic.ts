import type { BluetoothDiagnostic, BluetoothDiagnosticReport } from '../application/ports/bluetooth-diagnostic';

interface ReadOnlyGatt {
  readonly connected: boolean;
  connect(): Promise<ReadOnlyGatt>;
  disconnect(): void;
  getPrimaryServices(): Promise<readonly { uuid: string }[]>;
}

interface BluetoothChooser {
  requestDevice(options: { acceptAllDevices: true; optionalServices: number[] }): Promise<
    Pick<EventTarget, 'addEventListener'> & { name?: string; gatt?: ReadOnlyGatt }
  >;
}

const cyclingServices = [
  { id: 0x1826, name: 'Fitness Machine' },
  { id: 0x1818, name: 'Cycling Power' },
  { id: 0x1816, name: 'Cycling Speed and Cadence' },
  { id: 0x180d, name: 'Heart Rate' },
  { id: 0x180a, name: 'Device Information' },
  { id: 0x180f, name: 'Battery' },
].map(({ id, name }) => ({
  id,
  name,
  uuid: `0000${id.toString(16)}-0000-1000-8000-00805f9b34fb`,
}));

export function createBluetoothDiagnostic(
  bluetooth: BluetoothChooser | null =
    (globalThis.navigator as (Navigator & { bluetooth?: BluetoothChooser }) | undefined)?.bluetooth ?? null,
): BluetoothDiagnostic {
  return {
    supported: bluetooth !== null,
    async inspect(signal, report) {
      if (!bluetooth || signal.aborted) return;

      let snapshot: BluetoothDiagnosticReport = {
        access: 'requesting',
        connection: 'disconnected',
        deviceName: null,
        services: null,
        issue: null,
      };
      report(snapshot);
      function update(change: Partial<BluetoothDiagnosticReport>): void {
        if (signal.aborted) return;
        snapshot = { ...snapshot, ...change };
        report(snapshot);
      }

      let device: Awaited<ReturnType<BluetoothChooser['requestDevice']>>;
      try {
        device = await bluetooth.requestDevice({
          acceptAllDevices: true,
          optionalServices: cyclingServices.map(service => service.id),
        });
      } catch (error) {
        const name = error instanceof DOMException ? error.name : undefined;
        if (name === 'NotFoundError') update({ access: 'no-selection' });
        else if (name === 'SecurityError' || name === 'NotAllowedError') update({ access: 'denied' });
        else update({ access: 'unknown', issue: 'selection-failed' });
        return;
      }
      if (signal.aborted) return;

      const gatt = device.gatt;
      update({ access: 'granted', deviceName: device.name ?? 'Unnamed Bluetooth device' });
      if (!gatt) {
        update({ issue: 'connection-failed' });
        return;
      }

      function connectionLost(): void {
        update({ connection: 'disconnected', issue: 'connection-lost' });
      }
      signal.addEventListener('abort', () => {
        if (gatt.connected) gatt.disconnect();
      }, { once: true });
      device.addEventListener('gattserverdisconnected', connectionLost, { signal });
      update({ connection: 'connecting' });
      try {
        await gatt.connect();
      } catch {
        update({ connection: 'disconnected', issue: 'connection-failed' });
        return;
      }
      if (signal.aborted) {
        if (gatt.connected) gatt.disconnect();
        return;
      }
      if (!gatt.connected) {
        connectionLost();
        return;
      }
      update({ connection: 'connected' });

      try {
        const discovered = await gatt.getPrimaryServices();
        if (!gatt.connected) return;
        const uuids = new Set(discovered.map(service => service.uuid));
        update({ services: cyclingServices.filter(service => uuids.has(service.uuid)) });
      } catch (error) {
        if (!gatt.connected) return;
        if (error instanceof DOMException && error.name === 'NotFoundError') update({ services: [] });
        else update({ issue: 'discovery-failed' });
      }
    },
  };
}
