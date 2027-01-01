import { WorkoutStart } from '../../../src/ui/WorkoutStart';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { createManualClock } from '../../../src/adapters/manual-clock';
import { createRideDashboards } from '../../../src/application/ride/ride-dashboards';
import { RideDashboard } from '../../../src/ui/RideDashboard';

it('explains that GPS is unavailable when the ride has no course geometry', () => {
  const plan = { name: 'No course', section: null, blocks: null, mode: 'terrain' as const };
  const ride = createRideDashboards(plan, createManualClock(),
    () => ({ selectedPowerW: 185, cadenceRpm: null, heartRateBpm: null }));
  const markup = renderToStaticMarkup(createElement(RideDashboard, { plan, ride, onEnd() {} }));

  expect(markup).toContain('GPS track unavailable for this ride.');
  expect(markup).toContain('No course grade. Riding uncontrolled.');
  expect(markup).not.toContain('Selected course with rider position');
});

it('shows the course fallback, elevation context and timeline alongside separate powers', () => {
  const plan = { name: 'Intervals', section: null, blocks: [{ durationMs: 10000, targetW: 200 }] };
  const ride = createRideDashboards(plan, createManualClock(),
    () => ({ selectedPowerW: 185, cadenceRpm: 0, heartRateBpm: null }));
  const markup = renderToStaticMarkup(createElement(RideDashboard, { plan, ride, onEnd() {} }));
  for (const label of ['Course position', 'Terrain profile', 'Workout timeline', 'Interval remaining', '0:10', '185 W', '200 W']) {
    expect(markup).toContain(label);
  }
});

it('shows next zero-watt interval without confusing zero with missing power', () => {
  const plan = { name: 'Intervals', section: null, blocks: [{ durationMs: 1000, targetW: 200 }, { durationMs: 2000, targetW: 0 }] };
  const clock = createManualClock();
  const ride = createRideDashboards(plan, clock, () => ({ selectedPowerW: 185, cadenceRpm: 0, heartRateBpm: null }));
  const markup = () => renderToStaticMarkup(createElement(RideDashboard, { plan, ride, onEnd() {} }));
  expect(markup()).toContain('<dt>Next target</dt><dd>0 W</dd>');
  clock.advanceBy(1000);
  ride.tick();
  expect(markup()).toContain('Final interval');
  clock.advanceBy(2000);
  ride.tick();
  expect(markup()).not.toContain('<dt>Next target</dt>');
});

it('preserves short saved targets and warns before launching a short final replay block', () => {
  const blocks = [{ durationMs: 30000, targetW: 120 }, { durationMs: 499, targetW: 330 }];
  function render() {
    return renderToStaticMarkup(createElement(WorkoutStart, { blocks, children: createElement('button', null, 'Start') }));
  }
  expect(render()).toContain('at least 0.5 seconds');
  expect(render()).not.toContain('<button');
  expect(blocks[1].durationMs).toBe(499);
  blocks[1].durationMs = 500;
  expect(render()).toContain('<button');
});

it('shows ten readings including both lap values and keeps real zero distinct from missing data', () => {
  const plan = { name: 'Free', section: null, blocks: null };
  const clock = createManualClock();
  const ride = createRideDashboards(plan, clock, () => ({ selectedPowerW: 0, cadenceRpm: 0, heartRateBpm: null }));
  const render = () => renderToStaticMarkup(createElement(RideDashboard, { plan, ride, onEnd() {} }));
  clock.advanceBy(1000);
  ride.tick();
  const markup = render();
  expect(markup.match(/<dt>/g)).toHaveLength(10);
  expect(markup).toContain('All 10 slots are full');
  expect(markup).toContain('<dt>Lap Active Time</dt><dd>0:01</dd>');
  expect(markup).toContain('<dt>Lap Avg Power</dt><dd>0 W</dd>');
  expect(markup).toContain('<dt>Heart rate</dt><dd>—</dd>');
  expect(markup).toMatch(/<button disabled=""[^>]*>Previous lap/);
  ride.markLap();
  expect(render()).toContain('<button aria-pressed="false">Previous lap');
});
