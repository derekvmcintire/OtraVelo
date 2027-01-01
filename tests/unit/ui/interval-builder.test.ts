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
