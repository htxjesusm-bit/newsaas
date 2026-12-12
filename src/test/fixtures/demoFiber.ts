import type { Cable, Entry, FiberData, NetNode, RecordStatus, Splice, StrandRecord, TestRecord } from '@/core/fiber/types';
import { ago, day } from './demoDates';

/**
 * SAMPLE fiber records. Every cable, closure, splice and test result is invented for demonstration.
 * Nothing here describes a real network, and no test result is a certification.
 */
const L = 'c-lonestar';
const R = 'c-ridgeline';
let k = 0;
const eid = () => `fe-${++k}`;
const entry = (hoursAgo: number, by: string, text: string, kind: Entry['kind'] = 'note'): Entry => ({ id: eid(), at: ago(hoursAgo), by, text, kind });

function cable(c: Partial<Cable> & Pick<Cable, 'companyId' | 'id' | 'name' | 'fiberCount' | 'placement' | 'status'>): Cable {
  return {
    manufacturer: 'Sample Cable Co.', model: 'SLT-' + c.fiberCount, cableType: 'Loose tube, gel-free', owner: 'Customer-owned (sample)',
    specs: { 'Fiber type': 'G.652.D single-mode (sample)', 'Max pulling tension': '600 lbf (sample)', 'Min bend radius (installed)': '15 x OD (sample)' },
    installRecords: [], record: 'unconfirmed', recordNote: 'Sample record. Not field verified.', ...c,
  };
}
function node(n: Omit<NetNode, 'history' | 'photos' | 'diagramRevision' | 'record' | 'recordNote'> & Partial<NetNode>): NetNode {
  return { history: [], photos: [], diagramRevision: 'Rev A (sample)', record: 'unconfirmed', recordNote: 'Sample record. Not field verified.', ...n };
}
const splice = (s: Omit<Splice, 'id' | 'companyId' | 'method' | 'by' | 'date'> & Partial<Splice>): Splice => ({ id: `fs-${++k}`, companyId: L, method: 'Fusion', by: 'Sample splicer', date: day(-6), ...s });
const strand = (cableId: string, n: number, state: StrandRecord['state'], assignment?: string, note?: string): StrandRecord => ({ cableId, strand: n, state, assignment, note, by: 'Sample records', at: ago(72) });
const test = (t: Omit<TestRecord, 'companyId' | 'files' | 'review'> & Partial<TestRecord>): TestRecord => ({ companyId: L, files: [], review: 'unreviewed', ...t });

const ok: RecordStatus = 'verified';

