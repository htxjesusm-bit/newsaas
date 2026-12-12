import { day } from './demoDates';
import type { Employee, ResourceData, Shift } from '@/core/resources/types';

const emp = (companyId: string, n: number, name: string, role: Employee['role'], jobTitle: string, crewId: string | undefined, projectIds: string[], certs: [string, number][], extra: Partial<Employee> = {}): Employee => ({
  id: `${companyId === 'c-lonestar' ? 'e' : 're'}${n}`, companyId, name, role, jobTitle, email: `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.com`, phone: `(555) 01${String(n).padStart(2, '0')}-0${n}`.replace(/\) 01(\d\d)-0\d/, ') 555-01$1'),
  status: 'active', crewId, projectIds, qualifications: [], certifications: certs.map(([name, off], i) => ({ id: `${n}-c${i}`, name, expires: day(off) })),
  emergencyContact: { name: 'Sample Contact', relation: 'Family', phone: '(555) 010-0000' }, ...extra,
});

const lone: ResourceData = {
  employees: [
    emp('c-lonestar', 1, 'Jordan Ellis', 'owner', 'Owner', undefined, [], []),
    emp('c-lonestar', 2, 'Marcus Reyes', 'foreman', 'HDD Foreman', 'cr1', ['p1'], [['OSHA 30', 400], ['Competent Person (Excavation)', 25]], { qualifications: ['Directional boring operator'] }),
    emp('c-lonestar', 3, 'Dale Whitfield', 'foreman', 'Trench Foreman', 'cr2', ['p2'], [['OSHA 30', 300], ['Flagger', -12]]),
    emp('c-lonestar', 4, 'Tony Alvarado', 'foreman', 'Aerial Foreman', 'cr3', ['p3'], [['OSHA 30', 200], ['Climbing / Rescue', 40]]),
    emp('c-lonestar', 5, 'Priya Nair', 'crew', 'Fiber Splicer', 'cr4', ['p5'], [['Fusion splicing', 500], ['OTDR testing', 90]], { qualifications: ['Fusion splicing', 'OTDR testing'] }),
    emp('c-lonestar', 6, 'Sam Okafor', 'foreman', 'HDD Foreman', 'cr5', ['p4'], [['OSHA 30', 150]]),
    emp('c-lonestar', 7, 'Luis Herrera', 'crew', 'Locator', 'cr1', ['p1'], [['Utility locating', 120]]),
    emp('c-lonestar', 8, 'Casey Morgan', 'crew', 'Laborer', 'cr2', ['p2'], [['OSHA 10', 700]]),
    emp('c-lonestar', 9, 'Riley Chen', 'engineer', 'OSP Engineer', undefined, ['p1', 'p2'], [['RCDD', 365]]),
    emp('c-lonestar', 10, 'Avery Banks', 'project_manager', 'Project Manager', undefined, ['p3', 'p4', 'p5'], []),
    emp('c-lonestar', 11, 'Devon Price', 'crew', 'Lineman', 'cr3', ['p3'], [['Climbing / Rescue', 10]], { status: 'on_leave' }),
  ],
  crews: [
    { id: 'cr1', companyId: 'c-lonestar', name: 'Bore Crew A', foremanId: 'e2', memberIds: ['e2', 'e7'], specialties: ['Directional boring', 'Potholing'] },
    { id: 'cr2', companyId: 'c-lonestar', name: 'Trench Crew 1', foremanId: 'e3', memberIds: ['e3', 'e8'], specialties: ['Trenching', 'Conduit & cable pulling', 'Restoration'] },
    { id: 'cr3', companyId: 'c-lonestar', name: 'Aerial Crew B', foremanId: 'e4', memberIds: ['e4', 'e11'], specialties: ['Aerial'] },
    { id: 'cr4', companyId: 'c-lonestar', name: 'Splice Team', foremanId: 'e5', memberIds: ['e5'], specialties: ['Splicing', 'Testing'] },
    { id: 'cr5', companyId: 'c-lonestar', name: 'Bore Crew B', foremanId: 'e6', memberIds: ['e6'], specialties: ['Directional boring'] },
  ],
  shifts: [],
  equipment: [
    { id: 'q1', companyId: 'c-lonestar', code: 'HDD-01', name: 'Directional drill, 40k lb', category: 'Boring machine', ownership: 'owned', condition: 'good', status: 'assigned', location: 'Katy Heights', crewId: 'cr1', projectId: 'p1', nextServiceDue: day(9), lastInspection: day(-20), history: [{ id: 'h1', date: day(-60), text: 'Sample record: 250-hour service.', by: 'Shop' }] },
    { id: 'q2', companyId: 'c-lonestar', code: 'HDD-02', name: 'Directional drill, 24k lb', category: 'Boring machine', ownership: 'leased', condition: 'fair', status: 'assigned', location: 'Sugar Land', crewId: 'cr5', projectId: 'p4', nextServiceDue: day(40), history: [] },
    { id: 'q3', companyId: 'c-lonestar', code: 'EX-03', name: 'Mini excavator', category: 'Excavator', ownership: 'owned', condition: 'good', status: 'assigned', location: 'I-45 corridor', crewId: 'cr2', projectId: 'p2', nextServiceDue: day(30), history: [] },
    { id: 'q4', companyId: 'c-lonestar', code: 'LOC-01', name: 'Utility locator receiver', category: 'Locating equipment', ownership: 'owned', condition: 'excellent', status: 'available', location: 'Yard', history: [] },
    { id: 'q5', companyId: 'c-lonestar', code: 'FS-01', name: 'Fusion splicer', category: 'Fusion splicer', ownership: 'owned', condition: 'good', status: 'assigned', location: 'Cypress', crewId: 'cr4', projectId: 'p5', nextServiceDue: day(5), history: [] },
    { id: 'q6', companyId: 'c-lonestar', code: 'OTDR-01', name: 'OTDR tester', category: 'OTDR tester', ownership: 'owned', condition: 'good', status: 'maintenance', location: 'Shop', nextServiceDue: day(-2), history: [] },
    { id: 'q7', companyId: 'c-lonestar', code: 'TR-04', name: 'Reel trailer', category: 'Trailer', ownership: 'owned', condition: 'fair', status: 'available', location: 'Yard', history: [] },
  ],
  vehicles: [
    { id: 'v1', companyId: 'c-lonestar', unit: 'T-101', description: 'Ford F-250 crew truck', plate: 'SAMPLE-101', mileage: 48210, status: 'assigned', assignedTo: 'Bore Crew A', crewId: 'cr1', lastInspection: day(-10), nextServiceDue: day(20), nextServiceMiles: 50000, history: [] },
    { id: 'v2', companyId: 'c-lonestar', unit: 'T-102', description: 'Ford F-350 service body', plate: 'SAMPLE-102', mileage: 71890, status: 'assigned', assignedTo: 'Trench Crew 1', crewId: 'cr2', lastInspection: day(-45), nextServiceDue: day(3), nextServiceMiles: 72000, history: [] },
    { id: 'v3', companyId: 'c-lonestar', unit: 'B-201', description: 'Bucket truck', plate: 'SAMPLE-201', mileage: 33400, status: 'maintenance', assignedTo: 'Aerial Crew B', crewId: 'cr3', lastInspection: day(-100), nextServiceDue: day(-5), history: [] },
    { id: 'v4', companyId: 'c-lonestar', unit: 'P-301', description: 'Pickup', plate: 'SAMPLE-301', mileage: 12050, status: 'available', history: [] },
  ],
  materials: [
    { id: 'm1', companyId: 'c-lonestar', sku: 'CBL-288', name: '288-ct loose-tube fiber', category: 'Fiber cable', unit: 'ft', onHand: 22000, reorderPoint: 8000, location: 'Yard', allocations: { p2: 14000, p1: 3000 }, used: 5200 },
    { id: 'm2', companyId: 'c-lonestar', sku: 'CND-20', name: '2" HDPE conduit', category: 'Conduit', unit: 'ft', onHand: 4200, reorderPoint: 5000, location: 'Yard', allocations: { p2: 3800 }, used: 9100 },
    { id: 'm3', companyId: 'c-lonestar', sku: 'HH-3042', name: '30x48 handhole', category: 'Handholes & vaults', unit: 'ea', onHand: 14, reorderPoint: 6, location: 'Yard', allocations: { p1: 6 }, used: 22 },
    { id: 'm4', companyId: 'c-lonestar', sku: 'CLS-48', name: '48-fiber splice closure', category: 'Closures', unit: 'ea', onHand: 5, reorderPoint: 4, location: 'Shop', allocations: { p5: 3 }, used: 9 },
    { id: 'm5', companyId: 'c-lonestar', sku: 'PLE-40', name: '40 ft class 4 pole', category: 'Poles & hardware', unit: 'ea', onHand: 0, reorderPoint: 2, location: 'Supplier', allocations: {}, used: 3 },
  ],
  requests: [
    { id: 'rq1', companyId: 'c-lonestar', materialId: 'm2', qty: 3000, projectId: 'p2', neededBy: day(4), requestedBy: 'Dale Whitfield', reason: 'Sample: shortage ahead of Monday pull', status: 'requested', createdAt: new Date().toISOString() },
    { id: 'rq2', companyId: 'c-lonestar', materialId: 'm3', qty: 4, projectId: 'p1', neededBy: day(6), requestedBy: 'Marcus Reyes', status: 'approved', decidedBy: 'Jordan Ellis', createdAt: new Date().toISOString() },
  ],
};
const sh = (id: string, crewId: string, projectId: string, off: number, start: string, end: string, location: string, woId?: string): Shift => ({ id, companyId: 'c-lonestar', crewId, projectId, date: day(off), start, end, location, woId });
lone.shifts = [
  sh('s1', 'cr1', 'p1', 0, '07:00', '16:00', 'Katy Heights, bore 14'), sh('s2', 'cr2', 'p2', 0, '07:00', '17:00', 'I-45 mile 9'),
  sh('s3', 'cr3', 'p3', 1, '07:00', '15:00', 'Pearland span 31'), sh('s4', 'cr4', 'p5', 1, '08:00', '16:00', 'Cypress closure 12'),
  sh('s5', 'cr1', 'p1', 1, '07:00', '12:00', 'Katy Heights, bore 15'), sh('s6', 'cr1', 'p4', 1, '10:00', '15:00', 'Sugar Land lateral'),
  sh('s7', 'cr5', 'p4', 2, '07:00', '16:00', 'Sugar Land'), sh('s8', 'cr2', 'p2', 2, '07:00', '17:00', 'I-45 mile 10'),
];

