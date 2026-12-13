import type { Confidence, GisData, GisFeature, LatLng, LayerId } from '@/core/gis/types';
import { ago } from './demoDates';

/**
 * SAMPLE geographic data. Every coordinate is invented for demonstration, placed near the
 * sample project locations. None of it represents real utilities, easements or networks.
 */
type Anchor = { lat: number; lng: number };
const pt = (a: Anchor, east: number, north: number): LatLng => [a.lat + north / 111_320, a.lng + east / (111_320 * Math.cos((a.lat * Math.PI) / 180))];
const line = (a: Anchor, pts: [number, number][]): LatLng[] => pts.map(([e, n]) => pt(a, e, n));

interface Seed {
  company: string;
  project?: string;
  layer: LayerId;
  name: string;
  label: string;
  confidence: Confidence;
  status: string;
  geom: { kind: 'point'; at: LatLng } | { kind: 'line'; path: LatLng[] } | { kind: 'polygon'; ring: LatLng[] };
  actual?: LatLng[];
  progressPct?: number;
  details?: Record<string, string>;
  connectedTo?: string[];
  documents?: string[];
  thirdParty?: boolean;
  verifiedDaysAgo?: number;
  needsVerification?: boolean;
  source?: string;
}

const OWN_SOURCE = 'Sample data (company design record)';
const UTIL_SOURCE = 'Sample data (fictional utility record)';

let n = 0;
function feature(s: Seed): GisFeature {
  const verified = s.verifiedDaysAgo !== undefined;
  return {
    id: `g-${s.company}-${++n}`,
    companyId: s.company,
    projectId: s.project,
    layer: s.layer,
    name: s.name,
    label: s.label,
    confidence: s.confidence,
    source: s.source ?? (s.thirdParty ? UTIL_SOURCE : OWN_SOURCE),
    status: s.status,
    geometry: s.geom,
    actual: s.actual,
    progressPct: s.progressPct,
    details: s.details ?? {},
    connectedTo: s.connectedTo ?? [],
    documents: s.documents ?? [],
    thirdParty: s.thirdParty,
    needsVerification: s.needsVerification,
    lastVerified: verified ? ago(s.verifiedDaysAgo! * 24) : undefined,
    history: [
      { at: ago((s.verifiedDaysAgo ?? 40) * 24 + 48), by: 'Sample data loader', text: 'Record created from sample dataset.' },
      ...(verified ? [{ at: ago(s.verifiedDaysAgo! * 24), by: 'Sample field crew', text: 'Position recorded during field visit (sample entry).' }] : []),
    ],
  };
}

const L = 'c-lonestar';
const R = 'c-ridgeline';

const katy: Anchor = { lat: 29.7858, lng: -95.8244 };
const conroe: Anchor = { lat: 30.3119, lng: -95.4561 };
const pearland: Anchor = { lat: 29.5636, lng: -95.286 };
const cypress: Anchor = { lat: 29.9691, lng: -95.6972 };
const montgomery: Anchor = { lat: 30.3883, lng: -95.6961 };
const tomball: Anchor = { lat: 30.0972, lng: -95.6161 };
const boulder: Anchor = { lat: 40.015, lng: -105.2705 };
const aurora: Anchor = { lat: 39.7402, lng: -104.8301 };

const seeds: Seed[] = [];
const add = (s: Seed) => seeds.push(s);

