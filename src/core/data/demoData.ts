import { fiberFor } from './demoFiber';
import { gisFor } from './demoGis';
import { opsFor } from './demoOps';
/**
 * DEMONSTRATION DATA ONLY. Fictional companies, people and numbers used to exercise
 * the interface. Nothing here is read from or written to a real backend.
 */
import type { Company, Membership, User, DashboardData } from './types';
import { day, ago } from './demoDates';
import { defaultAi } from '@/core/ai/findings';
import { resourcesFor } from './demoResources';
import { buildPlan, EXTRA_PROJECTS, PROJECT_DETAILS, STAFF, type BaseProject } from './demoProjects';

type BaseDashboard = Omit<DashboardData, 'projects' | 'plans' | 'staff' | 'gis' | 'fiber' | 'ops' | 'resources' | 'ai'> & { projects: BaseProject[] };

export const DEMO_USER: User = { id: 'u1', name: 'Jordan Ellis', email: 'jordan@example.com' };

export const DEMO_COMPANIES: Company[] = [
  { id: 'c-lonestar', name: 'Lone Star Fiber Construction', location: 'Houston, TX', accentInitials: 'LS' },
  { id: 'c-ridgeline', name: 'Ridgeline Telecom Contractors', location: 'Denver, CO', accentInitials: 'RT' },
];

export const DEMO_MEMBERSHIPS: Membership[] = [
  { userId: 'u1', companyId: 'c-lonestar', role: 'owner' },
  { userId: 'u1', companyId: 'c-ridgeline', role: 'project_manager' },
];

