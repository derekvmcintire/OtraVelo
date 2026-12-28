import { expect, it } from 'vitest';
import { createFakeDevice } from '../../../src/adapters/fake-device';
import type { FakeDeviceEvent, FakeDeviceScript } from '../../../src/adapters/fake-device';
import { createManualClock } from '../../../src/adapters/manual-clock';

it('replays power, command replies and disconnects at deterministic times', () => {
  const script: FakeDeviceScript = {
    observations: [
      { type: 'disconnected', atMs: 12 },
      { type: 'power', atMs: 0, powerW: 185 },
      { type: 'power', atMs: 7, powerW: 0 },
    ],
    commandReplies: [
      { outcome: 'acknowledged', delayMs: 5 },
      { outcome: 'rejected', delayMs: 0 },
    ],
  };

  function replay(): FakeDeviceEvent[][] {
    const clock = createManualClock();
    const device = createFakeDevice(clock, script);
    const initial = device.drainEvents();
    clock.advanceBy(2);
    device.sendCommand('first');
    clock.advanceBy(4);
    const beforeReply = device.drainEvents();
    clock.advanceBy(1);
    const atReply = device.drainEvents();
    device.sendCommand('second');
    clock.advanceBy(8);
    return [initial, beforeReply, atReply, device.drainEvents(), device.drainEvents()];
  }

  const first = replay();
  expect(first).toEqual([
    [{ type: 'power', atMs: 0, powerW: 185 }],
    [],
    [
      { type: 'power', atMs: 7, powerW: 0 },
      { type: 'command-reply', atMs: 7, commandId: 'first', outcome: 'acknowledged' },
    ],
    [
      {
        type: 'command-reply', atMs: 7, commandId: 'second',
        outcome: 'rejected', error: { code: 'command-rejected' },
      },
      { type: 'disconnected', atMs: 12 },
    ],
    [],
  ]);
  expect(replay()).toEqual(first);
}, 1000);

it('fails immediately on an unscripted command', () => {
  const device = createFakeDevice(createManualClock(), { observations: [], commandReplies: [] });
  expect(() => device.sendCommand('unexpected')).toThrow(RangeError);
  expect(device.drainEvents()).toEqual([]);
}, 1000);

it('rejects an invalid observation timestamp before replay', () => {
  const script: FakeDeviceScript = {
    observations: [{ type: 'disconnected', atMs: NaN }],
    commandReplies: [],
  };
  expect(() => createFakeDevice(createManualClock(), script)).toThrow(RangeError);
}, 1000);
