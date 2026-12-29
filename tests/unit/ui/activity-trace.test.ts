import { expect, it } from 'vitest';
import type { RecordedRideSample } from '../../../src/application/ports/recorded-activity';
import { activityTrace } from '../../../src/ui/activity-trace';

function sample(time: number, watts: number | null, wallOffsetMs = time): RecordedRideSample {
  return { observedAtMs: time, activeOffsetMs: time, wallOffsetMs, selectedPowerW: watts, plannedTargetW: watts, cadenceRpm: null, heartRateBpm: null };
}
const scale = { min: 0, max: 200 };
it('draws targets as steps and actual power as a line, retaining 0 W', () => {
  const samples = [sample(0, 200), sample(1000, 0), sample(2000, 100)];
  expect(activityTrace(samples, 2000, s => s.plannedTargetW, scale, true).path).toBe('M0 0 H330V100 H660V50');
  expect(activityTrace(samples, 2000, s => s.selectedPowerW, scale, false).path).toBe('M0 0 L330 100 L660 50');
});
it('breaks paths at missing samples, stale readings and time excluded by a pause', () => {
  const samples = [sample(0, 200), sample(500, null), sample(1000, 0), sample(2000, 100, 3000), sample(60_000, 200, 61_000)];
  const trace = activityTrace(samples, 60_000, s => s.selectedPowerW, scale, false);
  expect(trace.path).not.toContain('L');
  expect(trace.isolated).toHaveLength(4);
});