const lonestarNodes: NetNode[] = [
  node({ id: 'n-cab-kh', companyId: L, projectId: 'p1', name: 'CAB-KH-01', kind: 'cabinet', gisName: 'CAB-KH-01', location: 'Katy Heights, west entrance', model: 'FDC 288-port (sample)', ports: 288, status: 'installed', record: ok, recordNote: 'Cabinet position and labeling confirmed by field visit (sample).', history: [entry(500, 'Sample crew', 'Cabinet set and labeled.', 'install')], diagramRevision: 'Rev B (sample)' }),
  node({ id: 'n-sc-kh1', companyId: L, projectId: 'p1', name: 'SC-KH-01', kind: 'closure', gisName: 'SC-KH-01', location: 'Handhole HH-KH-0102', model: 'Dome closure, 144F (sample)', ports: 6, status: 'spliced', recordNote: 'Splice records entered, test report not yet attached.', history: [entry(160, 'Sample splicer', 'Tube 1 fibers 1–5 spliced through to FC-KH-048-02.', 'install'), entry(150, 'Sample splicer', 'Fiber 5 splice marked pending re-do: high loss at trace.', 'maintenance')], diagramRevision: 'Rev A (sample)' }),
  node({ id: 'n-sc-kh2', companyId: L, projectId: 'p1', name: 'SC-KH-02', kind: 'closure', location: 'Planned, position not yet mapped', model: 'Dome closure, 48F (sample)', ports: 4, status: 'planned', record: 'incomplete', recordNote: 'No map position or splice plan recorded yet.' }),
  node({ id: 'n-sc-pe1', companyId: L, projectId: 'p3', name: 'SC-PE-01', kind: 'closure', gisName: 'SC-PE-01', location: 'Aerial, Pole PL-PE-004', model: 'Aerial closure, 96F (sample)', ports: 4, status: 'tested', record: ok, recordNote: 'Photographed and labeled in the field (sample).', history: [entry(300, 'Sample splicer', 'Aerial closure installed, strand-mounted.', 'install'), entry(120, 'Sample splicer', 'Sealed and photographed after splicing.', 'install')] }),
  node({ id: 'n-hub-pe', companyId: L, projectId: 'p3', name: 'HUB-PE-01', kind: 'hub', location: 'Pearland hub (not mapped)', model: 'Rack ODF (sample)', status: 'in_service', record: 'incomplete', recordNote: 'Hub location is not in the map records.' }),
  node({ id: 'n-cab-cy', companyId: L, projectId: 'p5', name: 'CAB-CY-01', kind: 'cabinet', gisName: 'CAB-CY-01', location: 'Cypress node site', model: 'Node cabinet (sample)', ports: 144, status: 'tested', record: ok, recordNote: 'Verified during node walkthrough (sample).', history: [entry(400, 'Sample crew', 'Node cabinet commissioned for splicing.', 'install')] }),
  node({ id: 'n-sc-cy1', companyId: L, projectId: 'p5', name: 'SC-CY-01', kind: 'closure', gisName: 'SC-CY-01', location: 'Cypress, handhole east of cabinet', model: 'Dome closure, 72F (sample)', ports: 4, status: 'tested', record: ok, recordNote: 'Spliced and tested (sample).', history: [entry(250, 'Sample splicer', 'All 12 tube-1 fibers spliced through.', 'install')] }),
  node({ id: 'n-sc-cy2', companyId: L, projectId: 'p5', name: 'SC-CY-02', kind: 'closure', gisName: 'SC-CY-02', location: 'Cypress, handhole north', model: 'Dome closure, 72F (sample)', ports: 4, status: 'tested', record: ok, recordNote: 'Spliced and tested (sample).', history: [] }),
  node({ id: 'n-sc-cy3', companyId: L, projectId: 'p5', name: 'SC-CY-03', kind: 'closure', gisName: 'SC-CY-03', location: 'Cypress, handhole south', model: 'Dome closure, 72F (sample)', ports: 4, status: 'installed', record: 'incomplete', recordNote: 'Awaiting splicing. No splice records.', history: [] }),
  node({ id: 'n-spl-kh', companyId: L, projectId: 'p1', name: 'SPL-KH-01', kind: 'splitter', location: 'Inside CAB-KH-01', model: '1x8 PLC splitter (sample)', status: 'installed', record: 'unconfirmed', recordNote: 'Splitter ratio from sample design. Not field verified.' }),
];

const lonestarCables: Cable[] = [
  cable({ id: 'cb-kh1', companyId: L, projectId: 'p1', name: 'FC-KH-144-01', fiberCount: 144, placement: 'Underground (conduit)', status: 'installing', originNodeId: 'n-cab-kh', destNodeId: 'n-sc-kh1', lengthFt: 1210, gisName: 'FC-KH-144-01', manufacturer: 'Sample Cable Co.', model: 'SLT-144-GF', record: ok, recordNote: 'Cable ID, count and route checked against reel tag in the field (sample).', installRecords: [entry(260, 'Sample foreman', 'Pulled 640 ft from CAB-KH-01 through conduit CD-KH-001.', 'install'), entry(120, 'Sample PM', 'Revision 2: route extended 90 ft to avoid conflict at crossing.', 'revision')] }),
  cable({ id: 'cb-kh2', companyId: L, projectId: 'p1', name: 'FC-KH-048-02', fiberCount: 48, placement: 'Underground (conduit)', status: 'planned', originNodeId: 'n-sc-kh1', destNodeId: 'n-sc-kh2', record: 'incomplete', recordNote: 'Route not mapped. Length not recorded.', cableType: 'Loose tube, gel-free', installRecords: [entry(100, 'Sample PM', 'Distribution cable planned between closures. Design only.', 'note')] }),
  cable({ id: 'cb-kh3', companyId: L, projectId: 'p1', name: 'FC-KH-012-D1', fiberCount: 12, placement: 'Underground (conduit)', status: 'planned', originNodeId: 'n-sc-kh2', originNote: 'SC-KH-02', destNote: 'Customer premises (not documented)', record: 'incomplete', recordNote: 'Destination not documented.' }),
  cable({ id: 'cb-co', companyId: L, projectId: 'p2', name: 'FC-CO-288-01', fiberCount: 288, placement: 'Underground (conduit)', status: 'planned', originNote: 'VT-CO-01 (vault, not a splice node)', destNote: 'VT-CO-02 (vault, not a splice node)', gisName: 'FC-CO-288-01', manufacturer: 'Sample Cable Co.', model: 'RIB-288', cableType: 'Rolled ribbon', record: 'unconfirmed', recordNote: 'Designed, not installed. Quantities from sample estimate.' }),
  cable({ id: 'cb-pe', companyId: L, projectId: 'p3', name: 'FC-PE-96-01', fiberCount: 96, placement: 'Aerial', status: 'installing', originNodeId: 'n-hub-pe', destNodeId: 'n-sc-pe1', lengthFt: 2260, gisName: 'FC-PE-96-01', cableType: 'ADSS (all-dielectric self-supporting)', model: 'ADSS-96', record: ok, recordNote: 'Verified during strand-and-lash inspection (sample).', installRecords: [entry(320, 'Sample foreman', 'Strand and lash complete through pole 5.', 'install')] }),
  cable({ id: 'cb-cy1', companyId: L, projectId: 'p5', name: 'FC-CY-072-01', fiberCount: 72, placement: 'Underground (conduit)', status: 'in_service', originNodeId: 'n-cab-cy', destNodeId: 'n-sc-cy1', lengthFt: 820, record: ok, recordNote: 'Spliced and tested end to end (sample).' }),
  cable({ id: 'cb-cy2', companyId: L, projectId: 'p5', name: 'FC-CY-072-02', fiberCount: 72, placement: 'Underground (conduit)', status: 'installed', originNodeId: 'n-sc-cy1', destNodeId: 'n-sc-cy2', lengthFt: 610, record: 'unconfirmed', recordNote: 'Installed. Splices at SC-CY-02 not yet recorded.' }),
  cable({ id: 'cb-to', companyId: L, projectId: 'p8', name: 'FC-TO-48-01', fiberCount: 48, placement: 'Aerial', status: 'planned', gisName: 'FC-TO-48-01', model: 'ADSS-48', cableType: 'ADSS (all-dielectric self-supporting)', record: 'unconfirmed', recordNote: 'Design record only.' }),
];

