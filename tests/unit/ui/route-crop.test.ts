import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { courseElevationGain, createRouteSection, sectionElevationGain, type Route } from '../../../src/domain/route/route';
import { CourseElevationProfile, RouteCrop, type Bounds } from '../../../src/ui/RouteCrop';
import { FreeRidePreparation } from '../../../src/ui/FreeRidePreparation';

function route(elevations: (number | null)[]): Route {
  return { derivationVersion: 1, lengthM: (elevations.length - 1) * 500,
    points: elevations.map((elevationM, i) => ({ elevationM, distanceM: i * 500, latitudeDeg: i / 200, longitudeDeg: 0 })) };
}

function crop(course: Route[], bounds: Bounds, seconds = false): string {
  return renderToStaticMarkup(createElement(RouteCrop, { course, bounds, limit: 4000, imperial: false, seconds, onChange() {} }));
}

it('keeps the full distance axis and terrain fixed while highlighting a cropped climb', () => {
  const course = [route([0, 10, 20, 10, 0])];
  const full = crop(course, [0, 4000]);
  const climb = crop(course, [1000, 2000]);
  expect(full).toContain('x="0" width="600"');
  expect(climb).toContain('x="150" width="150"');
  for (const markup of [full, climb]) {
    expect(markup).toContain('4.00 km');
    expect(markup).toContain('M0 74 L150 40 L300 6 L450 40 L600 74');
  }
});

it('breaks the trace at missing elevations and segment boundaries on the seconds fallback', () => {
  const markup = crop([route([0, 10, null, 10, 20]), route([20, 0, 0])], [0, 2000], true);
  expect(markup).toContain('3.00 km');
  expect(markup).toContain('Start (s)');
  expect(markup).toMatch(/M0 74 L100 40 +M300 40 L400 6 M400 6 L500 74 L600 74/);
});

it('uses rider units for the profile and gain and preserves controls without elevation', () => {
  const render = (segment: Route) => renderToStaticMarkup(createElement(FreeRidePreparation, {
    segments: [segment], imperial: true, onRide() {},
  }));
  const markup = render(route([0, 100, 0]));
  expect(markup).not.toMatch(/Starting (course|trainer) grade/);
  expect(markup).toContain('Terrain difficulty');
  expect(markup).toContain('0.62 mi');
  expect(markup).toContain('Elevation 0 ft – 328 ft');
  expect(markup).toContain('Elevation gain<strong>328 ft');
  const missing = render(route([null, null]));
  expect(missing).not.toContain('Course elevation over distance');
  expect(missing).toContain('Unavailable');
  expect(missing.match(/type="range"/g)).toHaveLength(3);
});

it('shows the original profile and calculates gain without bridging missing elevation or separate tracks', () => {
  const climb = { ...route([0, 500]), lengthM: 10_000,
    points: route([0, 500]).points.map((point, i) => ({ ...point, distanceM: i * 10_000 })) };
  const markup = renderToStaticMarkup(createElement(CourseElevationProfile, { course: [climb], imperial: false }));
  expect(markup).toContain('M0 74 L600 6');
  expect(markup).toContain('10.00 km');
  expect(courseElevationGain([climb])).toBe(500);
  const crop = createRouteSection(climb, 2_500, 7_500);
  expect(crop.ok && sectionElevationGain(crop.value)).toBe(250);
  expect(courseElevationGain([climb, route([1000, 1100])])).toBe(600);
  expect(courseElevationGain([climb, route([0, null, 500])])).toBeNull();
});
