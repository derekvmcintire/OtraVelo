import { maxIntervalMs } from '../domain/workout/workout-limits';

export function validAverageSeconds(seconds: number): boolean {
  return seconds >= 30 && seconds <= maxIntervalMs / 1000 && seconds % 30 === 0;
}

export function initialAverageSeconds(savedMs: number): number {
  const seconds = savedMs / 1000;
  return validAverageSeconds(seconds) ? seconds : 30;
}
