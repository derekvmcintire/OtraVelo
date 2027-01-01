import { withinReplayLimits } from './workout-limits';
import { maxPowerHoldMs } from '../power/power-trace';

const defaultBlockDurationMs = 30_000;

interface ReplayRecord {
  readonly distanceM?: number | null;
  readonly timestampMs: number | null;
  readonly powerW: number | null;
  readonly speedMps: number | null;
  readonly cadenceRpm: number | null;
}

export interface ReplaySource {
  readonly records: readonly ReplayRecord[];
  readonly timerEvents: readonly {
    readonly timestampMs: number | null;
    readonly type: string | number | null;
  }[];
}

export interface ReplaySelection {
  readonly startMs: number;
  readonly endMs: number;
  readonly averagingMs: number;
  readonly scalePct: number;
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

export function scaleRemainingBlocks(
  plan: readonly ReplayBlock[], current: readonly ReplayBlock[], elapsedMs: number, scalePct: number,
): ReplayBlock[] {
  const result: ReplayBlock[] = [];
  let endMs = 0;
  for (const block of current) {
    if (endMs >= elapsedMs) break;
    const durationMs = Math.min(block.durationMs, elapsedMs - endMs);
    result.push({ ...block, durationMs });
    endMs += durationMs;
  }
  // Start again from the original targets so repeated changes never compound.
  endMs = 0;
  for (const block of scaleReplayBlocks(plan, scalePct)) {
    const startMs = endMs;
    endMs += block.durationMs;
    if (endMs > elapsedMs) {
      result.push(startMs >= elapsedMs ? block : { ...block, durationMs: endMs - elapsedMs });
    }
  }
  return result;
}

type ReplayResult =
  | { readonly ok: true; readonly value: readonly ReplayBlock[] }
  | { readonly ok: false; readonly error: { readonly code: 'invalid-replay-timing' | 'invalid-block-duration' | 'workout-too-large' } };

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
  window?: { readonly startMs: number; readonly endMs: number },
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

  const startWindow = firstTimestampMs + (window?.startMs ?? 0);
  const endWindow = firstTimestampMs + (window?.endMs ?? lastTimestampMs - firstTimestampMs);
  if (!Number.isSafeInteger(startWindow) || !Number.isSafeInteger(endWindow)
    || startWindow < firstTimestampMs || endWindow > lastTimestampMs || startWindow >= endWindow) {
    return { ok: false, error: { code: 'invalid-replay-timing' } };
  }

  if (!withinReplayLimits(endWindow - startWindow, blockDurationMs)) {
    return { ok: false, error: { code: 'workout-too-large' } };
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
      const start = Math.max(startWindow, offsetMs);
      const end = Math.min(endWindow, untilMs);
      if (!running || start >= end) return;
      const freshMs = Math.max(0, Math.min(end, freshUntilMs) - start);
      if (!stopped) addTime(freshMs, powerW);
      addTime(end - start - freshMs, null);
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

/** Resolve one workout interval using active workout time; boundaries belong to the next interval. */
export function workoutIntervalAt(blocks: readonly ReplayBlock[], elapsedMs: number): {
  readonly targetW: number | null; readonly remainingMs: number; readonly next: ReplayBlock | null;
} | null {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return null;
  let endMs = 0;
  for (const [index, block] of blocks.entries()) {
    endMs += block.durationMs;
    if (elapsedMs < endMs) return { targetW: block.targetW, remainingMs: endMs - elapsedMs, next: blocks[index + 1] ?? null };
  }
  return null;
}

/** Saved window blocks already include their scale. Only legacy blocks are a baseline. */
export function savedReplayTargets(saved: { blocks: readonly ReplayBlock[]; selection?: ReplaySelection },
  original: readonly ReplayBlock[] | undefined, scalePct: number): readonly ReplayBlock[] | null {
  if (!saved.selection) return scaleReplayBlocks(saved.blocks, scalePct);
  if (scalePct === saved.selection.scalePct) return saved.blocks;
  return original ? scaleReplayBlocks(original, scalePct) : null;
}
