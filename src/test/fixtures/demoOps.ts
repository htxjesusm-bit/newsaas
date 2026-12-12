/**
 * DEMONSTRATION DATA ONLY. Fictional work orders, reports, issues and field logs.
 * Nothing here was recorded by a real crew.
 */
import type { DailyReport, FieldIssue, FieldLog, OpsData, OpsEntry, Production, WorkOrder } from '@/core/ops/types';
import { EMPTY_PRODUCTION } from '@/core/ops/types';
import { day, ago } from './demoDates';
import { uid } from '@/core/ids';

const hist = (hours: number, by: string, text: string): OpsEntry => ({ id: uid('oe'), at: ago(hours), by, text });
const prod = (p: Partial<Production>): Production => ({ ...EMPTY_PRODUCTION, ...p });

type WoSeed = Omit<WorkOrder, 'companyId' | 'history'> & { history?: OpsEntry[] };
const wo = (companyId: string, w: WoSeed): WorkOrder => ({ ...w, companyId, history: w.history ?? [hist(240, 'Dana Whitaker', 'Work order created (sample).')] });

function lonestar(): OpsData {
  const c = 'c-lonestar';
  const workOrders: WorkOrder[] = [
    wo(c, { id: 'wo1', code: 'WO-1041', projectId: 'p1', title: 'Bore 14 of 22: Mason Rd crossing', location: 'Mason Rd & Katy Heights Blvd', workType: 'Directional boring', instructions: 'Bore 4.5" HDPE under Mason Rd. Pothole both sides of the gas main record before launching. Confirm locate tickets are current. Pilot depth no shallower than 5 ft under pavement.', crewId: 'cr1', foreman: 'Marcus Reyes', equipment: ['Vermeer D24x40 drill (sample)', 'Locator', 'Vac trailer'], priority: 'high', dueDate: day(1), status: 'in_progress', plannedQty: 620, unit: 'ft', completedQty: 412, gisName: 'BP-KH-001' }),
    wo(c, { id: 'wo2', code: 'WO-1042', projectId: 'p1', title: 'Pothole utility crossings, Section 4', location: 'Katy Heights Section 4', workType: 'Potholing', instructions: 'Vacuum pothole the recorded gas main and unknown telecom crossing. Photograph each pothole with a tape measure for depth. Record GPS at each.', crewId: 'cr1', foreman: 'Marcus Reyes', equipment: ['Vac trailer', 'Locator'], priority: 'high', dueDate: day(2), status: 'scheduled', plannedQty: 6, unit: 'ea', completedQty: 0, gisName: 'GAS-KH-014' }),
    wo(c, { id: 'wo3', code: 'WO-1050', projectId: 'p2', title: 'Trench and 2" HDPE, I-45 mile 9–10', location: 'I-45 N frontage road', workType: 'Open trenching', instructions: 'Open trench 36" cover, install 2" HDPE, tracer wire, warning tape. Backfill and compact in 12" lifts. Confirm TxDOT permit is valid on site.', crewId: 'cr2', foreman: 'Dale Whitfield', equipment: ['Excavator', 'Trencher', 'Plate compactor'], priority: 'high', dueDate: day(6), status: 'blocked', plannedQty: 5200, unit: 'ft', completedQty: 2140, gisName: 'TR-CO-001', history: [hist(240, 'Dana Whitaker', 'Work order created (sample).'), hist(20, 'Dale Whitfield', 'Marked blocked: conduit on hand is short. See shortage.')] }),
    wo(c, { id: 'wo4', code: 'WO-1051', projectId: 'p2', title: 'Install vault VT-CO-02', location: 'I-45 N, mile 10.2', workType: 'Handhole installation', instructions: 'Set precast vault on compacted base per detail sheet. Verify elevation to the design benchmark.', crewId: 'cr2', foreman: 'Dale Whitfield', equipment: ['Excavator', 'Crane truck'], priority: 'normal', dueDate: day(9), status: 'scheduled', plannedQty: 1, unit: 'ea', completedQty: 0, gisName: 'VT-CO-02' }),
    wo(c, { id: 'wo5', code: 'WO-1060', projectId: 'p3', title: 'Strand and lash spans 28–40', location: 'Broadway St, Pearland', workType: 'Aerial / pole work', instructions: 'Strand and lash 96-ct cable on spans 28–40. Check pole-attachment heights. Stop work and report any pole with visible damage.', crewId: 'cr3', foreman: 'Tony Alvarado', equipment: ['Bucket truck', 'Lashing machine'], priority: 'normal', dueDate: day(3), status: 'in_progress', plannedQty: 3100, unit: 'ft', completedQty: 1980, gisName: 'FC-PE-96-01' }),
    wo(c, { id: 'wo6', code: 'WO-1070', projectId: 'p5', title: 'Splice closure SC-CY-03', location: 'Cypress node site', workType: 'Fiber splicing', instructions: 'Fusion splice per the splice plan. Record every splice and photograph the tray before closing.', crewId: 'cr4', foreman: 'Priya Nair', equipment: ['Fusion splicer', 'OTDR'], priority: 'normal', dueDate: day(2), status: 'in_progress', plannedQty: 72, unit: 'splices', completedQty: 48, gisName: 'SC-CY-03' }),
    wo(c, { id: 'wo7', code: 'WO-1071', projectId: 'p5', title: 'OTDR test, closures 8–10', location: 'Cypress node site', workType: 'Testing', instructions: 'Bidirectional OTDR on the strands listed on the test plan. Upload traces to the fiber testing records.', crewId: 'cr4', foreman: 'Priya Nair', equipment: ['OTDR'], priority: 'normal', dueDate: day(4), status: 'scheduled', plannedQty: 3, unit: 'closures', completedQty: 0 }),
    wo(c, { id: 'wo8', code: 'WO-1033', projectId: 'p4', title: 'Rock bore at business park lateral', location: '2400 Business Park Dr', workType: 'Directional boring', instructions: 'On hold until CO-014 is approved. Do not mobilize.', crewId: 'cr5', foreman: 'Sam Okafor', equipment: ['Rock drill head'], priority: 'high', dueDate: day(-3), status: 'blocked', plannedQty: 380, unit: 'ft', completedQty: 102 }),
    wo(c, { id: 'wo9', code: 'WO-1019', projectId: 'p1', title: 'Restore pavement, Section 2 crossings', location: 'Katy Heights Section 2', workType: 'Restoration', instructions: 'Asphalt patch to the city standard detail. Photograph before and after.', crewId: 'cr1', foreman: 'Marcus Reyes', equipment: ['Asphalt hot box'], priority: 'low', dueDate: day(-5), status: 'completed', plannedQty: 900, unit: 'sq ft', completedQty: 900 }),
  ];
  const reports: DailyReport[] = [
    { id: 'dr1', companyId: c, projectId: 'p1', workOrderId: 'wo1', crewId: 'cr1', date: day(-1), weather: 'Clear, 78°F', crewMembers: 'Marcus Reyes (foreman), 3 crew', locations: 'Mason Rd & Katy Heights Blvd', completed: 'Completed bore 14 pilot and reamed to 412 ft. Pulled 4.5" HDPE.', production: prod({ boreFt: 412, conduitFt: 412, laborHours: 36 }), materials: '4.5" HDPE 412 ft; drilling fluid 6 drums', delays: 'None.', obstacles: 'Pilot deflected near the recorded gas main; adjusted depth.', safety: 'Traffic control checked. No incidents.', notes: 'Ready for bore 15 tomorrow.', photos: [], status: 'submitted', author: 'Marcus Reyes', history: [hist(18, 'Marcus Reyes', 'Report submitted for review.')] },
    { id: 'dr2', companyId: c, projectId: 'p2', workOrderId: 'wo3', crewId: 'cr2', date: day(-1), weather: 'Overcast, 71°F', crewMembers: 'Dale Whitfield (foreman), 4 crew', locations: 'I-45 N frontage, mile 9.4–9.7', completed: 'Trenched and laid 2" HDPE until conduit ran out.', production: prod({ trenchFt: 640, conduitFt: 640, laborHours: 40 }), materials: '2" HDPE 640 ft', delays: 'Stopped 2 hours early: conduit shortage.', obstacles: 'None.', safety: 'Trench boxes used below 5 ft. No incidents.', notes: '', photos: [], status: 'approved', author: 'Dale Whitfield', review: { by: 'Carlos Mendoza', at: ago(14), decision: 'approved', comment: 'Quantities match the load tickets.' }, history: [hist(20, 'Dale Whitfield', 'Report submitted for review.'), hist(14, 'Carlos Mendoza', 'Approved: quantities match the load tickets.')] },
    { id: 'dr3', companyId: c, projectId: 'p3', workOrderId: 'wo5', crewId: 'cr3', date: day(-2), weather: 'Windy, 15 mph', crewMembers: 'Tony Alvarado (foreman), 2 crew', locations: 'Broadway St spans 28–33', completed: 'Strand and lash on 6 spans.', production: prod({ cableFt: 1180, laborHours: 24 }), materials: 'Lashing wire 2 coils', delays: 'Wind limited bucket work after 2 pm.', obstacles: '', safety: 'Observed one worker without a hard hat in the bucket area; corrected on site.', notes: '', photos: [], status: 'returned', author: 'Tony Alvarado', review: { by: 'Dana Whitaker', at: ago(30), decision: 'returned', comment: 'Add the pole numbers worked and the safety correction details.' }, history: [hist(44, 'Tony Alvarado', 'Report submitted for review.'), hist(30, 'Dana Whitaker', 'Returned: add the pole numbers worked and the safety correction details.')] },
    { id: 'dr4', companyId: c, projectId: 'p5', workOrderId: 'wo6', crewId: 'cr4', date: day(0), weather: 'Clear, 82°F', crewMembers: 'Priya Nair, 1 splicer', locations: 'Cypress node site', completed: 'Splicing in progress on SC-CY-03.', production: prod({ laborHours: 10 }), materials: '', delays: '', obstacles: '', safety: '', notes: 'Draft: finish after the last tray.', photos: [], status: 'draft', author: 'Priya Nair', history: [] },
  ];
  const issues: FieldIssue[] = [
    { id: 'is1', companyId: c, kind: 'Unexpected utility', severity: 'high', projectId: 'p1', workOrderId: 'wo1', description: 'Pilot bore touched an unmarked line near Mason Rd. Work stopped. Line type and owner are not known.', gps: { lat: 29.7861, lng: -95.8239, accuracyM: 6 }, status: 'open', reportedBy: 'Marcus Reyes', at: ago(30), photos: [], history: [hist(30, 'Marcus Reyes', 'Issue reported from the field.')] },
    { id: 'is2', companyId: c, kind: 'Work stoppage', severity: 'high', projectId: 'p2', workOrderId: 'wo3', description: 'Trenching stopped: 2" HDPE conduit shortage (4,200 ft on hand of 12,000 ft needed).', status: 'acknowledged', reportedBy: 'Dale Whitfield', at: ago(20), photos: [], history: [hist(20, 'Dale Whitfield', 'Issue reported from the field.'), hist(16, 'Carlos Mendoza', 'Acknowledged. PO-2291 is pending approval.')] },
    { id: 'is3', companyId: c, kind: 'Equipment failure', severity: 'medium', projectId: 'p3', description: 'Lashing machine drive belt failed on span 31. Replacement belt ordered.', status: 'resolved', reportedBy: 'Tony Alvarado', at: ago(70), photos: [], resolution: 'Belt replaced from yard stock the next morning.', history: [hist(70, 'Tony Alvarado', 'Issue reported from the field.'), hist(50, 'Dana Whitaker', 'Resolved: belt replaced.')] },
    { id: 'is4', companyId: c, kind: 'Access problem', severity: 'low', projectId: 'p5', description: 'Gate to the Cypress node site locked after 5 pm. Key holder not reachable.', status: 'open', reportedBy: 'Priya Nair', at: ago(6), photos: [], history: [hist(6, 'Priya Nair', 'Issue reported from the field.')] },
  ];
  const logs: FieldLog[] = [
    { id: 'lg1', companyId: c, kind: 'measurement', projectId: 'p1', workOrderId: 'wo1', text: 'Pilot depth at Mason Rd centerline', value: '6.2 ft', at: ago(26), by: 'Marcus Reyes' },
    { id: 'lg2', companyId: c, kind: 'gps', projectId: 'p1', workOrderId: 'wo1', text: 'Bore 14 exit pit', gps: { lat: 29.7864, lng: -95.8233, accuracyM: 4 }, at: ago(25), by: 'Marcus Reyes' },
    { id: 'lg3', companyId: c, kind: 'note', projectId: 'p2', text: 'Rocky layer at about 4 ft near station 52+00. May need rock saw.', at: ago(40), by: 'Dale Whitfield', forPm: true },
    { id: 'lg4', companyId: c, kind: 'note', projectId: 'p5', workOrderId: 'wo6', text: 'Tray 3 splice loss readings look high on strand 14. Re-splice planned.', at: ago(8), by: 'Priya Nair' },
  ];
  return { workOrders, reports, issues, logs };
}

