import FitParser from 'fit-file-parser';

interface FitPosition {
  readonly latitudeDeg: number;
  readonly longitudeDeg: number;
}

interface FitRecord {
  readonly timestampMs: number | null;
  readonly position: FitPosition | null;
  readonly elevationM: number | null;
  readonly distanceM: number | null;
  readonly powerW: number | null;
  readonly speedMps: number | null;
  readonly cadenceRpm: number | null;
  readonly heartRateBpm: number | null;
}

interface FitTimerEvent {
  readonly timestampMs: number | null;
  readonly type: string | number | null;
}

interface FitActivity {
  readonly source: Blob;
  readonly records: readonly FitRecord[];
  readonly timerEvents: readonly FitTimerEvent[];
  readonly capabilities: {
    readonly validPower: boolean;
    readonly validCourseGeometry: boolean;
    readonly validElevation: boolean;
    readonly validTiming: boolean;
  };
}

type FitDecodeResult =
  | { readonly ok: true; readonly value: FitActivity }
  | { readonly ok: false; readonly error: { readonly code: 'file-read-failed' | 'invalid-fit' | 'no-activity-records' } };

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function timestampMs(value: unknown): number | null {
  return value instanceof Date ? finite(value.getTime()) : null;
}

function position(latitude: unknown, longitude: unknown): FitPosition | null {
  const latitudeDeg = finite(latitude);
  const longitudeDeg = finite(longitude);
  if (latitudeDeg === null || longitudeDeg === null || Math.abs(latitudeDeg) > 90 || Math.abs(longitudeDeg) > 180) {
    return null;
  }
  return { latitudeDeg, longitudeDeg };
}

function capabilities(records: readonly FitRecord[]): FitActivity['capabilities'] {
  const firstPosition = records.find(record => record.position !== null)?.position ?? null;
  const firstTimestamp = records[0]?.timestampMs ?? null;
  const lastTimestamp = records.at(-1)?.timestampMs ?? null;
  const ordered = records.every(({ timestampMs }, index) => {
    const previous = records[index - 1]?.timestampMs ?? null;
    return timestampMs !== null && (previous === null || timestampMs >= previous);
  });

  return {
    validPower: records.some(record => record.powerW !== null),
    validCourseGeometry: firstPosition !== null && records.some(({ position }) =>
      position !== null && (position.latitudeDeg !== firstPosition.latitudeDeg ||
        position.longitudeDeg !== firstPosition.longitudeDeg)),
    validElevation: records.some(record => record.elevationM !== null),
    validTiming: ordered && firstTimestamp !== lastTimestamp,
  };
}

export async function decodeFitActivity(source: Blob): Promise<FitDecodeResult> {
  let bytes: ArrayBuffer;
  try {
    bytes = await source.arrayBuffer();
  } catch {
    return { ok: false, error: { code: 'file-read-failed' } };
  }

  let decoded: Awaited<ReturnType<FitParser['parseAsync']>>;
  try {
    decoded = await new FitParser({ force: false, strict: true }).parseAsync(bytes);
  } catch {
    return { ok: false, error: { code: 'invalid-fit' } };
  }

  if (!decoded.records?.length) {
    return { ok: false, error: { code: 'no-activity-records' } };
  }

  const records = decoded.records.map((record): FitRecord => ({
    timestampMs: timestampMs(record.timestamp),
    position: position(record.position_lat, record.position_long),
    elevationM: finite(record.enhanced_altitude) ?? finite(record.altitude),
    distanceM: finite(record.distance),
    powerW: finite(record.power),
    speedMps: finite(record.enhanced_speed) ?? finite(record.speed),
    cadenceRpm: finite(record.cadence),
    heartRateBpm: finite(record.heart_rate),
  }));
  const timerEvents = (decoded.events ?? []).filter(event => event.event === 'timer').map((event): FitTimerEvent => ({
    timestampMs: timestampMs(event.timestamp),
    type: event.event_type ?? null,
  }));

  return { ok: true, value: { source, records, timerEvents, capabilities: capabilities(records) } };
}
