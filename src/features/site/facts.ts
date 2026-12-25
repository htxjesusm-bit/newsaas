/**
 * Figures on the public pages, rounded down from the catalog itself (api/_lib/usCatalog.data.ts: 27,904 layers of
 * 3,826 publishers, who report 174.8 million records). Checked by api/_lib/siteFacts.test.ts: after a catalog rebuild that lowers
 * a figure the test fails, so the site never claims more than is connected.
 */
export const CATALOG = { records: 174_000_000, publishers: 3_800, layers: 27_900, on: 'December 24, 2026' };

export const CATALOG_STATS: { value: string; label: string }[] = [
  { value: `${CATALOG.records / 1e6} million+`, label: 'public utility records within reach of Ractify' },
  { value: `${CATALOG.publishers.toLocaleString('en-US')}+`, label: 'cities, counties, utilities and agencies publishing them' },
  { value: `${CATALOG.layers.toLocaleString('en-US')}+`, label: 'map layers connected, inspected and labeled' },
  { value: '50 states', label: 'plus Washington, DC and Puerto Rico' },
];
