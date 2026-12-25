import { expect, test } from 'vitest';
import { US_ROWS, US_TEXT } from './usCatalog.data';
import { CATALOG } from '../../src/features/site/facts';

test('the public pages never claim more than the catalog holds', () => {
  expect(US_ROWS.length).toBeGreaterThanOrEqual(CATALOG.layers);
  expect(new Set(US_ROWS.map((r) => US_TEXT[r[4]])).size).toBeGreaterThanOrEqual(CATALOG.publishers);
  expect(US_ROWS.reduce((n, r) => n + r[9], 0)).toBeGreaterThanOrEqual(CATALOG.records);
});