// ---- p1 Katy Heights FTTH Phase 2 (directional boring) ----
add({ company: L, project: 'p1', layer: 'boundary', name: 'PB-KH', label: 'Project boundary', confidence: 'recorded', status: 'Active', geom: { kind: 'polygon', ring: line(katy, [[-420, -260], [520, -260], [520, 300], [-420, 300]]) }, details: { Basis: 'Contract exhibit (sample)' } });
add({ company: L, project: 'p1', layer: 'fiber_route', name: 'FC-KH-144-01', label: 'Fiber cable 144-count', confidence: 'recorded', status: 'Partially installed', geom: { kind: 'line', path: line(katy, [[-400, 0], [-150, 0], [100, 10], [500, 10]]) }, details: { 'Cable ID': 'FC-KH-144-01', Fibers: '144', Type: 'Loose-tube, underground', Owner: 'Gulf Coast Broadband (sample)', Origin: 'CAB-KH-01', Destination: 'HH-KH-0104' }, connectedTo: ['CAB-KH-01', 'HH-KH-0101', 'HH-KH-0102', 'HH-KH-0103', 'HH-KH-0104'], documents: ['Katy Heights route plan Rev B (sample)'] });
add({ company: L, project: 'p1', layer: 'bore_path', name: 'BP-KH-001', label: 'Directional bore', confidence: 'proposed', status: 'In progress', geom: { kind: 'line', path: line(katy, [[-380, -120], [-250, -118], [-120, -122], [20, -120]]) }, actual: line(katy, [[-380, -120], [-300, -119.2], [-215, -121.5], [-150, -123.8]]), progressPct: 70, details: { Diameter: '2 x 1.25 in HDPE', 'Design depth': '48 in (design value)', 'Design length': 'See measurement', Foreman: 'Marcus Reyes' }, connectedTo: ['HH-KH-0101', 'HH-KH-0102'], documents: ['Bore log BP-KH-001 (sample)'] });
add({ company: L, project: 'p1', layer: 'bore_path', name: 'BP-KH-002', label: 'Directional bore', confidence: 'field_verified', status: 'Complete (as-built)', geom: { kind: 'line', path: line(katy, [[-380, -60], [-200, -58], [-20, -60]]) }, actual: line(katy, [[-380, -60], [-200, -57], [-20, -60]]), progressPct: 100, verifiedDaysAgo: 6, details: { Diameter: '2 x 1.25 in HDPE', 'Recorded depth': '46 in (sample as-built)', Foreman: 'Marcus Reyes' }, connectedTo: ['HH-KH-0101', 'HH-KH-0102'], documents: ['As-built BP-KH-002 (sample)', 'Bore log BP-KH-002 (sample)'] });
add({ company: L, project: 'p1', layer: 'bore_path', name: 'BP-KH-003', label: 'Directional bore', confidence: 'proposed', status: 'Planned', geom: { kind: 'line', path: line(katy, [[150, -200], [152, -60], [150, 80]]) }, details: { Diameter: '2 x 1.25 in HDPE', 'Design depth': '48 in (design value)', Foreman: 'Sam Okafor' }, connectedTo: ['HH-KH-0103'], documents: ['Katy Heights route plan Rev B (sample)'] });
add({ company: L, project: 'p1', layer: 'trench', name: 'TR-KH-004', label: 'Open trench', confidence: 'proposed', status: 'Planned', geom: { kind: 'line', path: line(katy, [[200, 140], [300, 142], [420, 140]]) }, details: { 'Design width': '12 in', 'Design depth': '36 in' } });
add({ company: L, project: 'p1', layer: 'conduit', name: 'CD-KH-001', label: 'Conduit run', confidence: 'recorded', status: 'Installed', geom: { kind: 'line', path: line(katy, [[-400, 12], [-150, 12], [100, 22]]) }, details: { Type: '2 in HDPE SDR-11', Innerducts: '1' } });
([[-300, 0, 'HH-KH-0101', 'field_verified', 'Installed', 12], [-120, 0, 'HH-KH-0102', 'field_verified', 'Installed', 12], [150, 8, 'HH-KH-0103', 'proposed', 'Planned', undefined], [480, 10, 'HH-KH-0104', 'proposed', 'Planned', undefined]] as const).forEach(([e, nn, name, conf, st, v]) =>
  add({ company: L, project: 'p1', layer: 'handhole', name, label: 'Handhole', confidence: conf, status: st, geom: { kind: 'point', at: pt(katy, e, nn) }, verifiedDaysAgo: v, details: { Size: '24 x 36 in', Rating: 'Tier 22 (sample)' }, connectedTo: ['FC-KH-144-01'] }));
