/**
 * Public utility datasets on Socrata portals: each was picked and classified by hand from the portals' own catalog,
 * and is checked here (records, area, one real map tile) before build-us-catalog.mts lists it. Links only.
 *   npx tsx scripts/scan-socrata.mts <out.jsonl>
 */
import fs from 'node:fs';
import { fetchJson } from '../api/_lib/publicGis.js';
import { layerIdFor } from '../api/_lib/engine/discovery.js';
import { socrataCount } from '../api/_lib/socrata.js';
import { layerTile } from '../api/_lib/gisFetch.js';
import { termsOf } from '../api/_lib/usApproval.js';

type Pick = [id: string, layer: string, noun: string, geometry: 'line' | 'point', geom?: string];
const PORTALS: Record<string, { owner: string; sets: Pick[] }> = {
  'data.cityofnewyork.us': { owner: 'New York City DEP', sets: [['2w2g-fk3i', 'storm', 'Storm inlet', 'point'], ['5bgh-vtsn', 'water', 'Fire hydrant', 'point'], ['8rjn-kpsh', 'storm', 'Storm outfall', 'point']] },
  'data.lacity.org': { owner: 'City of Los Angeles, Bureau of Engineering', sets: [['5sak-hbiy', 'storm', 'Storm sewer', 'line'], ['4iim-t2y2', 'storm', 'Storm inlet', 'point']] },
  'data.sf.gov': { owner: 'City and County of San Francisco', sets: [['jtgq-b7c5', 'storm', 'Storm inlet', 'point', 'location']] },
  'datahub.austintexas.gov': { owner: 'City of Austin, Watershed Protection', sets: [['d5s6-axa4', 'storm', 'Storm sewer', 'line'], ['upk9-5is6', 'storm', 'Storm inlet', 'point'], ['u6xi-timm', 'storm', 'Storm inlet', 'point'], ['gzzc-wbkt', 'storm', 'Storm inlet', 'point'], ['k9pe-uwsu', 'storm', 'Storm manhole', 'point']] },
  'data.nola.gov': { owner: 'City of New Orleans, Public Works', sets: [['se4p-ierc', 'storm', 'Storm inlet', 'point']] },
  'data.princegeorgescountymd.gov': { owner: 'Prince George’s County (WSSC Water lines)', sets: [['a2sr-p67w', 'water', 'Water main', 'line'], ['sttf-x9h4', 'sewer', 'Sewer main', 'line']] },
  'data.montgomerycountymd.gov': { owner: 'Montgomery County, Maryland', sets: [['5y2t-zk37', 'water', 'Fire hydrant', 'point']] },
  'open.piercecountywa.gov': { owner: 'Pierce County, Washington', sets: [['khda-3e9u', 'storm', 'Storm sewer', 'line'], ['nx6t-zg5x', 'storm', 'Storm structure', 'point'], ['s8st-jtr5', 'sewer', 'Sewer main', 'line'], ['5pgj-dip6', 'sewer', 'Sewer manhole', 'point'], ['t3nu-h2dg', 'sewer', 'Sewer lift station', 'point']] },
  'data.everettwa.gov': { owner: 'City of Everett, Washington', sets: [['q4sv-9udv', 'water', 'Water main', 'line'], ['pqdc-zwwg', 'water', 'Water service line (lateral)', 'line'], ['e2r9-6qwc', 'water', 'Fire hydrant', 'point'], ['m728-k5n8', 'sewer', 'Sewer main', 'line'], ['qwbi-rtnp', 'sewer', 'Sewer service lateral', 'line'], ['ix6z-t2pu', 'sewer', 'Sewer manhole', 'point'], ['i2mx-4n9t', 'storm', 'Storm sewer', 'line'], ['9izb-ngt6', 'storm', 'Storm inlet', 'point'], ['h47t-8epr', 'storm', 'Storm manhole', 'point']] },
  'data.cityofberkeley.info': { owner: 'City of Berkeley, Public Works', sets: [['7kn4-8j7q', 'sewer', 'Sewer main', 'line'], ['hcuk-izxd', 'sewer', 'Sewer manhole', 'point'], ['czgf-7scg', 'storm', 'Storm inlet', 'point']] },
  'datainsights.encinitasca.gov': { owner: 'City of Encinitas, California', sets: [['7wp5-zb3c', 'storm', 'Storm sewer', 'line'], ['ek9b-rpew', 'storm', 'Storm inlet', 'point'], ['e3m9-ahb3', 'storm', 'Storm manhole', 'point'], ['6c8i-7bjd', 'sewer', 'Sewer manhole', 'point'], ['jbwb-isyf', 'sewer', 'Sewer service lateral', 'line'], ['gkud-u9qg', 'water', 'Fire hydrant', 'point']] },
  'data.ramseycountymn.gov': { owner: 'Ramsey County, Minnesota', sets: [['yr93-yzfb', 'storm', 'Storm inlet', 'point'], ['mea9-zmvs', 'storm', 'Storm outfall', 'point']] },
  'data.cambridgema.gov': { owner: 'City of Cambridge, Massachusetts', sets: [['b3it-aidj', 'water', 'Fire hydrant', 'point']] },
  'data.bloomington.in.gov': { owner: 'City of Bloomington, Indiana', sets: [['fvmi-seaw', 'water', 'Fire hydrant', 'point']] },
  'data.mesaaz.gov': { owner: 'City of Mesa, Arizona', sets: [['r7t3-nh2k', 'water', 'Fire hydrant', 'point', 'geolocation']] },
  'data.providenceri.gov': { owner: 'Providence Water', sets: [['iuy2-4fux', 'water', 'Fire hydrant', 'point', 'location']] },
};
const OPEN = /public domain|creative commons|open data commons|pddl|cc0/i;
const layers: Record<string, unknown>[] = [];
for (const [host, p] of Object.entries(PORTALS)) for (const [id, layer, noun, geometry, geom = 'the_geom'] of p.sets) {
  const url = `https://${host}/resource/${id}?geom=${geom}`;
  try {
    const v = await fetchJson(`https://${host}/api/views/${id}.json`) as { name: string; rowsUpdatedAt?: number; license?: { name?: string; termsLink?: string }; attribution?: string; description?: string };
    const terms = termsOf(v.description, v.license?.name);
    if (terms.state === 'restricted') { console.log('terms forbid use', host, id); continue; }
    const [n, ex, one] = await Promise.all([
      socrataCount(url, undefined, 60_000),
      // An older `location` column has no extent(): its area is read from the records.
      geom === 'location' ? (fetchJson(`https://${host}/resource/${id}.geojson?$select=${geom}&$where=${geom} IS NOT NULL&$limit=50000`, {}, 20_000_000, 60_000) as Promise<{ features: { geometry: { coordinates: number[] } }[] }>).then((r) => [{ e: { coordinates: [[r.features.map((f) => f.geometry.coordinates).filter((c) => c[0] && c[1])]] } }])
        : fetchJson(`https://${host}/resource/${id}.json?$select=extent(${geom}) as e`, {}, 100_000, 60_000) as Promise<{ e: { coordinates: number[][][][] } }[]>,

      fetchJson(`https://${host}/resource/${id}.geojson?$select=${geom}&$where=${geom} IS NOT NULL&$limit=40`) as Promise<{ features: { geometry: { coordinates: unknown } }[] }>,
    ]);
    const pts = ex[0].e.coordinates.flat(2), lng = pts.map((q) => q[0]), lat = pts.map((q) => q[1]);
    const first = (c: unknown): number[] => (Array.isArray((c as unknown[])[0]) ? first((c as unknown[])[0]) : c as number[]);
    const at = first(one.features[Math.floor(one.features.length / 2)].geometry.coordinates);
    const z = 16, k = 2 ** z, x = Math.floor(((at[0] + 180) / 360) * k), r = (at[1] * Math.PI) / 180, y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * k);
    const t0 = Date.now();
    const tile = await layerTile({ id: layerIdFor(url), layer: layer as never, noun, adapter: 'arcgis', url, coverage: [-180, -85, 180, 85] }, 'discovered', z, x, y, null);
    if (tile.error || !tile.records.length) { console.log('no tile', host, id, tile.error); continue; }
    const extent = [Math.min(...lng), Math.min(...lat), Math.max(...lng), Math.max(...lat)].map((q) => Math.round(q * 1000) / 1000);
    const open = OPEN.test(v.license?.name ?? '');
    layers.push({ id: layerIdFor(url), url, title: v.name, service: 'Open data portal', owner: p.owner, layer, noun, geometry, n, extent, review: open || terms.state === 'allowed' ? 'approved' : 'pending', lastEdit: v.rowsUpdatedAt ? new Date(v.rowsUpdatedAt * 1000).toISOString() : undefined, copyright: v.attribution, terms: open ? v.license!.name : terms.quote });
    console.log(host, v.name, n, extent.join(','), `${tile.records.length} in tile, ${Date.now() - t0} ms`, open ? 'open license' : terms.state, JSON.stringify(tile.records[0].a).slice(0, 160));
  } catch (e) { console.log('failed', host, id, (e as Error).message); }
}
fs.writeFileSync(process.argv[2], `${JSON.stringify({ svc: 'socrata', layers })}\n`);
console.log('listed', layers.length, 'records', layers.reduce((s, l) => s + (l.n as number), 0));
process.exit(0);
