import { lapMetrics, metricLimit, rideMetrics, workoutMetrics } from '../../application/ports/metric-preferences';
import type { Metric, MetricPreferences } from '../../application/ports/metric-preferences';

export function createMetricPreferences(storage: () => Pick<Storage, 'getItem' | 'setItem'>): MetricPreferences {
  const memory = new Map<boolean, readonly Metric[]>();
  const key = (workout: boolean) => 'otravelo.metrics.v1.' + (workout ? 'workout' : 'free');
  return {
    load(workout) {
      const cached = memory.get(workout);
      if (cached) return cached;
      try {
        const data: unknown = JSON.parse(storage().getItem(key(workout)) ?? 'null');
        const allowed = [...rideMetrics, ...lapMetrics, ...(workout ? workoutMetrics : [])];
        if (Array.isArray(data) && data.length <= metricLimit && new Set(data).size === data.length
          && data.every(id => allowed.includes(id))) return data;
      } catch { /* Invalid or unavailable storage uses the default layout. */ }
      return null;
    },
    save(workout, metrics) {
      memory.set(workout, metrics);
      try { storage().setItem(key(workout), JSON.stringify(metrics)); }
      catch { /* Keep the selection for this page session. */ }
    },
  };
}
