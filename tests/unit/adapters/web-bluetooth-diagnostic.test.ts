import { expect, it, vi } from 'vitest';
import { createBluetoothDiagnostic } from '../../../src/adapters/web-bluetooth-diagnostic';
import type { BluetoothDiagnosticReport } from '../../../src/application/ports/bluetooth-diagnostic';

const fitnessMachineUuid = '00001826-0000-1000-8000-00805f9b34fb';

function fakeTrainer() {
  const writeValue = vi.fn();
  const writeValueWithResponse = vi.fn();
  const writeValueWithoutResponse = vi.fn();
  const getCharacteristic = vi.fn(() => ({ writeValue, writeValueWithResponse, writeValueWithoutResponse }));
  const device = Object.assign(new EventTarget(), {
    name: 'Synthetic trainer',
    gatt: {
      connected: false,
      connect: vi.fn(async () => {
        device.gatt.connected = true;
        return device.gatt;
      }),
      disconnect: vi.fn(() => {
        device.gatt.connected = false;
        device.dispatchEvent(new Event('gattserverdisconnected'));
      }),
      getPrimaryServices: vi.fn(async () => [{ uuid: fitnessMachineUuid, getCharacteristic }]),
    },
  });
  const requestDevice = vi.fn(async () => device);
  return { device, requestDevice, getCharacteristic, writeValue, writeValueWithResponse, writeValueWithoutResponse };
}

it('opens the chooser only on inspection and discovers services without trainer-control writes', async () => {
  const trainer = fakeTrainer();
  const controller = new AbortController();
  const report = vi.fn<(snapshot: BluetoothDiagnosticReport) => void>();
  const diagnostic = createBluetoothDiagnostic(trainer);

  expect(trainer.requestDevice).not.toHaveBeenCalled();
  await diagnostic.inspect(controller.signal, report);

  expect(trainer.requestDevice).toHaveBeenCalledExactlyOnceWith({
    acceptAllDevices: true,
    optionalServices: expect.arrayContaining([0x1826, 0x1818, 0x1816, 0x180d]),
  });
  expect(trainer.device.gatt.connect).toHaveBeenCalledOnce();
  expect(trainer.device.gatt.getPrimaryServices).toHaveBeenCalledOnce();
  expect(report.mock.calls.map(([snapshot]) => snapshot.connection)).toContain('connecting');
  expect(report).toHaveBeenLastCalledWith(expect.objectContaining({
    access: 'granted',
    connection: 'connected',
    deviceName: 'Synthetic trainer',
    services: [expect.objectContaining({ name: 'Fitness Machine', uuid: fitnessMachineUuid })],
  }));

  controller.abort();
  expect(trainer.device.gatt.disconnect).toHaveBeenCalledOnce();
  expect(trainer.getCharacteristic).not.toHaveBeenCalled();
  expect(trainer.writeValue).not.toHaveBeenCalled();
  expect(trainer.writeValueWithResponse).not.toHaveBeenCalled();
  expect(trainer.writeValueWithoutResponse).not.toHaveBeenCalled();
});

it.each([
  ['NotFoundError', 'no-selection'],
  ['SecurityError', 'denied'],
  ['NotAllowedError', 'denied'],
])('reports %s without connecting or discovering services', async (name, access) => {
  const trainer = fakeTrainer();
  trainer.requestDevice.mockRejectedValueOnce(new DOMException('', name));
  const report = vi.fn();
  await createBluetoothDiagnostic(trainer).inspect(new AbortController().signal, report);

  expect(report).toHaveBeenLastCalledWith(expect.objectContaining({
    access,
    connection: 'disconnected',
    deviceName: null,
    services: null,
  }));
  expect(trainer.device.gatt.connect).not.toHaveBeenCalled();
  expect(trainer.device.gatt.getPrimaryServices).not.toHaveBeenCalled();
});

it('keeps granted device access visible after a failed connection', async () => {
  const trainer = fakeTrainer();
  trainer.device.gatt.connect.mockRejectedValueOnce(new DOMException('', 'NetworkError'));
  const report = vi.fn();
  await createBluetoothDiagnostic(trainer).inspect(new AbortController().signal, report);

  expect(report).toHaveBeenLastCalledWith(expect.objectContaining({
    access: 'granted',
    connection: 'disconnected',
    issue: 'connection-failed',
  }));
  expect(trainer.device.gatt.getPrimaryServices).not.toHaveBeenCalled();
});

it('reports no supported services and reflects a subsequent device disconnect', async () => {
  const trainer = fakeTrainer();
  trainer.device.gatt.getPrimaryServices.mockRejectedValueOnce(new DOMException('', 'NotFoundError'));
  const report = vi.fn();
  await createBluetoothDiagnostic(trainer).inspect(new AbortController().signal, report);
  expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ connection: 'connected', services: [] }));

  trainer.device.gatt.disconnect();
  expect(report).toHaveBeenLastCalledWith(expect.objectContaining({
    connection: 'disconnected',
    services: [],
    issue: 'connection-lost',
  }));
  expect(trainer.requestDevice).toHaveBeenCalledOnce();
});
