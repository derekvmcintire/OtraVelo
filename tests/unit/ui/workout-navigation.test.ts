import { expect, it } from 'vitest';
import { workoutLink } from '../../../src/ui/workout-navigation';
it('keeps an encoded course across browsing, preparation and back navigation', () => {
  const course = encodeURIComponent('route/one #2');
  expect(workoutLink('', false, course)).toBe('#workouts///' + course);
  expect(workoutLink('workout/2', false, course)).toBe('#workouts/workout%2F2//' + course);
  expect(workoutLink('workout/2', true, course)).toBe('#workouts/workout%2F2/prepare/' + course);
  expect(workoutLink()).toBe('#workouts');
});
