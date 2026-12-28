import { maxPowerHoldMs } from '../power/power-trace';

const defaultBlockDurationMs = 30_000;

interface ReplayRecord {
  readonly timestampMs: number | null;
  readonly powerW: number | null;
  readonly speedMps: number | null;
  readonly cadenceRpm: number | null;
}

interface ReplaySource {
  readonly records: readonly ReplayRecord[];
  readonly timerEvents: readonly {
    readonly timestampMs: number | null;
    readonly type: string | number | null;
  }[];
}

export interface ReplayBlock {
  readonly durationMs: number;
  readonly targetW: number | null;
}

export function scaleReplayBlocks(blocks: readonly ReplayBlock[], scalePct: number): ReplayBlock[] {
  if (!Number.isFinite(scalePct) || scalePct < 0) {
    throw new RangeError('Replay scale must be finite and non-negative');
  }

  const factor = scalePct / 100;
  return blocks.map(({ durationMs, targetW }) => ({
    durationMs,
    targetW: targetW === null ? null : targetW * factor,
  }));
}

type ReplayResult =
  | { readonly ok: true; readonly value: readonly ReplayBlock[] }
  | { readonly ok: false; readonly error: { readonly code: 'invalid-replay-timing' | 'invalid-block-duration' } };

function timerRunning(type: string | number | null): boolean | null {
  switch (type) {
    case 'start':
    case 0:
      return true;
    case 'stop':
    case 'stop_all':
    case 'stop_disable':
    case 'stop_disable_all':
    case 1:
    case 4:
    case 8:
    case 9:
      return false;
    default:
      return null;
  }
}

function validTimestamp(timestampMs: number | null): timestampMs is number {
  return timestampMs !== null && Number.isSafeInteger(timestampMs);
}

export function generateReplayBlocks(
  source: ReplaySource,
  blockDurationMs = defaultBlockDurationMs,
): ReplayResult {
  if (!Number.isSafeInteger(blockDurationMs) || blockDurationMs < 1) {
    return { ok: false, error: { code: 'invalid-block-duration' } };
  }

  const { records } = source;
  const firstTimestampMs = records[0]?.timestampMs ?? null;
  const lastTimestampMs = records.at(-1)?.timestampMs ?? null;
  if (!validTimestamp(firstTimestampMs) || !validTimestamp(lastTimestampMs)
    || lastTimestampMs <= firstTimestampMs
    || !Number.isSafeInteger(lastTimestampMs - firstTimestampMs)) {
    return { ok: false, error: { code: 'invalid-replay-timing' } };
  }

  const timerEvents = source.timerEvents.flatMap(({ type, timestampMs }) => {
    const running = timerRunning(type);
    return validTimestamp(timestampMs) && running !== null ? [{ timestampMs, running }] : [];
  }).sort((left, right) => left.timestampMs - right.timestampMs);
  let running = timerEvents[0]?.running !== true;
  let eventIndex = 0;
  const blocks: ReplayBlock[] = [];
  let durationMs = 0;
  let knownDurationMs = 0;
  let energyWms = 0;

  function finishBlock(): void {
    blocks.push({ durationMs, targetW: knownDurationMs === 0 ? null : energyWms / knownDurationMs });
    durationMs = 0;
    knownDurationMs = 0;
    energyWms = 0;
  }

  function addTime(spanMs: number, powerW: number | null): void {
    while (spanMs > 0) {
      const addedMs = Math.min(spanMs, blockDurationMs - durationMs);
      durationMs += addedMs;
      if (powerW !== null) {
        knownDurationMs += addedMs;
        energyWms += powerW * addedMs;
      }
      spanMs -= addedMs;
      if (durationMs === blockDurationMs) finishBlock();
    }
  }

  for (let index = 0; index < records.length - 1; index++) {
    const record = records[index];
    const startMs = record.timestampMs;
    const endMs = records[index + 1].timestampMs;
    if (!validTimestamp(startMs) || !validTimestamp(endMs) || endMs < startMs) {
      return { ok: false, error: { code: 'invalid-replay-timing' } };
    }
    if (startMs === endMs) continue;

    let event = timerEvents[eventIndex];
    while (event && event.timestampMs <= startMs) {
      running = event.running;
      event = timerEvents[++eventIndex];
    }

    let offsetMs = startMs;
    const freshUntilMs = startMs + Math.min(maxPowerHoldMs, endMs - startMs);
    let stopped = record.speedMps === 0 && (record.cadenceRpm ?? 0) <= 0
      && (record.powerW ?? 0) <= 0;
    let powerW = record.powerW !== null && Number.isFinite(record.powerW) && record.powerW >= 0
      ? record.powerW : null;

    function addActiveTime(untilMs: number): void {
      if (!running) return;
      const freshMs = Math.max(0, Math.min(untilMs, freshUntilMs) - offsetMs);
      if (!stopped) addTime(freshMs, powerW);
      addTime(untilMs - offsetMs - freshMs, null);
    }

    while (event && event.timestampMs < endMs) {
      addActiveTime(event.timestampMs);
      offsetMs = event.timestampMs;
      if (running !== event.running) {
        powerW = null;
        stopped = false;
      }
      running = event.running;
      event = timerEvents[++eventIndex];
    }
    addActiveTime(endMs);
  }

  if (durationMs > 0) finishBlock();
  return { ok: true, value: blocks };
}
