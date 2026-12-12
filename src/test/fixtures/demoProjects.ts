/**
 * DEMONSTRATION DATA ONLY. Fictional projects, people, permits and documents.
 * No record here comes from a real agency, utility or customer.
 */
import type { DocCategory, Project, ProjectDocument, ProjectPlan, Requirement, Risk, StaffMember } from '@/core/data/types';
import { day, ago } from './demoDates';
import { buildPhases, reqOf } from '@/core/projects/templates';
import { addDays } from '@/core/format';
import { uid } from '@/core/ids';

export type ProjectDetail = Pick<Project, 'stage' | 'startDate' | 'address' | 'gps' | 'scope' | 'contractValueUsd' | 'managerId'>;
export type BaseProject = Omit<Project, keyof ProjectDetail>;

export const STAFF: StaffMember[] = [
  { id: 'st-ls-1', companyId: 'c-lonestar', name: 'Jordan Ellis', title: 'Owner', canManageProjects: true },
  { id: 'st-ls-2', companyId: 'c-lonestar', name: 'Dana Whitaker', title: 'Senior Project Manager', canManageProjects: true },
  { id: 'st-ls-3', companyId: 'c-lonestar', name: 'Carlos Mendoza', title: 'Project Manager', canManageProjects: true },
  { id: 'st-ls-4', companyId: 'c-lonestar', name: 'Rachel Kim', title: 'Project Coordinator', canManageProjects: false },
  { id: 'st-ls-5', companyId: 'c-lonestar', name: 'Marcus Reyes', title: 'Bore Foreman', canManageProjects: false },
  { id: 'st-ls-6', companyId: 'c-lonestar', name: 'Dale Whitfield', title: 'Trench Foreman', canManageProjects: false },
  { id: 'st-ls-7', companyId: 'c-lonestar', name: 'Tony Alvarado', title: 'Aerial Foreman', canManageProjects: false },
  { id: 'st-ls-8', companyId: 'c-lonestar', name: 'Priya Nair', title: 'Lead Splicer', canManageProjects: false },
  { id: 'st-ls-9', companyId: 'c-lonestar', name: 'Sam Okafor', title: 'Bore Foreman', canManageProjects: false },
  { id: 'st-rt-1', companyId: 'c-ridgeline', name: 'Jordan Ellis', title: 'Project Manager', canManageProjects: true },
  { id: 'st-rt-2', companyId: 'c-ridgeline', name: 'Megan Torres', title: 'Project Coordinator', canManageProjects: false },
  { id: 'st-rt-3', companyId: 'c-ridgeline', name: 'Hannah Brooks', title: 'Aerial Foreman', canManageProjects: false },
  { id: 'st-rt-4', companyId: 'c-ridgeline', name: 'Luis Ortega', title: 'Bore Foreman', canManageProjects: false },
];

const sc = (_unused: string, start: number, stage: ProjectDetail['stage'], rest: Omit<ProjectDetail, 'stage' | 'startDate'>): ProjectDetail => ({ stage, startDate: day(start), ...rest });

