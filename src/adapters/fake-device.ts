import type { Clock } from '../application/ports/clock';
import type { TrainerReply, TrainerTarget } from '../application/ports/trainer-control';

export type DeviceObservation =
  | { readonly type: 'power'; readonly atMs: number; readonly powerW: number | null }
  | { readonly type: 'disconnected'; readonly atMs: number };

export type FakeDeviceEvent = DeviceObservation | TrainerReply;

export interface FakeDeviceScript {
  readonly observations: readonly DeviceObservation[];
  /** Consumed in command submission order. Delays are relative to submission. */
  readonly commandReplies: readonly {
    readonly delayMs: number;
    readonly expectedTarget?: TrainerTarget;
    readonly outcome: TrainerReply['outcome'];
  }[];
}

export interface FakeDevice {
  sendCommand(commandId: string, target?: TrainerTarget): void;
  drainEvents(): FakeDeviceEvent[];
}

export function createFakeDevice(clock: Clock, script: FakeDeviceScript): FakeDevice {
  const pending: FakeDeviceEvent[] = script.observations.map(observation => {
    if (observation.atMs < 0 || !Number.isFinite(observation.atMs)) {
      throw new RangeError('Scripted observation time must be finite and non-negative');
    }
    return { ...observation };
  });
  const commandReplies = script.commandReplies.map(reply => ({ ...reply }));
  const byTime = (left: FakeDeviceEvent, right: FakeDeviceEvent): number => left.atMs - right.atMs;
  // Stable sorting preserves script order for observations at the same time.
  pending.sort(byTime);
  let nextReply = 0;

  return {
    sendCommand(commandId, target) {
      const reply = commandReplies[nextReply];
      if (!reply) {
        throw new RangeError('Unexpected simulated command. No scripted reply remains.');
      }
      if (reply.expectedTarget && (!target || Object.entries(reply.expectedTarget).some(
        ([key, expected]) => Reflect.get(target, key) !== expected,
      ))) {
        throw new RangeError('Unexpected simulated trainer target');
      }
      const atMs = clock.nowMs() + reply.delayMs;
      if (reply.delayMs < 0 || !Number.isFinite(atMs)) {
        throw new RangeError('Scripted command delay must be non-negative and produce a finite timestamp');
      }

      nextReply++;
      const event = { type: 'command-reply', atMs, commandId } as const;
      pending.push(reply.outcome === 'acknowledged'
        ? { ...event, outcome: 'acknowledged' }
        : { ...event, outcome: 'rejected', error: { code: 'command-rejected' } });
      pending.sort(byTime);
    },
    drainEvents() {
      const nowMs = clock.nowMs();
      let dueCount = 0;
      while (dueCount < pending.length && pending[dueCount].atMs <= nowMs) {
        dueCount++;
      }
      return pending.splice(0, dueCount);
    },
  };
}
