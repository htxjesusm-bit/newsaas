/**
 * Figures on the public pages, rounded down from the catalog itself (api/_lib/usCatalog.data.ts: 27,904 layers of
 * 3,826 publishers, who report 174.8 million records). Checked by api/_lib/siteFacts.test.ts: after a catalog rebuild that lowers
 * a figure the test fails, so the site never claims more than is connected.
 */
export const CATALOG = { records: 174_000_000, publishers: 3_800, layers: 27_900 };
/**
 * FCC filing of June 30, 2026: 240.9 million records, one per address, company and kind of wire (api/_lib/snapshots/
 * service-blocks.bin, read by the address report). They say who serves an address, not where a cable runs, so the site
 * always names them apart from the records on the map.
 */
export const SERVICE_RECORDS = 240_000_000;
const millions = (n: number) => `${n / 1e6} million`;

export const CATALOG_STATS: { value: string; label: string }[] = [
  { value: `${millions(CATALOG.records + SERVICE_RECORDS)}+`, label: `public utility records Ractify reads: ${millions(CATALOG.records)} on the map, and ${millions(SERVICE_RECORDS)} from the FCC on who brings phone, cable or fiber to each address` },
  { value: `${CATALOG.publishers.toLocaleString('en-US')}+`, label: 'cities, counties, utilities and agencies publishing them' },
  { value: `${CATALOG.layers.toLocaleString('en-US')}+`, label: 'map layers connected, inspected and labeled' },
  { value: '50 states', label: 'plus Washington, DC and Puerto Rico' },
];
