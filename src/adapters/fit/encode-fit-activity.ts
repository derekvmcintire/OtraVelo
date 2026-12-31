import { FitBaseType, FitEncoder } from 'fit-file-parser/encoder';
import type { FitEncoderField } from 'fit-file-parser/encoder';
import { recordedDistanceM, type RecordedActivity } from '../../application/ports/recorded-activity';

type FitEncodeResult =
  | { readonly ok: true; readonly value: Blob }
  | { readonly ok: false; readonly error: { readonly code: 'no-activity-records' | 'invalid-activity-timing' } };

const cycling = 2;
const virtualActivity = 58;
const stop = 1;
const stopAll = 4;
const invalidUint32 = 0xffffffff;

function enumeration(number: number, value: number): FitEncoderField {
  return { number, value, baseType: FitBaseType.Enum, size: 1 };
}

function uint16(number: number, value: number): FitEncoderField {
  return { number, value, baseType: FitBaseType.Uint16, size: 2 };
}

function uint32(number: number, value: number): FitEncoderField {
  return { number, value, baseType: FitBaseType.Uint32, size: 4 };
}

function reading(value: number | null, invalid: number): number {
  if (value === null || value < 0) return invalid;
  const rounded = Math.round(value);
  return Number.isFinite(rounded) && rounded < invalid ? rounded : invalid;
}

function uint8Reading(number: number, value: number | null): FitEncoderField {
  return { number, value: reading(value, 0xff), baseType: FitBaseType.Uint8, size: 1 };
}

function semicircles(number: number, degrees: number | undefined): FitEncoderField {
  const raw = Math.round((degrees ?? 0) * (2 ** 31 / 180));
  const value = degrees === undefined ? 0x7fffffff
    : raw === 2 ** 31 ? -(2 ** 31) : Math.min(raw, 0x7ffffffe);
  return { number, value, baseType: FitBaseType.Sint32, size: 4 };
}

export function encodeFitActivity(activity: RecordedActivity): FitEncodeResult {
  const { samples, timerEvents } = activity;
  if (samples.length === 0) return { ok: false, error: { code: 'no-activity-records' } };

  function timestampAt(wallOffsetMs: number): number {
    const timestamp = FitEncoder.toFitTimestamp(new Date(activity.startedAtUtcMs + wallOffsetMs));
    // FIT reserves lower date_time values for relative times and the maximum for missing data.
    if (timestamp < 0x10000000 || timestamp === invalidUint32) throw new RangeError('Invalid absolute FIT timestamp');
    return timestamp;
  }

  const elapsedMs = Math.round(activity.endedAtMs - activity.startedAtMs);
  const timerMs = Math.round(activity.activeDurationMs);
  if (!(timerMs >= 0 && elapsedMs >= timerMs && elapsedMs < invalidUint32)) {
    return { ok: false, error: { code: 'invalid-activity-timing' } };
  }

  const encoder = new FitEncoder();
  try {
    const startTimestamp = timestampAt(0);
    const endTimestamp = timestampAt(activity.endedAtMs - activity.startedAtMs);
    // File ID. Use the FIT development manufacturer ID.
    encoder.writeMessage(0, [enumeration(0, 4), uint16(1, 255), uint16(2, 0), uint32(4, startTimestamp)], 0);

    let lastDistanceM: number | null = null;
    let sampleIndex = 0;
    for (const event of timerEvents) {
      for (const sample of samples.slice(sampleIndex, event.sampleCount)) {
        const position = sample.routePosition;
        const distanceM = recordedDistanceM(sample);
        lastDistanceM = distanceM ?? lastDistanceM;
        encoder.writeMessage(20, [
          semicircles(0, position?.latitudeDeg), semicircles(1, position?.longitudeDeg),
          uint16(2, reading(position?.elevationM == null ? null : (position.elevationM + 500) * 5, 0xffff)),
          uint32(5, reading(distanceM === null ? null : distanceM * 100, invalidUint32)),
          uint32(253, timestampAt(sample.wallOffsetMs)),
          uint8Reading(3, sample.heartRateBpm),
          uint8Reading(4, sample.cadenceRpm),
          uint16(7, reading(sample.selectedPowerW, 0xffff)),
        ], 1);
      }
      sampleIndex = event.sampleCount;
      encoder.writeMessage(21, [
        uint32(253, timestampAt(event.wallOffsetMs)),
        enumeration(0, 0), // timer
        enumeration(1, event.type === 'start' ? 0 : stopAll),
      ], 2);
    }

    // FIT stores summary durations in seconds scaled by 1000.
    const summaryTimes = [uint32(253, endTimestamp), uint32(2, startTimestamp),
      uint32(7, elapsedMs), uint32(8, timerMs)];
    if (lastDistanceM !== null) summaryTimes.push(uint32(9, reading(lastDistanceM * 100, invalidUint32)));
    encoder.writeMessage(19, [
      ...summaryTimes, uint16(254, 0), enumeration(0, 9), enumeration(1, stop),
      enumeration(25, cycling), enumeration(39, virtualActivity),
    ], 3);
    encoder.writeMessage(18, [
      ...summaryTimes, uint16(254, 0), enumeration(0, 8), enumeration(1, stop),
      enumeration(5, cycling), enumeration(6, virtualActivity), uint16(25, 0), uint16(26, 1),
    ], 4);
    // Activity. The local timestamp uses UTC because the recording has no time-zone offset.
    encoder.writeMessage(34, [
      uint32(253, endTimestamp), uint32(0, timerMs), uint16(1, 1),
      enumeration(2, 0), enumeration(3, 26), enumeration(4, stop), uint32(5, endTimestamp),
    ], 5);
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) {
      return { ok: false, error: { code: 'invalid-activity-timing' } };
    }
    throw error;
  }

  return { ok: true, value: new Blob([Uint8Array.from(encoder.close())], { type: 'application/vnd.ant.fit' }) };
}
