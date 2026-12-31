import type { ReactElement } from 'react';
import { dashboardTickMs, supportsWorkoutTiming } from '../application/ride/ride-dashboards';
import type { ReplayBlock } from '../domain/workout/replay-blocks';

export function WorkoutStart({ blocks, children }: {
  blocks: readonly ReplayBlock[]; children: ReactElement;
}): ReactElement {
  if (supportsWorkoutTiming(blocks)) return children;
  return <p role="alert">Each interval must last at least {dashboardTickMs / 1000} seconds to ride.
    Lengthen short intervals or adjust the replay window and averaging time, including the final block.</p>;
}