const lonestarSplices: Splice[] = [
  ...[1, 2, 3, 4].map((n) => splice({ nodeId: 'n-sc-kh1', a: { cableId: 'cb-kh1', strand: n }, b: { cableId: 'cb-kh2', strand: n }, lossDb: [0.03, 0.04, 0.05, 0.02][n - 1], tray: 'T1', record: ok })),
  splice({ nodeId: 'n-sc-kh1', a: { cableId: 'cb-kh1', strand: 5 }, b: { cableId: 'cb-kh2', strand: 5 }, lossDb: 0.31, tray: 'T1', record: 'unconfirmed', note: 'High loss reported. Re-splice pending.' }),
  splice({ nodeId: 'n-cab-kh', a: { cableId: 'cb-kh1', strand: 1 }, b: { termination: 'SPL-KH-01 input (1x8 splitter)' }, record: 'unconfirmed', date: day(-9) }),
  splice({ nodeId: 'n-cab-kh', a: { cableId: 'cb-kh1', strand: 2 }, b: { termination: 'ODF port 2 in CAB-KH-01' }, record: ok, date: day(-9) }),
  splice({ nodeId: 'n-sc-kh2', a: { cableId: 'cb-kh2', strand: 1 }, b: { cableId: 'cb-kh3', strand: 1 }, record: 'incomplete', note: 'Planned only.', date: day(7) }),
  ...Array.from({ length: 12 }, (_, i) => splice({ nodeId: 'n-sc-cy1', a: { cableId: 'cb-cy1', strand: i + 1 }, b: { cableId: 'cb-cy2', strand: i + 1 }, lossDb: 0.02 + (i % 4) * 0.01, tray: `T${Math.floor(i / 6) + 1}`, record: ok, date: day(-14) })),
  ...Array.from({ length: 12 }, (_, i) => splice({ nodeId: 'n-cab-cy', a: { cableId: 'cb-cy1', strand: i + 1 }, b: { termination: `ODF port ${i + 1} in CAB-CY-01` }, record: ok, date: day(-15) })),
  ...[1, 2, 3, 4, 5, 6].map((n) => splice({ nodeId: 'n-hub-pe', a: { cableId: 'cb-pe', strand: n }, b: { termination: `Hub ODF port ${n}` }, record: 'unconfirmed', date: day(-20) })),
  ...[1, 2, 3, 4].map((n) => splice({ nodeId: 'n-sc-pe1', a: { cableId: 'cb-pe', strand: n }, b: { termination: `Drop cable (strand ${n}, not documented)` }, lossDb: 0.04, record: ok, date: day(-4) })),
];