export const PROJECT_DETAILS: Record<string, ProjectDetail> = {
  p1: sc('', -60, 'in_progress', { address: 'Katy Heights Blvd & Mason Rd, Katy, TX 77494', gps: { lat: 29.7858, lng: -95.8244 }, contractValueUsd: 1_420_000, managerId: 'st-ls-2', scope: 'Directional boring and fiber placement for 22 bores across Katy Heights Phase 2, including handholes and restoration.' }),
  p2: sc('', -35, 'in_progress', { address: 'I-45 N frontage road, Conroe, TX 77301', gps: { lat: 30.3119, lng: -95.4561 }, contractValueUsd: 2_150_000, managerId: 'st-ls-3', scope: 'Open trench and conduit backbone along the I-45 corridor, miles 6 to 14, with 288-count cable.' }),
  p3: sc('', -50, 'in_progress', { address: 'Broadway St & Hwy 288, Pearland, TX 77581', gps: { lat: 29.5636, lng: -95.286 }, contractValueUsd: 640_000, managerId: 'st-ls-2', scope: 'Aerial strand and lash on existing co-op poles with make-ready coordination.' }),
  p4: sc('', -30, 'on_hold', { address: '2400 Business Park Dr, Sugar Land, TX 77478', gps: { lat: 29.6197, lng: -95.6349 }, contractValueUsd: 385_000, managerId: 'st-ls-3', scope: 'Lateral fiber installation to a business park. Paused for rock excavation change order.' }),
  p5: sc('', -25, 'in_progress', { address: 'Cypress Creek node site, Cypress, TX 77429', gps: { lat: 29.9691, lng: -95.6972 }, contractValueUsd: 310_000, managerId: 'st-ls-2', scope: 'Fusion splicing and acceptance testing of 24 closures.' }),
  r1: sc('', -45, 'in_progress', { address: 'Arapahoe Ave corridor, Boulder, CO 80302', gps: { lat: 40.015, lng: -105.2705 }, contractValueUsd: 760_000, managerId: 'st-rt-1', scope: 'Aerial rebuild including make-ready and strand and lash for 310 poles.' }),
  r2: sc('', -28, 'in_progress', { address: 'E Colfax Ave, Aurora, CO 80010', gps: { lat: 39.7402, lng: -104.8301 }, contractValueUsd: 540_000, managerId: 'st-rt-1', scope: 'Directional boring conduit through the business district.' }),
};

export const EXTRA_PROJECTS: Record<string, Project[]> = {
  'c-lonestar': [
    { id: 'p6', companyId: 'c-lonestar', name: 'Montgomery County Fiber Ring', client: 'Montgomery County Digital Authority', location: 'Montgomery, TX', workType: 'Underground Trench', status: 'on_track', stage: 'planning', progress: 4, startDate: day(21), dueDate: day(150), address: 'County Road 105, Montgomery, TX 77356', gps: { lat: 30.3883, lng: -95.6961 }, scope: '14-segment underground ring with 6 private-easement parcels and one railroad crossing.', contractValueUsd: 3_200_000, managerId: 'st-ls-3', nextAction: 'Finish easement acquisition' },
    { id: 'p7', companyId: 'c-lonestar', name: 'Spring Creek Subdivision FTTH', client: 'Gulf Coast Broadband', location: 'Spring, TX', workType: 'Directional Boring', status: 'on_track', stage: 'awaiting_approval', progress: 0, startDate: day(14), dueDate: day(75), address: 'Spring Creek Pkwy, Spring, TX 77379', gps: { lat: 30.0799, lng: -95.4172 }, scope: 'Residential fiber-to-the-home build with directional boring.', contractValueUsd: 880_000, managerId: 'st-ls-2', nextAction: 'Chase customer notice to proceed' },
    { id: 'p8', companyId: 'c-lonestar', name: 'Tomball Middle Mile', client: 'Metro Fiber Partners', location: 'Tomball, TX', workType: 'Aerial', status: 'on_track', stage: 'ready', progress: 0, startDate: day(5), dueDate: day(45), address: 'FM 2920, Tomball, TX 77375', gps: { lat: 30.0972, lng: -95.6161 }, scope: 'Aerial middle-mile fiber on existing utility poles.', contractValueUsd: 540_000, managerId: 'st-ls-3', nextAction: 'Schedule crew mobilization' },
    { id: 'p9', companyId: 'c-lonestar', name: 'Humble Office Park Lateral', client: 'Lone Star Utilities Co-op', location: 'Humble, TX', workType: 'Fiber Install', status: 'on_track', stage: 'completed', progress: 100, startDate: day(-110), dueDate: day(-12), address: 'Will Clayton Pkwy, Humble, TX 77338', gps: { lat: 29.9988, lng: -95.2621 }, scope: 'Fiber lateral to an office park. Construction complete.', contractValueUsd: 228_000, managerId: 'st-ls-2' },
  ],
  'c-ridgeline': [],
};