add({ company: L, project: 'p1', layer: 'vault', name: 'VT-KH-01', label: 'Vault', confidence: 'recorded', status: 'Installed', geom: { kind: 'point', at: pt(katy, -380, 8) }, details: { Size: '4 x 6 ft (sample)' }, needsVerification: true });
add({ company: L, project: 'p1', layer: 'cabinet', name: 'CAB-KH-01', label: 'Fiber distribution cabinet', confidence: 'field_verified', status: 'Installed', verifiedDaysAgo: 20, geom: { kind: 'point', at: pt(katy, -410, 4) }, details: { Capacity: '288 ports (sample)' }, connectedTo: ['FC-KH-144-01'] });
add({ company: L, project: 'p1', layer: 'splice_closure', name: 'SC-KH-01', label: 'Splice closure', confidence: 'recorded', status: 'Spliced, awaiting test', geom: { kind: 'point', at: pt(katy, -120, 3) }, details: { Type: 'Dome, 144 fiber (sample)' }, connectedTo: ['HH-KH-0102', 'FC-KH-144-01'] });
// Third-party utilities near p1 (fictional). A gas line sits close to bore BP-KH-003.
add({ company: L, project: 'p1', layer: 'utility', name: 'GAS-KH-014', label: 'Gas main', confidence: 'recorded', status: 'Record only. Not located in field', thirdParty: true, geom: { kind: 'line', path: line(katy, [[60, -90], [150.8, -90], [260, -92]]) }, details: { Owner: 'Sample Gas Utility (fictional)', Depth: 'Not recorded', 'Record date': 'Unknown' }, needsVerification: true });
add({ company: L, project: 'p1', layer: 'utility', name: 'WTR-KH-203', label: 'Water main', confidence: 'estimated', status: 'Approximate position from sample map', thirdParty: true, geom: { kind: 'line', path: line(katy, [[190, 130], [300, 138.5], [440, 137]]) }, details: { Owner: 'Sample Water District (fictional)', Depth: 'Not recorded' } });
add({ company: L, project: 'p1', layer: 'utility', name: 'ELE-KH-077', label: 'Buried electric', confidence: 'outdated', status: 'Record predates road widening (sample)', thirdParty: true, geom: { kind: 'line', path: line(katy, [[-390, -125], [-200, -140], [-40, -150]]) }, details: { Owner: 'Sample Electric Co-op (fictional)', 'Record date': 'Sample: more than 10 years old' } });
add({ company: L, project: 'p1', layer: 'utility', name: 'TEL-KH-310', label: 'Telecom conduit (other carrier)', confidence: 'unknown', status: 'Owner and accuracy unknown', thirdParty: true, geom: { kind: 'line', path: line(katy, [[-100, 200], [100, 205], [300, 210]]) }, details: { Owner: 'Unknown' } });