const ridge: ResourceData = {
  employees: [
    emp('c-ridgeline', 1, 'Hannah Brooks', 'foreman', 'Aerial Foreman', 'rc1', ['r1'], [['OSHA 30', 250]]),
    emp('c-ridgeline', 2, 'Luis Ortega', 'foreman', 'HDD Foreman', 'rc2', ['r2'], [['OSHA 30', 20]]),
    emp('c-ridgeline', 3, 'Mia Park', 'crew', 'Lineman', 'rc1', ['r1'], [['Climbing / Rescue', 180]]),
  ],
  crews: [
    { id: 'rc1', companyId: 'c-ridgeline', name: 'Aerial Crew 1', foremanId: 're1', memberIds: ['re1', 're3'], specialties: ['Aerial'] },
    { id: 'rc2', companyId: 'c-ridgeline', name: 'Bore Crew 1', foremanId: 're2', memberIds: ['re2'], specialties: ['Directional boring'] },
  ],
  shifts: [{ id: 'rs1', companyId: 'c-ridgeline', crewId: 'rc1', projectId: 'r1', date: day(0), start: '07:00', end: '16:00', location: 'Poles 120–150' }],
  equipment: [{ id: 'rq1', companyId: 'c-ridgeline', code: 'HDD-R1', name: 'Directional drill', category: 'Boring machine', ownership: 'owned', condition: 'good', status: 'available', location: 'Yard', history: [] }],
  vehicles: [{ id: 'rv1', companyId: 'c-ridgeline', unit: 'R-1', description: 'Crew truck', plate: 'SAMPLE-R1', mileage: 22000, status: 'assigned', assignedTo: 'Aerial Crew 1', crewId: 'rc1', history: [] }],
  materials: [{ id: 'rm1', companyId: 'c-ridgeline', sku: 'CND-125', name: '1.25" HDPE conduit', category: 'Conduit', unit: 'ft', onHand: 1800, reorderPoint: 3000, location: 'Yard', allocations: { r2: 1800 }, used: 0 }],
  requests: [],
};

export const resourcesFor = (companyId: string): ResourceData => structuredClone(companyId === 'c-lonestar' ? lone : companyId === 'c-ridgeline' ? ridge : { employees: [], crews: [], shifts: [], equipment: [], vehicles: [], materials: [], requests: [] });
