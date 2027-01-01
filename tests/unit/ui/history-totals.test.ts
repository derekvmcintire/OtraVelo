import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { HistoryTotals } from '../../../src/ui/HistoryTotals';

it('labels the local week across New Year and the complete calendar month and year', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date(2026, 11, 31, 12));
    for (const [period, title, range] of [
      ['week', 'Weekly Summary', 'December 28, 2026 – January 3, 2027'],
      ['month', 'Monthly Summary', 'December 1 – 31, 2026'],
      ['year', 'Yearly Summary', 'January 1 – December 31, 2026'],
    ] as const) {
      const markup = renderToStaticMarkup(createElement(HistoryTotals, {
        rows: [], read: vi.fn(), period, setPeriod() {},
      }));
      expect(markup).toContain(title);
      expect(markup.replace(/\s*–\s*/g, ' – ')).toContain(range);
    }
  } finally { vi.useRealTimers(); }
});