// ---- p2 I-45 Conroe backbone (open trench) ----
add({ company: L, project: 'p2', layer: 'boundary', name: 'PB-CO', label: 'Project boundary', confidence: 'recorded', status: 'Active', geom: { kind: 'polygon', ring: line(conroe, [[-100, -700], [160, -700], [160, 700], [-100, 700]]) } });
add({ company: L, project: 'p2', layer: 'trench', name: 'TR-CO-001', label: 'Open trench', confidence: 'proposed', status: 'In progress', geom: { kind: 'line', path: line(conroe, [[40, -650], [42, -250], [45, 150], [48, 650]]) }, actual: line(conroe, [[40, -650], [41, -500], [42.5, -330], [43, -190]]), progressPct: 40, details: { 'Design width': '18 in', 'Design depth': '42 in', Foreman: 'Dale Whitfield' }, documents: ['I-45 trench plan Rev C (sample)'] });
add({ company: L, project: 'p2', layer: 'fiber_route', name: 'FC-CO-288-01', label: 'Fiber cable 288-count', confidence: 'recorded', status: 'Planned', geom: { kind: 'line', path: line(conroe, [[44, -650], [46, -250], [49, 150], [52, 650]]) }, details: { 'Cable ID': 'FC-CO-288-01', Fibers: '288', Type: 'Ribbon, underground', Owner: 'Metro Fiber Partners (sample)' }, connectedTo: ['VT-CO-01', 'VT-CO-02'] });
add({ company: L, project: 'p2', layer: 'vault', name: 'VT-CO-01', label: 'Vault', confidence: 'field_verified', status: 'Installed', verifiedDaysAgo: 9, geom: { kind: 'point', at: pt(conroe, 42, -640) }, details: { Size: '5 x 8 ft (sample)' }, connectedTo: ['FC-CO-288-01'] });
add({ company: L, project: 'p2', layer: 'vault', name: 'VT-CO-02', label: 'Vault', confidence: 'proposed', status: 'Planned', geom: { kind: 'point', at: pt(conroe, 48, 640) }, connectedTo: ['FC-CO-288-01'] });
add({ company: L, project: 'p2', layer: 'utility', name: 'STM-CO-02', label: 'Storm drain', confidence: 'estimated', status: 'Approximate position from sample map', thirdParty: true, geom: { kind: 'line', path: line(conroe, [[-60, 40], [45, 44.5], [150, 42]]) }, details: { Owner: 'Sample County Drainage (fictional)', Depth: 'Not recorded' } });
add({ company: L, project: 'p2', layer: 'utility', name: 'FOC-CO-09', label: 'Fiber (other carrier)', confidence: 'recorded', status: 'Record only. Not located in field', thirdParty: true, geom: { kind: 'line', path: line(conroe, [[52, 300], [53, 500], [56, 640]]) }, details: { Owner: 'Sample Carrier (fictional)', Depth: 'Not recorded' } });

// ---- p3 Pearland aerial ----
add({ company: L, project: 'p3', layer: 'boundary', name: 'PB-PE', label: 'Project boundary', confidence: 'recorded', status: 'Active', geom: { kind: 'polygon', ring: line(pearland, [[-60, -80], [740, -80], [740, 80], [-60, 80]]) } });
add({ company: L, project: 'p3', layer: 'fiber_route', name: 'FC-PE-96-01', label: 'Aerial fiber 96-count', confidence: 'recorded', status: 'Partially installed', geom: { kind: 'line', path: line(pearland, [[0, 0], [200, 2], [400, 0], [680, 4]]) }, actual: line(pearland, [[0, 0], [200, 2], [330, 0.5]]), progressPct: 48, details: { 'Cable ID': 'FC-PE-96-01', Fibers: '96', Type: 'Aerial, lashed', Owner: 'Sample Co-op (fictional)' } });
for (let i = 0; i < 8; i++) add({ company: L, project: 'p3', layer: 'pole', name: `PL-PE-${String(i + 1).padStart(3, '0')}`, label: 'Utility pole', confidence: i < 5 ? 'field_verified' : 'recorded', status: i < 5 ? 'Make-ready complete' : 'Make-ready pending', verifiedDaysAgo: i < 5 ? 14 : undefined, needsVerification: i === 6, geom: { kind: 'point', at: pt(pearland, i * 97, 2 + (i % 2)) }, details: { Owner: 'Sample Co-op (fictional)', Class: '40-4 (sample)' } });
add({ company: L, project: 'p3', layer: 'splice_closure', name: 'SC-PE-01', label: 'Aerial splice closure', confidence: 'field_verified', status: 'Installed', verifiedDaysAgo: 3, geom: { kind: 'point', at: pt(pearland, 291, 3) }, connectedTo: ['FC-PE-96-01', 'PL-PE-004'] });