const doc = (name: string, category: DocCategory, revs: Array<[number, string, string?]>): ProjectDocument => ({
  id: uid('dc'), name, category,
  revisions: revs.map(([off, by, note], i) => ({ rev: i + 1, uploadedAt: ago(-off * 24), uploadedBy: by, note })),
});
const risk = (kind: Risk['kind'], title: string, detail: string, severity: Risk['severity'], status: Risk['status'], hours: number, owner?: string): Risk =>
  ({ id: uid('rk'), kind, title, detail, severity, status, owner, createdAt: ago(hours) });
const act = (hours: number, by: string, text: string) => ({ id: uid('ac'), at: ago(hours), by, text });
const rq = (...a: Parameters<typeof reqOf>) => reqOf(...a);
const due = (n: number) => day(n);

interface Seed {
  reqs: Requirement[];
  docs: ProjectDocument[];
  risks?: Risk[];
  qty: Array<[string, string, number, number]>;
  milestones: Array<[string, number, boolean]>;
  team: Array<[string, string]>;
  activity: Array<[number, string, string]>;
}

const SEEDS: Record<string, Seed> = {
  p1: {
    reqs: [rq('Contract', 'Executed contract on file', 'complete'), rq('Permit', 'City of Katy ROW permit', 'complete'), rq('Easement', 'Private easement, Mason Rd parcel', 'complete'), rq('Utility Locate', '811 ticket, Section 4', 'pending', due(1), 'Dana Whitaker'), rq('Site Inspection', 'Pre-bore site inspection, Section 4', 'complete'), rq('Approval', 'Customer approval, Section 4 route', 'complete')],
    docs: [doc('Executed Contract', 'Contracts', [[-60, 'Dana Whitaker']]), doc('Katy Heights Bore Plan', 'Plans', [[-58, 'Dana Whitaker', 'Initial issue'], [-30, 'Dana Whitaker', 'Added Section 4 crossings']]), doc('ROW Permit, City of Katy', 'Permits', [[-55, 'Rachel Kim']])],
    risks: [risk('Delay', 'Rain forecast Thursday and Friday', 'Bore pits may flood. Consider shifting Section 4 start.', 'low', 'open', 20, 'Dana Whitaker')],
    qty: [['HDD bore footage', 'ft', 18400, 12450], ['Fiber cable placed', 'ft', 18400, 9800]],
    milestones: [['Sections 1 to 3 complete', -10, true], ['Section 4 crossings complete', 14, false], ['Substantial completion', 34, false]],
    team: [['Dana Whitaker', 'Project Manager'], ['Marcus Reyes', 'Bore Foreman']],
    activity: [[3, 'Marcus Reyes', 'Bore 14 of 22 completed.'], [30, 'Dana Whitaker', 'Section 3 as-built redlines requested.']],
  },
  p2: {
    reqs: [rq('Contract', 'Executed contract on file', 'complete'), rq('Permit', 'TxDOT ROW permit renewal', 'pending', due(3), 'Carlos Mendoza'), rq('Right-of-Way', 'Conroe ISD crossing easement', 'missing', due(-2), 'Carlos Mendoza'), rq('Utility Locate', '811 ticket, miles 9 to 11', 'pending', due(1), 'Dale Whitfield'), rq('Site Inspection', 'Environmental check, creek crossing', 'complete'), rq('Materials', 'HDPE conduit delivery', 'pending', due(5))],
    docs: [doc('Executed Contract', 'Contracts', [[-35, 'Carlos Mendoza']]), doc('I-45 Corridor Drawings', 'Drawings', [[-34, 'Carlos Mendoza'], [-14, 'Carlos Mendoza', 'Revised for creek crossing'], [-3, 'Carlos Mendoza', 'Rev for ISD parcel']]), doc('TxDOT ROW Permit', 'Permits', [[-34, 'Rachel Kim']])],
    risks: [risk('Utility Conflict', 'Possible gas line conflict near mile 10', 'Record drawings show a gas main near the route. Position is unverified and must be confirmed by locate and potholing.', 'high', 'open', 30, 'Dale Whitfield'), risk('Material Shortage', '2" HDPE conduit short for next week', 'Only 4,200 ft on hand of 12,000 ft needed.', 'high', 'mitigating', 48, 'Carlos Mendoza'), risk('Unresolved Approval', 'TxDOT permit expires in 3 days', 'Renewal submitted, awaiting agency response.', 'medium', 'open', 9, 'Carlos Mendoza')],
    qty: [['Trench footage', 'ft', 52800, 21600], ['Conduit installed', 'ft', 52800, 19000]],
    milestones: [['Miles 6 to 9 complete', -5, true], ['Miles 9 to 12 complete', 20, false], ['Cable pull complete', 45, false]],
    team: [['Carlos Mendoza', 'Project Manager'], ['Dale Whitfield', 'Trench Foreman']],
    activity: [[6, 'Dale Whitfield', 'Trench crew set conduit through mile 8.'], [48, 'Carlos Mendoza', 'Conduit order escalated to supplier.']],
  },
  p3: {
    reqs: [rq('Contract', 'Executed contract on file', 'complete'), rq('Permit', 'Pole attachment agreement', 'complete'), rq('Approval', 'Make-ready completed', 'complete'), rq('Site Inspection', 'Pole attachment inspection', 'pending', due(1), 'Tony Alvarado')],
    docs: [doc('Pole Attachment Agreement', 'Permits', [[-50, 'Rachel Kim']]), doc('Pearland Aerial Route', 'Plans', [[-49, 'Dana Whitaker']])],
    qty: [['Strand & lash', 'ft', 31000, 25700], ['Poles made ready', 'ea', 142, 118]],
    milestones: [['Make-ready complete', -20, true], ['Substantial completion', 12, false]],
    team: [['Dana Whitaker', 'Project Manager'], ['Tony Alvarado', 'Aerial Foreman']],
    activity: [[5, 'Tony Alvarado', 'Span 30 lashed. Moving to span 31.']],
  },
  p4: {
    reqs: [rq('Contract', 'Executed contract on file', 'complete'), rq('Permit', 'City of Sugar Land permit', 'complete'), rq('Approval', 'Change order CO-014 approval', 'pending', due(-1), 'Jordan Ellis'), rq('Utility Locate', 'Re-locate after rock discovery', 'missing', due(2), 'Carlos Mendoza')],
    docs: [doc('Sugar Land Lateral Plans', 'Plans', [[-30, 'Carlos Mendoza']]), doc('CO-014 Rock Excavation', 'Attachments', [[-4, 'Sam Okafor', 'Submitted for approval']])],
    risks: [risk('Delay', 'Rock excavation stopped boring', 'Crews hit rock; method change requires CO-014.', 'high', 'open', 50, 'Jordan Ellis'), risk('Unresolved Approval', 'CO-014 awaiting decision', 'Bore Crew B is on standby until approved.', 'high', 'open', 40, 'Jordan Ellis')],
    qty: [['Bore footage', 'ft', 6200, 1700]],
    milestones: [['Rock excavation plan approved', -1, false], ['Lateral complete', -3, false]],
    team: [['Carlos Mendoza', 'Project Manager'], ['Sam Okafor', 'Bore Foreman']],
    activity: [[40, 'Sam Okafor', 'Work stopped: rock at bore 6.'], [2, 'Carlos Mendoza', 'Customer asked for updated schedule.']],
  },
  p5: {
    reqs: [rq('Contract', 'Executed contract on file', 'complete'), rq('Approval', 'Customer closure plan approval', 'complete'), rq('Site Inspection', 'Cabinet site inspection', 'complete'), rq('Materials', 'Splice closures (48F)', 'pending', due(6))],
    docs: [doc('Splice Plan', 'Plans', [[-25, 'Priya Nair'], [-8, 'Priya Nair', 'Closures 8 to 12 updated']])],
    qty: [['Splices completed', 'ea', 1152, 632], ['Closures finished', 'ea', 24, 13]],
    milestones: [['Closures 1 to 12 spliced', -4, true], ['All closures tested', 21, false]],
    team: [['Dana Whitaker', 'Project Manager'], ['Priya Nair', 'Lead Splicer']],
    activity: [[4, 'Priya Nair', 'Closure 12 fusion splicing underway.']],
  },
  p6: {
    reqs: [rq('Contract', 'Executed master contract', 'complete'), rq('Permit', 'County ROW permits, 14 segments', 'pending', due(25), 'Carlos Mendoza'), rq('Easement', 'Private easements, 6 parcels', 'missing', due(20), 'Carlos Mendoza'), rq('Right-of-Way', 'Railroad crossing permit', 'missing', due(30), 'Carlos Mendoza'), rq('Utility Locate', 'Design-stage 811 locate', 'missing', due(28)), rq('Site Inspection', 'Route survey and site walk', 'pending', due(10), 'Rachel Kim'), rq('Approval', 'Customer design approval', 'pending', due(14), 'Carlos Mendoza'), rq('Materials', 'Long-lead conduit and cable order', 'missing', due(12))],
    docs: [doc('Master Contract', 'Contracts', [[-12, 'Carlos Mendoza']]), doc('Preliminary Route Drawings', 'Drawings', [[-9, 'Carlos Mendoza'], [-2, 'Carlos Mendoza', 'Updated parcel list']])],
    risks: [risk('Missing Information', 'Railroad crossing requirements unknown', 'Railroad contact has not provided crossing specifications.', 'medium', 'open', 60, 'Carlos Mendoza')],
    qty: [['Trench footage', 'ft', 211000, 0]],
    milestones: [['Easements secured', 20, false], ['Notice to proceed', 21, false], ['Construction complete', 140, false]],
    team: [['Carlos Mendoza', 'Project Manager'], ['Rachel Kim', 'Project Coordinator']],
    activity: [[60, 'Carlos Mendoza', 'Project created from executed contract.']],
  },
  p7: {
    reqs: [rq('Contract', 'Executed contract on file', 'complete'), rq('Permit', 'HOA and MUD access agreement', 'pending', due(9), 'Dana Whitaker'), rq('Approval', 'Customer notice to proceed', 'pending', due(10), 'Dana Whitaker'), rq('Utility Locate', '811 ticket', 'missing', due(11)), rq('Site Inspection', 'Pre-construction walk', 'complete'), rq('Easement', 'Utility easement confirmation', 'complete'), rq('Right-of-Way', 'County ROW permit', 'pending', due(-1), 'Rachel Kim')],
    docs: [doc('Contract', 'Contracts', [[-20, 'Dana Whitaker']]), doc('Subdivision Plat', 'Drawings', [[-18, 'Rachel Kim']])],
    risks: [risk('Unresolved Approval', 'County ROW permit is late', 'Permit was due yesterday and is not yet issued.', 'medium', 'open', 24, 'Rachel Kim')],
    qty: [['Bore footage', 'ft', 24000, 0]],
    milestones: [['Notice to proceed', 10, false], ['First bore', 16, false]],
    team: [['Dana Whitaker', 'Project Manager']],
    activity: [[24, 'Rachel Kim', 'County permit status checked. Still in review.']],
  },
  p8: {
    reqs: [rq('Contract', 'Executed contract on file', 'complete'), rq('Permit', 'Pole attachment agreement', 'complete'), rq('Approval', 'Make-ready completed', 'complete'), rq('Utility Locate', 'Ground-disturbance review', 'complete'), rq('Site Inspection', 'Route walk-through', 'complete'), rq('Materials', 'Strand, cable and hardware delivered', 'complete')],
    docs: [doc('Route Plan', 'Plans', [[-14, 'Carlos Mendoza']]), doc('Pole Attachment Agreement', 'Permits', [[-12, 'Rachel Kim']])],
    qty: [['Strand & lash', 'ft', 38000, 0]],
    milestones: [['Crew mobilization', 5, false], ['Substantial completion', 40, false]],
    team: [['Carlos Mendoza', 'Project Manager']],
    activity: [[8, 'Carlos Mendoza', 'All requirements complete. Marked ready for construction.']],
  },
  p9: {
    reqs: [rq('Contract', 'Executed contract on file', 'complete'), rq('Permit', 'City permit', 'complete'), rq('Site Inspection', 'Final inspection', 'complete')],
    docs: [doc('As-built Drawings', 'Drawings', [[-14, 'Dana Whitaker']])],
    qty: [['Cable placed', 'ft', 9800, 9800]],
    milestones: [['Final acceptance', -12, true]],
    team: [['Dana Whitaker', 'Project Manager']],
    activity: [[300, 'Dana Whitaker', 'Project closed out.']],
  },
  r1: {
    reqs: [rq('Permit', 'Utility pole attachment permits', 'complete'), rq('Approval', 'Make-ready sign-off', 'pending', due(3), 'Jordan Ellis'), rq('Site Inspection', 'Pole loading analysis', 'complete')],
    docs: [doc('Aerial Route Plan', 'Plans', [[-45, 'Jordan Ellis']])],
    qty: [['Strand & lash', 'ft', 46000, 21600]],
    milestones: [['Make-ready complete', 12, false], ['Rebuild complete', 40, false]],
    team: [['Jordan Ellis', 'Project Manager'], ['Hannah Brooks', 'Aerial Foreman']],
    activity: [[7, 'Hannah Brooks', 'Strand and lash through pole 150.']],
  },
  r2: {
    reqs: [rq('Permit', 'City of Aurora ROW permit', 'complete'), rq('Approval', 'Customer route approval', 'complete'), rq('Utility Locate', 'Utility potholing verification', 'missing', due(-1), 'Luis Ortega'), rq('Materials', '1.25" conduit', 'pending', due(7))],
    docs: [doc('Aurora Bore Plan', 'Plans', [[-28, 'Jordan Ellis']])],
    risks: [risk('Utility Conflict', 'Possible utility conflict on bore path', 'Record drawings are unclear near E Colfax. Potholing is required before boring.', 'high', 'open', 5, 'Luis Ortega')],
    qty: [['Bore footage', 'ft', 14500, 4900]],
    milestones: [['Potholing complete', 3, false], ['Conduit complete', 25, false]],
    team: [['Jordan Ellis', 'Project Manager'], ['Luis Ortega', 'Bore Foreman']],
    activity: [[5, 'Luis Ortega', 'Bore Crew 1 on standby pending potholing.']],
  },
};

export function buildPlan(project: Project): ProjectPlan {
  const seed = SEEDS[project.id];
  if (!seed) return { phases: buildPhases(project.startDate, project.dueDate, project.progress), milestones: [], quantities: [], requirements: [], documents: [], risks: [], team: [], activity: [] };
  return {
    phases: buildPhases(project.startDate, project.dueDate, project.progress),
    milestones: seed.milestones.map(([title, off, done]) => ({ id: uid('ms'), title, date: addDays(day(0), off), done })),
    quantities: seed.qty.map(([item, unit, target, actual]) => ({ id: uid('qt'), item, unit, target, actual })),
    requirements: seed.reqs,
    documents: seed.docs,
    risks: seed.risks ?? [],
    team: seed.team.map(([name, role]) => ({ id: uid('tm'), staffId: STAFF.find((s) => s.name === name && s.companyId === project.companyId)?.id, name, role })),
    activity: seed.activity.map(([h, by, text]) => act(h, by, text)),
  };
}
