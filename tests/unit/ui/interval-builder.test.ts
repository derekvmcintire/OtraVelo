import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { IntervalBuilder } from '../../../src/ui/IntervalBuilder';
import type { LibraryRepository } from '../../../src/application/ports/library';

it('links directly to settings only when FTP is missing and gates percent targets', () => {
  const library = {} as LibraryRepository;
  const render = (initialFtpW: number | null) => renderToStaticMarkup(createElement(IntervalBuilder, {
    library, initialFtpW, saved: [],
  }));
  expect(render(null)).toContain('<a href="#settings">Set FTP in Rider Settings</a>');
  expect(render(null)).not.toContain('Unset');
  expect(render(null)).toMatch(/value="percent-ftp" disabled/);
  expect(render(250)).toContain('Workout target unit');
  expect(render(250)).not.toContain('>Target unit<select');
  expect(render(250)).toContain('250 W');
  expect(render(250)).not.toContain('Set FTP');
  expect(render(250)).not.toMatch(/value="percent-ftp" disabled/);
});

it('places FTP below the workout fields and avoids repeating watt targets and limits', () => {
  const markup = renderToStaticMarkup(createElement(IntervalBuilder, {
    library: {} as LibraryRepository, initialFtpW: 230, saved: [],
  }));
  expect(markup).toMatch(/Workout name.*?<\/div><p>Rider FTP <strong>230 W/);
  expect(markup).toContain('step="10"');
  expect(markup).toContain('Watts</option>');
  expect(markup.match(/<select/g)).toHaveLength(2);
  expect(markup).toMatch(/Workout target unit<select><option value="watts" selected=""/);
  expect(markup).not.toMatch(/<strong>100 W|W scale|500 intervals|24 hours/);
});

it('renders drag and keyboard reorder controls with the workout-wide unit and simplified chart', () => {
  const markup = renderToStaticMarkup(createElement(IntervalBuilder, {
    library: {} as LibraryRepository, initialFtpW: 250, saved: [],
  }));
  expect(markup).toContain('class="interval-grip" draggable="true"');
  expect(markup).toContain('Move up');
  expect(markup).toContain('Move down');
  expect(markup).toContain('Workout target unit');
  expect(markup).not.toMatch(/W scale|<figcaption>/);
});