// ---- p5 Cypress splicing ----
add({ company: L, project: 'p5', layer: 'boundary', name: 'PB-CY', label: 'Project boundary', confidence: 'recorded', status: 'Active', geom: { kind: 'polygon', ring: line(cypress, [[-250, -200], [250, -200], [250, 200], [-250, 200]]) } });
for (let i = 0; i < 4; i++) add({ company: L, project: 'p5', layer: 'splice_closure', name: `SC-CY-${String(i + 1).padStart(2, '0')}`, label: 'Splice closure', confidence: i < 2 ? 'field_verified' : 'recorded', status: i < 2 ? 'Spliced and tested' : 'Awaiting splicing', verifiedDaysAgo: i < 2 ? 4 : undefined, geom: { kind: 'point', at: pt(cypress, -180 + i * 120, (i % 2) * 40 - 20) }, details: { Type: 'Dome, 48 fiber (sample)' } });
add({ company: L, project: 'p5', layer: 'cabinet', name: 'CAB-CY-01', label: 'Node cabinet', confidence: 'field_verified', status: 'Installed', verifiedDaysAgo: 30, geom: { kind: 'point', at: pt(cypress, 0, 100) } });

// ---- p6 Montgomery (planning, all proposed) ----
add({ company: L, project: 'p6', layer: 'boundary', name: 'PB-MO', label: 'Project boundary', confidence: 'proposed', status: 'Planning', geom: { kind: 'polygon', ring: line(montgomery, [[-300, -300], [500, -300], [500, 300], [-300, 300]]) } });
add({ company: L, project: 'p6', layer: 'trench', name: 'TR-MO-001', label: 'Open trench', confidence: 'proposed', status: 'Planned', geom: { kind: 'line', path: line(montgomery, [[-280, 0], [0, 5], [250, -10], [480, -20]]) } });

// ---- p8 Tomball aerial (ready) ----
add({ company: L, project: 'p8', layer: 'fiber_route', name: 'FC-TO-48-01', label: 'Aerial fiber 48-count', confidence: 'proposed', status: 'Planned', geom: { kind: 'line', path: line(tomball, [[0, 0], [300, 5], [600, 0]]) }, details: { 'Cable ID': 'FC-TO-48-01', Fibers: '48', Type: 'Aerial, lashed' } });
for (let i = 0; i < 4; i++) add({ company: L, project: 'p8', layer: 'pole', name: `PL-TO-${String(i + 1).padStart(3, '0')}`, label: 'Utility pole', confidence: 'recorded', status: 'Survey pending', geom: { kind: 'point', at: pt(tomball, i * 200, 2) } });

// ---- Ridgeline (separate company) ----
add({ company: R, project: 'r1', layer: 'fiber_route', name: 'FC-BO-144-01', label: 'Aerial fiber 144-count', confidence: 'recorded', status: 'Partially installed', geom: { kind: 'line', path: line(boulder, [[-500, 0], [0, 10], [500, 5]]) }, actual: line(boulder, [[-500, 0], [-250, 4], [-60, 9]]), progressPct: 45, details: { 'Cable ID': 'FC-BO-144-01', Fibers: '144', Type: 'Aerial, lashed' } });
for (let i = 0; i < 6; i++) add({ company: R, project: 'r1', layer: 'pole', name: `PL-BO-${String(i + 1).padStart(3, '0')}`, label: 'Utility pole', confidence: i < 3 ? 'field_verified' : 'recorded', status: i < 3 ? 'Make-ready complete' : 'Make-ready pending', verifiedDaysAgo: i < 3 ? 10 : undefined, geom: { kind: 'point', at: pt(boulder, -500 + i * 200, 6) } });
add({ company: R, project: 'r2', layer: 'bore_path', name: 'BP-AU-001', label: 'Directional bore', confidence: 'proposed', status: 'Planned', geom: { kind: 'line', path: line(aurora, [[-200, 0], [0, 2], [200, 0]]) }, details: { Diameter: '2 x 1.25 in HDPE' } });
add({ company: R, project: 'r2', layer: 'utility', name: 'GAS-AU-021', label: 'Gas main', confidence: 'unknown', status: 'Owner and accuracy unknown', thirdParty: true, geom: { kind: 'line', path: line(aurora, [[-80, -60], [-79, 0.8], [-78, 60]]) }, details: { Owner: 'Unknown' } });

export const GIS_SEEDS: GisFeature[] = seeds.map(feature);

export function gisFor(companyId: string): GisData {
  return { features: GIS_SEEDS.filter((f) => f.companyId === companyId), captures: [], views: [], imports: [] };
}
