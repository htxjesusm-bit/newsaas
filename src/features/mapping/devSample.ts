/**
 * DEVELOPMENT-ONLY SAMPLE MAP DATA. Fictional records that show how every line, structure and area style
 * looks on the map. Nothing here describes real infrastructure: every name starts with "SAMPLE" and every
 * record says so in its source. It is offered only in the local test workspace (VITE_LOCAL_TEST=1 on the
 * dev server, data kept in browser memory, never saved), and production builds do not include this file.
 */
import type { Confidence, ConstructionStatus, GisFeature, LatLng, LayerId } from '@/core/gis/types';

type NewFeature = Omit<GisFeature, 'id' | 'companyId' | 'history'>;

const SOURCE = 'DEVELOPMENT SAMPLE: fictional data for previewing map styles, not real infrastructure';
// Placed on an ordinary street grid so the overlay can be judged against real roads.
const A = { lat: 29.7858, lng: -95.8245 };
const pt = (east: number, north: number): LatLng => [A.lat + north / 111_320, A.lng + east / (111_320 * Math.cos((A.lat * Math.PI) / 180))];
const path = (...p: [number, number][]) => p.map(([e, n]) => pt(e, n));

function f(layer: LayerId, name: string, geometry: GisFeature['geometry'], o: { confidence?: Confidence; status?: ConstructionStatus; thirdParty?: boolean; actual?: LatLng[]; progressPct?: number } = {}): NewFeature {
  return {
    layer, name: `SAMPLE-${name}`, label: 'Development sample (fictional)', confidence: o.confidence ?? 'recorded', source: SOURCE,
    status: o.thirdParty ? 'Sample record' : 'Sample', constructionStatus: o.thirdParty ? undefined : o.status, geometry,
    actual: o.actual, progressPct: o.progressPct, details: { note: 'Fictional development sample' }, connectedTo: [], documents: [],
    thirdParty: o.thirdParty || undefined,
  };
}
const line = (...p: [number, number][]) => ({ kind: 'line' as const, path: path(...p) });
const at = (e: number, n: number) => ({ kind: 'point' as const, at: pt(e, n) });

export function devSampleFeatures(): NewFeature[] {
  return [
    // Company fiber network
    f('fiber_route', 'FC-1', line([-600, 0], [-200, 0], [0, 0], [400, 10], [800, 10]), { status: 'completed', confidence: 'field_verified' }),
    f('fiber_route', 'FC-2', line([0, 0], [0, 300], [10, 650]), { status: 'in_progress', confidence: 'recorded', actual: path([0, 0], [0, 180]), progressPct: 45 }),
    f('fiber_route', 'FC-3 (proposed)', line([800, 10], [800, 400], [1100, 420]), { status: 'planned', confidence: 'proposed' }),
    f('aerial', 'AE-1', line([-600, 60], [-300, 60], [-100, 60]), { status: 'completed' }),
    f('conduit', 'CD-1', line([-600, -18], [-200, -18], [0, -18], [400, -8]), { status: 'completed' }),
    f('duct_bank', 'DB-1', line([400, -8], [800, -8]), { status: 'completed', confidence: 'estimated' }),
    // Construction
    f('bore_path', 'BP-1', line([200, -120], [210, 0], [220, 140]), { status: 'scheduled', confidence: 'proposed' }),
    f('trench', 'TR-1', line([-400, 0], [-400, -200], [-250, -260]), { status: 'planned', confidence: 'proposed' }),
    f('excavation', 'EX-1', { kind: 'polygon', ring: path([180, -150], [240, -150], [240, -100], [180, -100]) }, { status: 'scheduled', confidence: 'proposed' }),
    f('boundary', 'PB-1', { kind: 'polygon', ring: path([-700, -320], [900, -320], [900, 700], [-700, 700]) }, { status: 'in_progress' }),
    // Other owners' recorded utilities (APWA colors)
    f('gas', 'GAS-1', line([-650, 35], [900, 35]), { thirdParty: true, confidence: 'recorded' }),
    f('water', 'WTR-1', line([-650, -45], [900, -45]), { thirdParty: true, confidence: 'estimated' }),
    f('sewer', 'SWR-1', line([60, -300], [60, 680]), { thirdParty: true }),
    f('electric', 'ELE-1', line([-650, 120], [900, 130]), { thirdParty: true, confidence: 'outdated' }),
    f('telecom', 'TEL-1', line([-80, -300], [-80, 680]), { thirdParty: true }),
    f('utility', 'UTL-1', line([500, -300], [520, 680]), { thirdParty: true, confidence: 'unknown' }),
    // Structures
    f('handhole', 'HH-1', at(0, -18), { status: 'completed' }),
    f('handhole', 'HH-2', at(400, -8), { status: 'completed' }),
    f('vault', 'VT-1', at(800, 10), { status: 'completed' }),
    f('pole', 'PL-1', at(-300, 60), { status: 'completed' }),
    f('pole', 'PL-2', at(-100, 60), { status: 'completed' }),
    f('cabinet', 'CB-1', at(-600, 0), { status: 'completed' }),
    f('splice_closure', 'SC-1', at(0, 0), { status: 'completed' }),
  ];
}
