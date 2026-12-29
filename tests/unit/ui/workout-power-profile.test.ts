import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { WorkoutPowerProfile } from '../../../src/ui/WorkoutPowerProfile';

it('uses proportional duration and distinct zero and unavailable power marks', () => {
  const markup = renderToStaticMarkup(createElement(WorkoutPowerProfile, { blocks: [
    { durationMs: 1000, targetW: 200 }, { durationMs: 2000, targetW: 0 }, { durationMs: 1000, targetW: null },
  ] }));
  expect(markup).toContain('width="150"');
  expect(markup).toContain('x1="150" x2="450"');
  expect(markup).toContain('Power unavailable');
  expect(markup).toContain('fill="url(#');
  expect(markup).toContain('2 s · 0 W');
});
it('renders a clear empty state', () => {
  expect(renderToStaticMarkup(createElement(WorkoutPowerProfile, { blocks: [] }))).toContain('No valid intervals');
});
