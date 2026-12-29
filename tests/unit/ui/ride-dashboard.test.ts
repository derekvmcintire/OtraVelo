import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { createManualClock } from '../../../src/adapters/manual-clock';
import { createRideDashboards } from '../../../src/application/ride/ride-dashboards';
import { RideDashboard } from '../../../src/ui/RideDashboard';

it('explains that GPS is unavailable when the ride has no course geometry', () => {
  const plan = { name: 'No course', section: null, blocks: null };
  const ride = createRideDashboards(plan, createManualClock(),
    () => ({ selectedPowerW: 185, cadenceRpm: null, heartRateBpm: null }));
  const markup = renderToStaticMarkup(createElement(RideDashboard, { plan, ride, onEnd() {} }));

  expect(markup).toContain('GPS track unavailable for this ride.');
  expect(markup).not.toContain('Selected course with rider position');
});
