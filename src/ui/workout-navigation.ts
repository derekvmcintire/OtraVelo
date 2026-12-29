/** courseKey is the already URL-encoded route ID from a route link. */
export function workoutLink(id = '', preparing = false, courseKey?: string): string {
  if (!id && !courseKey) return '#workouts';
  const base = '#workouts/' + encodeURIComponent(id);
  if (courseKey) return base + '/' + (preparing ? 'prepare' : '') + '/' + courseKey;
  return preparing ? base + '/prepare' : base;
}
