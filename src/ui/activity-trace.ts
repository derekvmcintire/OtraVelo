import type { RecordedRideSample } from '../application/ports/recorded-activity';
import { maxPowerHoldMs } from '../domain/power/power-trace';

export interface TracePoint { readonly x: number; readonly y: number }

/** Use active-time coordinates and never bridge unavailable or stale observations. */
export function activityTrace(samples: readonly RecordedRideSample[], durationMs: number,
  read: (sample: RecordedRideSample) => number | null, scale: { min: number; max: number },
  stepped: boolean): { path: string; isolated: readonly TracePoint[] } {
  const paths: string[] = [];
  const isolated: TracePoint[] = [];
  let previous: { sample: RecordedRideSample; point: TracePoint; connected: boolean } | null = null;
  const finish = () => {
    if (previous && !previous.connected) isolated.push(previous.point);
    previous = null;
  };
  for (const sample of samples) {
    const value = read(sample);
    if (value === null || !Number.isFinite(value)) { finish(); continue; }
    const point = {
      x: 660 * sample.activeOffsetMs / Math.max(1, durationMs),
      y: 100 - 100 * (value - scale.min) / Math.max(1, scale.max - scale.min),
    };
    if (previous && (sample.wallOffsetMs - previous.sample.wallOffsetMs > maxPowerHoldMs
      || Math.abs((sample.wallOffsetMs - previous.sample.wallOffsetMs) - (sample.activeOffsetMs - previous.sample.activeOffsetMs)) > 1)) finish();
    const connected: boolean = previous !== null;
    paths.push(connected ? (stepped ? 'H' + point.x + 'V' + point.y : 'L' + point.x + ' ' + point.y)
      : 'M' + point.x + ' ' + point.y);
    previous = { sample, point, connected };
  }
  finish();
  return { path: paths.join(' '), isolated };
}
