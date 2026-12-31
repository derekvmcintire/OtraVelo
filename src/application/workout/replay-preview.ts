import { maxReplayBlocks, withinWorkoutLimits } from '../../domain/workout/workout-limits';
import { calculatePowerMetrics } from '../../domain/power/power-metrics';
import type { PowerMetrics } from '../../domain/power/power-metrics';
import { scaleReplayBlocks } from '../../domain/workout/replay-blocks';
import type { ReplayBlock } from '../../domain/workout/replay-blocks';

export function previewReplayMetrics(
  blocks: readonly ReplayBlock[],
  ftpW: number | null,
  scalePct = 100,
): PowerMetrics {
  if (!withinWorkoutLimits(blocks, maxReplayBlocks)) throw new RangeError('Unsupported workout duration or block count');
  return calculatePowerMetrics(scaleReplayBlocks(blocks, scalePct).map(({ durationMs, targetW }) => ({
    durationMs,
    powerW: targetW,
  })), ftpW);
}
