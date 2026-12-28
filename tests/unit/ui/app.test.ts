import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { App } from '../../../src/ui/App';

it('renders the application heading', () => {
  expect(renderToStaticMarkup(createElement(App))).toContain('<h1>OtraVelo</h1>');
});
