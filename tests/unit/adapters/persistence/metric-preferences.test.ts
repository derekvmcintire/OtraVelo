import { expect, it } from 'vitest';
import { createMetricPreferences } from '../../../../src/adapters/persistence/metric-preferences';

it('remembers separate ordered layouts and ignores duplicate, unknown and excessive slots', () => {
  const rows = new Map<string, string>();
  const open = () => createMetricPreferences(() => ({
    getItem: key => rows.get(key) ?? null, setItem: (key, value) => rows.set(key, value),
  }));
  open().save(true, ['next', 'lapPower', 'lapTime']);
  open().save(false, ['grade', 'power']);
  expect(open().load(true)).toEqual(['next', 'lapPower', 'lapTime']);
  expect(open().load(false)).toEqual(['grade', 'power']);
  for (const raw of ['{', '["power","power"]', '["unknown"]', '["next"]']) {
    rows.set('otravelo.metrics.v1.free', raw);
    expect(open().load(false)).toBeNull();
  }
  rows.set('otravelo.metrics.v1.workout', JSON.stringify(['power', 'target', 'distance', 'speed', 'cadence',
    'heart', 'remaining', 'next', 'lapTime', 'lapPower', 'grade']));
  expect(open().load(true)).toBeNull();
});

it('retains edits for the session when storage is unavailable', () => {
  const store = createMetricPreferences(() => { throw new Error('unavailable'); });
  expect(store.load(false)).toBeNull();
  store.save(false, ['heart']);
  expect(store.load(false)).toEqual(['heart']);
});
