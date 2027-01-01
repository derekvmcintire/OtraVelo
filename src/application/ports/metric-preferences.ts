export const rideMetrics = ['power', 'distance', 'speed', 'cadence', 'heart', 'grade', 'elevation', 'relativePower'] as const;
export const workoutMetrics = ['target', 'remaining', 'next'] as const;
export const lapMetrics = ['lapTime', 'lapPower'] as const;
export const metricLimit = 10;
export type Metric = typeof rideMetrics[number] | typeof workoutMetrics[number] | typeof lapMetrics[number];

export interface MetricPreferences {
  load(workout: boolean): readonly Metric[] | null;
  save(workout: boolean, metrics: readonly Metric[]): void;
}
