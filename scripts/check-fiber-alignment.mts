// Checks that each government fiber layer lines up with real streets (no coordinate-system shift).
// Run: npx tsx scripts/check-fiber-alignment.mts [layer-id ...]
// Roads: OpenStreetMap via Overpass; falls back to US Census TIGER automatically, and says which was used.
import { FIBER_SOURCES } from '../api/_lib/fiberSources.ts';
import { checkAgainstRoads, type LonLat } from '../api/_lib/roadCheck.ts';

const only = new Set(process.argv.slice(2));
const layers = FIBER_SOURCES.flatMap((s) => s.layers).filter((l) => !only.size || only.has(l.id));
let worst = 0;
for (const l of layers) {
  const q = await (await fetch(`${l.url}/query?where=1%3D1&outFields=OBJECTID&returnGeometry=true&outSR=4326&resultRecordCount=8&f=json`)).json() as { features?: { geometry?: { paths?: LonLat[][] } }[] };
  let pts = (q.features ?? []).flatMap((f) => { const p = f.geometry?.paths?.[0]; return p?.length ? [p[Math.floor(p.length / 2)]] : []; });
  if (!pts.length) { console.log(`${l.id}: no line records returned`); continue; }
  const p0 = pts[0];
  pts = pts.filter((p) => Math.abs(p[0] - p0[0]) < 0.02 && Math.abs(p[1] - p0[1]) < 0.02); // one neighborhood per layer
  const r = await checkAgainstRoads(pts, { log: (m) => console.log(`  [${l.id}] ${m}`) });
  console.log(`${l.id.padEnd(24)} source=${r.source} median=${r.medianM?.toFixed(1)} m  all=${r.distancesM.map((d) => d.toFixed(0)).join(',')}`);
  worst = Math.max(worst, r.medianM ?? 0);
}
if (worst > 100) { console.error(`A layer's median distance to roads is ${worst.toFixed(0)} m: check its coordinate system.`); process.exit(1); }
