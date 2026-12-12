import type { DashboardData } from '@/core/data/types';
import type { CrewRecord, Employee, Equipment, Material, ResourceData, Shift } from './types';

export const daysUntil = (iso: string) => Math.round((new Date(iso).getTime() - new Date(new Date().toDateString()).getTime()) / 86400000);
export type Expiry = 'expired' | 'soon' | 'ok';
export const expiry = (iso: string): Expiry => { const d = daysUntil(iso); return d < 0 ? 'expired' : d <= 60 ? 'soon' : 'ok'; };

export const crewName = (r: ResourceData, id?: string) => r.crews.find((c) => c.id === id)?.name ?? 'Unassigned';
export const employeeName = (r: ResourceData, id?: string) => r.employees.find((e) => e.id === id)?.name ?? '—';
export const projectName = (d: DashboardData, id?: string) => d.projects.find((p) => p.id === id)?.name ?? '—';

const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const overlaps = (a: Shift, b: Shift) => a.date === b.date && toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end);

export interface Conflict { kind: string; text: string; shiftIds: string[] }

/** Conflicts are derived only from recorded shifts, crew membership and equipment status. */
export function findConflicts(r: ResourceData, shifts: Shift[] = r.shifts): Conflict[] {
  const out: Conflict[] = [];
  for (let i = 0; i < shifts.length; i++) for (let j = i + 1; j < shifts.length; j++) {
    const a = shifts[i], b = shifts[j];
    if (!overlaps(a, b)) continue;
    if (a.crewId === b.crewId) out.push({ kind: 'Crew double-booked', text: `${crewName(r, a.crewId)} is scheduled on two jobs on ${a.date} (${a.start}–${a.end} and ${b.start}–${b.end}).`, shiftIds: [a.id, b.id] });
    const shared = r.crews.find((c) => c.id === a.crewId)?.memberIds.filter((m) => r.crews.find((c) => c.id === b.crewId)?.memberIds.includes(m)) ?? [];
    if (a.crewId !== b.crewId && shared.length) out.push({ kind: 'Employee double-booked', text: `${employeeName(r, shared[0])} appears on both ${crewName(r, a.crewId)} and ${crewName(r, b.crewId)} on ${a.date}.`, shiftIds: [a.id, b.id] });
  }
  for (const s of shifts) {
    const crew = r.crews.find((c) => c.id === s.crewId);
    for (const id of crew?.memberIds ?? []) {
      const e = r.employees.find((x) => x.id === id);
      if (e && e.status !== 'active') out.push({ kind: 'Unavailable employee', text: `${e.name} is ${e.status.replace('_', ' ')} but is on ${crew?.name}'s schedule for ${s.date}.`, shiftIds: [s.id] });
    }
  }
  return out;
}

export const certIssues = (e: Employee) => e.certifications.filter((c) => expiry(c.expires) !== 'ok');
export const lowStock = (m: Material) => m.onHand <= m.reorderPoint;
export const allocated = (m: Material) => Object.values(m.allocations).reduce((a, b) => a + b, 0);
export const available = (m: Material) => m.onHand - allocated(m);
export const serviceDue = (e: { nextServiceDue?: string }) => (e.nextServiceDue ? daysUntil(e.nextServiceDue) <= 14 : false);
export const crewMembers = (r: ResourceData, c: CrewRecord) => c.memberIds.map((id) => r.employees.find((e) => e.id === id)).filter(Boolean) as Employee[];
export const equipmentAlerts = (eq: Equipment[]) => eq.filter((e) => serviceDue(e) || e.status === 'out_of_service');

/** Open (requested/approved) quantity per material, to flag shortages beyond what is on hand. */
export const pendingQty = (r: ResourceData, materialId: string) => r.requests.filter((q) => q.materialId === materialId && (q.status === 'requested' || q.status === 'approved')).reduce((a, q) => a + q.qty, 0);