const lonestar: BaseDashboard = {
  backlogUsd: 4_820_000,
  receivablesUsd: 612_400,
  projects: [
    { id: 'p1', companyId: 'c-lonestar', name: 'Katy Heights FTTH Phase 2', client: 'Gulf Coast Broadband', location: 'Katy, TX', workType: 'Directional Boring', status: 'on_track', progress: 68, dueDate: day(34), nextAction: 'Schedule bore crew for Section 4 crossings' },
    { id: 'p2', companyId: 'c-lonestar', name: 'I-45 Corridor Backbone', client: 'Metro Fiber Partners', location: 'Conroe, TX', workType: 'Underground Trench', status: 'at_risk', progress: 41, dueDate: day(52), nextAction: 'Resolve conduit shortage before Monday' },
    { id: 'p3', companyId: 'c-lonestar', name: 'Pearland Aerial Strand & Lash', client: 'Lone Star Utilities Co-op', location: 'Pearland, TX', workType: 'Aerial', status: 'on_track', progress: 83, dueDate: day(12), nextAction: 'Request pole-attachment inspection' },
    { id: 'p4', companyId: 'c-lonestar', name: 'Sugar Land Business Park Lateral', client: 'Gulf Coast Broadband', location: 'Sugar Land, TX', workType: 'Fiber Install', status: 'delayed', progress: 27, dueDate: day(-3), nextAction: 'Approve change order CO-014 to restart work' },
    { id: 'p5', companyId: 'c-lonestar', name: 'Cypress Node Splicing & Test', client: 'Metro Fiber Partners', location: 'Cypress, TX', workType: 'Splicing & Testing', status: 'on_track', progress: 55, dueDate: day(21) },
  ],
  deadlines: [
    { id: 'd1', companyId: 'c-lonestar', title: 'Pole attachment inspection', projectId: 'p3', date: day(1), kind: 'Inspection' },
    { id: 'd2', companyId: 'c-lonestar', title: 'TxDOT right-of-way permit renewal', projectId: 'p2', date: day(3), kind: 'Permit' },
    { id: 'd3', companyId: 'c-lonestar', title: 'HDPE conduit delivery', projectId: 'p2', date: day(5), kind: 'Delivery' },
    { id: 'd4', companyId: 'c-lonestar', title: 'Progress invoice #7', projectId: 'p1', date: day(8), kind: 'Billing' },
    { id: 'd5', companyId: 'c-lonestar', title: 'Pearland substantial completion', projectId: 'p3', date: day(12), kind: 'Milestone' },
  ],
  crews: [
    { id: 'cr1', companyId: 'c-lonestar', crew: 'Bore Crew A', lead: 'Marcus Reyes', headcount: 4, state: 'working', task: 'Bore 14 of 22, Katy Heights', projectId: 'p1' },
    { id: 'cr2', companyId: 'c-lonestar', crew: 'Trench Crew 1', lead: 'Dale Whitfield', headcount: 5, state: 'working', task: 'Trenching and conduit, I-45', projectId: 'p2' },
    { id: 'cr3', companyId: 'c-lonestar', crew: 'Aerial Crew B', lead: 'Tony Alvarado', headcount: 3, state: 'traveling', task: 'En route to Pearland span 31', projectId: 'p3' },
    { id: 'cr4', companyId: 'c-lonestar', crew: 'Splice Team', lead: 'Priya Nair', headcount: 2, state: 'working', task: 'Closure 12 fusion splicing', projectId: 'p5' },
    { id: 'cr5', companyId: 'c-lonestar', crew: 'Bore Crew B', lead: 'Sam Okafor', headcount: 4, state: 'standby', task: 'Waiting on change order approval', projectId: 'p4' },
  ],
  tasks: [
    { id: 't1', companyId: 'c-lonestar', title: 'Submit as-built redlines for Katy Section 3', projectId: 'p1', owner: 'Jordan Ellis', dueDate: day(0), priority: 'high', done: false },
    { id: 't2', companyId: 'c-lonestar', title: 'Confirm locate tickets for I-45 mile 9–11', projectId: 'p2', owner: 'Dale Whitfield', dueDate: day(1), priority: 'high', done: false },
    { id: 't3', companyId: 'c-lonestar', title: 'Upload OTDR traces for Cypress closures 8–10', projectId: 'p5', owner: 'Priya Nair', dueDate: day(2), priority: 'normal', done: false },
    { id: 't4', companyId: 'c-lonestar', title: 'Review safety observations from last week', owner: 'Jordan Ellis', dueDate: day(4), priority: 'normal', done: false },
    { id: 't5', companyId: 'c-lonestar', title: 'Send updated schedule to Gulf Coast Broadband', projectId: 'p4', owner: 'Jordan Ellis', dueDate: day(-1), priority: 'high', done: false },
  ],
  alerts: [
    { id: 'a1', companyId: 'c-lonestar', severity: 'critical', title: 'Sugar Land lateral is 3 days past due', detail: 'Bore Crew B is on standby until CO-014 is approved.', createdAt: ago(2), projectId: 'p4' },
    { id: 'a2', companyId: 'c-lonestar', severity: 'warning', title: 'TxDOT permit expires in 3 days', detail: 'Renewal needed to continue work on I-45 corridor.', createdAt: ago(9), projectId: 'p2' },
    { id: 'a3', companyId: 'c-lonestar', severity: 'warning', title: 'Rain forecast Thursday and Friday', detail: 'Boring and trenching may be affected in Katy and Conroe.', createdAt: ago(20) },
    { id: 'a4', companyId: 'c-lonestar', severity: 'info', title: 'Bore Crew A hit daily production target', detail: '412 ft installed yesterday on Katy Heights.', createdAt: ago(26), projectId: 'p1' },
  ],
  shortages: [
    { id: 'm1', companyId: 'c-lonestar', item: '2" HDPE conduit', projectId: 'p2', needed: 12000, onHand: 4200, unit: 'ft', neededBy: day(4) },
    { id: 'm2', companyId: 'c-lonestar', item: '288-ct fiber cable', projectId: 'p2', needed: 8000, onHand: 6500, unit: 'ft', neededBy: day(14) },
    { id: 'm3', companyId: 'c-lonestar', item: 'Splice closures (48F)', projectId: 'p5', needed: 14, onHand: 9, unit: 'ea', neededBy: day(6) },
  ],
  approvals: [
    { id: 'ap1', companyId: 'c-lonestar', kind: 'Change Order', title: 'CO-014 Rock excavation, Sugar Land', requestedBy: 'Sam Okafor', amountUsd: 18_750, projectId: 'p4', status: 'pending' },
    { id: 'ap2', companyId: 'c-lonestar', kind: 'Purchase Order', title: 'PO-2291 HDPE conduit, 8,000 ft', requestedBy: 'Dale Whitfield', amountUsd: 24_300, projectId: 'p2', status: 'pending' },
    { id: 'ap3', companyId: 'c-lonestar', kind: 'Timesheet', title: 'Week 49 timesheets, Bore Crew A', requestedBy: 'Marcus Reyes', projectId: 'p1', status: 'pending' },
  ],
  performance: [
    { month: 'Jul', billedUsd: 410_000, costUsd: 338_000 },
    { month: 'Aug', billedUsd: 452_000, costUsd: 371_000 },
    { month: 'Sep', billedUsd: 438_000, costUsd: 389_000 },
    { month: 'Oct', billedUsd: 497_000, costUsd: 402_000 },
    { month: 'Nov', billedUsd: 523_000, costUsd: 425_000 },
    { month: 'Dec', billedUsd: 288_000, costUsd: 231_000 },
  ],
};

