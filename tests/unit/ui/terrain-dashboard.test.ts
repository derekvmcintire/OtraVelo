import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { createManualClock } from '../../../src/adapters/manual-clock';
import { createRideDashboards } from '../../../src/application/ride/ride-dashboards';
import { getDefaultCourse } from '../../../src/domain/route/default-course';
import { createRouteSection } from '../../../src/domain/route/route';
import { RideDashboard } from '../../../src/ui/RideDashboard';

it('renders the rider, elevation zoom and shared ride controls together for terrain', () => {
  const { route } = getDefaultCourse();
  const section = createRouteSection(route, 0, route.lengthM);
  if (!section.ok) throw new Error(section.error.code);
  const plan = { name: 'Terrain', section: section.value, blocks: null };
  const ride = createRideDashboards(plan, createManualClock(),
    () => ({ selectedPowerW: 0, cadenceRpm: null, heartRateBpm: null }));
  const markup = renderToStaticMarkup(createElement(RideDashboard, { plan, ride, onEnd() {} }));
  for (const label of ['Selected course with rider position', 'Distance zoom', 'Course grade', '0 W', 'Pause', 'End ride']) {
    expect(markup).toContain(label);
  }
  expect(markup).not.toContain('Workout timeline');
});
