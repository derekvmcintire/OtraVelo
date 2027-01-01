import { validIntervals, type WorkoutInterval } from '../domain/workout/custom-intervals';

export function appendCopy(rows: readonly WorkoutInterval[], index: number): WorkoutInterval[] | null {
  const next = [...rows, { ...rows[index] }];
  return validIntervals(next) ? next : null;
}

export function moveInterval(rows: readonly WorkoutInterval[], from: number, to: number): WorkoutInterval[] {
  const next = [...rows];
  const [row] = next.splice(from, 1);
  next.splice(to, 0, row);
  return next;
}