const ridgeline: BaseDashboard = {
  backlogUsd: 1_940_000,
  receivablesUsd: 204_800,
  projects: [
    { id: 'r1', companyId: 'c-ridgeline', name: 'Front Range Aerial Rebuild', client: 'Mountain Cable Co.', location: 'Boulder, CO', workType: 'Aerial', status: 'on_track', progress: 47, dueDate: day(40), nextAction: 'Finish make-ready on poles 120–180' },
    { id: 'r2', companyId: 'c-ridgeline', name: 'Aurora Business District Conduit', client: 'City of Aurora', location: 'Aurora, CO', workType: 'Directional Boring', status: 'at_risk', progress: 34, dueDate: day(25), nextAction: 'Confirm utility potholing results' },
  ],
  deadlines: [
    { id: 'rd1', companyId: 'c-ridgeline', title: 'City of Aurora ROW inspection', projectId: 'r2', date: day(2), kind: 'Inspection' },
    { id: 'rd2', companyId: 'c-ridgeline', title: 'Progress invoice #3', projectId: 'r1', date: day(6), kind: 'Billing' },
  ],
  crews: [
    { id: 'rc1', companyId: 'c-ridgeline', crew: 'Aerial Crew 1', lead: 'Hannah Brooks', headcount: 4, state: 'working', task: 'Strand and lash, poles 120–150', projectId: 'r1' },
    { id: 'rc2', companyId: 'c-ridgeline', crew: 'Bore Crew 1', lead: 'Luis Ortega', headcount: 3, state: 'standby', task: 'Waiting on pothole verification', projectId: 'r2' },
  ],
  tasks: [
    { id: 'rt1', companyId: 'c-ridgeline', title: 'Order 1.25" conduit for Aurora', projectId: 'r2', owner: 'Jordan Ellis', dueDate: day(1), priority: 'high', done: false },
    { id: 'rt2', companyId: 'c-ridgeline', title: 'File make-ready completion form', projectId: 'r1', owner: 'Hannah Brooks', dueDate: day(3), priority: 'normal', done: false },
  ],
  alerts: [
    { id: 'ra1', companyId: 'c-ridgeline', severity: 'warning', title: 'Utility conflict suspected on Aurora bore path', detail: 'Potholing needed before Bore Crew 1 can proceed.', createdAt: ago(5), projectId: 'r2' },
  ],
  shortages: [
    { id: 'rm1', companyId: 'c-ridgeline', item: '1.25" HDPE conduit', projectId: 'r2', needed: 6000, onHand: 1800, unit: 'ft', neededBy: day(7) },
  ],
  approvals: [
    { id: 'rap1', companyId: 'c-ridgeline', kind: 'Purchase Order', title: 'PO-118 Conduit and fittings', requestedBy: 'Luis Ortega', amountUsd: 11_200, projectId: 'r2', status: 'pending' },
  ],
  performance: [
    { month: 'Jul', billedUsd: 150_000, costUsd: 128_000 },
    { month: 'Aug', billedUsd: 171_000, costUsd: 140_000 },
    { month: 'Sep', billedUsd: 166_000, costUsd: 149_000 },
    { month: 'Oct', billedUsd: 183_000, costUsd: 151_000 },
    { month: 'Nov', billedUsd: 192_000, costUsd: 158_000 },
    { month: 'Dec', billedUsd: 96_000, costUsd: 79_000 },
  ],
};

function finalize(companyId: string, base: BaseDashboard): DashboardData {
  const projects = [
    ...base.projects.map((p) => ({ ...p, ...PROJECT_DETAILS[p.id] })),
    ...(EXTRA_PROJECTS[companyId] ?? []),
  ];
  return {
    ...base,
    projects,
    plans: Object.fromEntries(projects.map((p) => [p.id, buildPlan(p)])),
    staff: STAFF.filter((m) => m.companyId === companyId),
    gis: gisFor(companyId),
    fiber: fiberFor(companyId),
    ops: opsFor(companyId),
    resources: resourcesFor(companyId),
    ai: defaultAi(companyId),
  };
}

export const DEMO_DASHBOARDS: Record<string, DashboardData> = {
  'c-lonestar': finalize('c-lonestar', lonestar),
  'c-ridgeline': finalize('c-ridgeline', ridgeline),
};
