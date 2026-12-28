import { calculatePowerMetrics } from '../../domain/power/power-metrics';
import type { PowerMetrics } from '../../domain/power/power-metrics';
import type { ReplayBlock } from '../../domain/workout/replay-blocks';

export function previewReplayMetrics(
  blocks: readonly ReplayBlock[],
  ftpW: number | null,
  scalePct = 100,
): PowerMetrics {
  if (!Number.isFinite(scalePct) || scalePct < 0) {
    throw new RangeError('Replay scale must be finite and non-negative');
  }

  return calculatePowerMetrics(blocks.map(({ durationMs, targetW }) => ({
    durationMs,
    powerW: targetW === null ? null : targetW * (scalePct / 100),
  })), ftpW);
}
