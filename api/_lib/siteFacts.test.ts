import { expect, test } from 'vitest';
import { serviceRecords } from './blocks';
import { US_ROWS, US_TEXT } from './usCatalog.data';
import { CATALOG, CATALOG_STATS, RECORDS_SHOWN, SERVICE_RECORDS } from '../../src/features/site/facts';

test('the public pages never claim more than the catalog holds', async () => {
  expect(US_ROWS.length).toBeGreaterThanOrEqual(CATALOG.layers);
  expect(new Set(US_ROWS.map((r) => US_TEXT[r[4]])).size).toBeGreaterThanOrEqual(CATALOG.publishers);
  expect(US_ROWS.reduce((n, r) => n + r[9], 0)).toBeGreaterThanOrEqual(CATALOG.records);
  expect((await serviceRecords()).count).toBeGreaterThanOrEqual(SERVICE_RECORDS);
  expect(CATALOG.records + SERVICE_RECORDS).toBeGreaterThan(RECORDS_SHOWN);
});
test('the total names its two kinds of records: what is on the map, and who serves an address', () => {
  expect(CATALOG_STATS[0].value).toBe('Over 300 million+');
  expect(CATALOG_STATS[0].label).toMatch(/on the map.*FCC records of who brings/);
});
