import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { App } from '../../../src/ui/App';

it('renders Bluetooth diagnostics without opening the chooser', () => {
  const inspect = vi.fn();
  const markup = renderToStaticMarkup(createElement(App, { diagnostic: { supported: true, inspect } }));

  expect(markup).toContain('<h1>OtraVelo</h1>');
  expect(markup).toContain('Select Bluetooth device');
  expect(markup).toContain('Awaiting device selection');
  expect(inspect).not.toHaveBeenCalled();
});

it('explains unavailable Web Bluetooth and disables device selection', () => {
  const markup = renderToStaticMarkup(createElement(App, { diagnostic: { supported: false, inspect: vi.fn() } }));

  expect(markup).toContain('Web Bluetooth is unavailable here.');
  expect(markup).toContain('<button type="button" disabled="">Select Bluetooth device</button>');
});