function ridgeline(): OpsData {
  const c = 'c-ridgeline';
  return {
    workOrders: [
      wo(c, { id: 'rwo1', code: 'WO-201', projectId: 'r1', title: 'Strand and lash, poles 120–150', location: 'Arapahoe Ave', workType: 'Aerial / pole work', instructions: 'Strand and lash after make-ready is signed off for each pole.', crewId: 'rc1', foreman: 'Hannah Brooks', equipment: ['Bucket truck'], priority: 'normal', dueDate: day(5), status: 'in_progress', plannedQty: 2800, unit: 'ft', completedQty: 1300 }),
      wo(c, { id: 'rwo2', code: 'WO-202', projectId: 'r2', title: 'Pothole conflict points, Colfax', location: 'E Colfax Ave', workType: 'Potholing', instructions: 'Verify the suspected utility conflict before any boring.', crewId: 'rc2', foreman: 'Luis Ortega', equipment: ['Vac trailer'], priority: 'high', dueDate: day(2), status: 'scheduled', plannedQty: 4, unit: 'ea', completedQty: 0 }),
    ],
    reports: [
      { id: 'rdr1', companyId: c, projectId: 'r1', workOrderId: 'rwo1', crewId: 'rc1', date: day(-1), weather: 'Clear, 55°F', crewMembers: 'Hannah Brooks, 3 crew', locations: 'Arapahoe Ave poles 120–128', completed: 'Strand and lash on 8 spans.', production: prod({ cableFt: 960, laborHours: 28 }), materials: '', delays: 'None.', obstacles: '', safety: 'No incidents.', notes: '', photos: [], status: 'submitted', author: 'Hannah Brooks', history: [hist(16, 'Hannah Brooks', 'Report submitted for review.')] },
    ],
    issues: [
      { id: 'ris1', companyId: c, kind: 'Unexpected utility', severity: 'medium', projectId: 'r2', description: 'Suspected conflict on the bore path. Pothole verification needed.', status: 'open', reportedBy: 'Luis Ortega', at: ago(12), photos: [], history: [hist(12, 'Luis Ortega', 'Issue reported from the field.')] },
    ],
    logs: [],
  };
}

export const opsFor = (companyId: string): OpsData => structuredClone(companyId === 'c-lonestar' ? lonestar() : companyId === 'c-ridgeline' ? ridgeline() : { workOrders: [], reports: [], issues: [], logs: [] });