const lonestarStrands: StrandRecord[] = [
  strand('cb-kh1', 1, 'used', 'Splitter SPL-KH-01 feed'),
  strand('cb-kh1', 2, 'used', 'Backbone to ODF 2'),
  strand('cb-kh1', 6, 'reserved', 'Held for Gulf Coast Broadband expansion'),
  strand('cb-kh1', 7, 'damaged', undefined, 'Break reported during pull at crossing. Needs OTDR confirmation.'),
  strand('cb-kh1', 8, 'available'), strand('cb-kh1', 9, 'available'), strand('cb-kh1', 10, 'available'),
  strand('cb-kh1', 11, 'reserved', 'Spare, spliced later'), strand('cb-kh1', 12, 'available'),
  strand('cb-pe', 7, 'reserved', 'Utility Co-op SCADA'), strand('cb-pe', 8, 'reserved', 'Utility Co-op SCADA'),
  strand('cb-pe', 9, 'available'), strand('cb-pe', 10, 'available'),
  strand('cb-cy1', 13, 'available'), strand('cb-cy1', 14, 'available'), strand('cb-cy1', 15, 'damaged', undefined, 'Failed continuity during handoff (sample).'),
];

const lonestarTests: TestRecord[] = [
  test({ id: 'ft-1', cableId: 'cb-cy1', nodeId: 'n-sc-cy1', strands: '1–12', type: 'OTDR', date: day(-12), technician: 'Sample splicer A', wavelengthNm: 1550, resultDb: 0.19, lengthFt: 820, reported: 'meets_spec', specNote: 'Technician states within project limit of 0.35 dB/km (sample).', review: 'reviewed', reviewedBy: 'Sample PM', reviewedAt: ago(200), files: [{ name: 'CY-072-01_OTDR_1550.sor' }] }),
  test({ id: 'ft-2', cableId: 'cb-cy1', strands: '1–12', type: 'Insertion loss', date: day(-12), technician: 'Sample splicer A', wavelengthNm: 1310, resultDb: 0.42, reported: 'meets_spec', specNote: 'Within link budget stated on test sheet (sample).', review: 'unreviewed', files: [{ name: 'CY-072-01_ILM.pdf' }] }),
  test({ id: 'ft-3', cableId: 'cb-cy1', strands: '15', type: 'OTDR', date: day(-11), technician: 'Sample splicer B', wavelengthNm: 1550, reported: 'not_stated', specNote: 'No result stated. Trace shows event at approx. 410 ft according to note (sample).', files: [] }),
  test({ id: 'ft-4', cableId: 'cb-kh1', strands: '1–5', type: 'OTDR', date: day(-5), technician: 'Sample splicer C', wavelengthNm: 1310, resultDb: 0.61, lengthFt: 1210, reported: 'exceeds_spec', specNote: 'Fiber 5 splice reported above 0.1 dB limit (sample).', files: [{ name: 'KH-144-01_F1-5.sor' }] }),
  test({ id: 'ft-5', cableId: 'cb-pe', strands: '1–4', type: 'Power meter', date: day(-3), technician: 'Sample splicer A', wavelengthNm: 1550, resultDb: 3.1, reported: 'meets_spec', specNote: 'Reported against 4.5 dB budget (sample).', files: [] }),
];

const ridgelineNodes: NetNode[] = [
  node({ id: 'n-sc-bo1', companyId: R, projectId: 'r1', name: 'SC-BO-01', kind: 'closure', location: 'Aerial, span 14 (position not mapped)', model: 'Aerial closure, 144F (sample)', ports: 4, status: 'installed', record: 'incomplete', recordNote: 'No map position recorded.', history: [entry(90, 'Sample splicer', 'Closure installed, awaiting splice plan.', 'install')] }),
];
const ridgelineCables: Cable[] = [
  cable({ id: 'cb-bo', companyId: R, projectId: 'r1', name: 'FC-BO-144-01', fiberCount: 144, placement: 'Aerial', status: 'installing', destNodeId: 'n-sc-bo1', originNote: 'Boulder CO hub (not documented)', lengthFt: 3100, gisName: 'FC-BO-144-01', cableType: 'ADSS (all-dielectric self-supporting)', record: 'unconfirmed', recordNote: 'Sample record. Not field verified.', installRecords: [entry(180, 'Sample foreman', 'Strand and lash complete to span 14.', 'install')] }),
];
const ridgelineTests: TestRecord[] = [
  test({ id: 'ft-r1', companyId: R, cableId: 'cb-bo', strands: '1–12', type: 'OTDR', date: day(-6), technician: 'Sample splicer R', wavelengthNm: 1550, resultDb: 0.22, reported: 'meets_spec', specNote: 'Technician-reported only (sample).', files: [] }),
];

const DATA: Record<string, FiberData> = {
  [L]: { cables: lonestarCables, nodes: lonestarNodes, splices: lonestarSplices, strands: lonestarStrands, tests: lonestarTests },
  [R]: { cables: ridgelineCables, nodes: ridgelineNodes, splices: [], strands: [], tests: ridgelineTests },
};

export const fiberFor = (companyId: string): FiberData => structuredClone(DATA[companyId] ?? { cables: [], nodes: [], splices: [], strands: [], tests: [] });
