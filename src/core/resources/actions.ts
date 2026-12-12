import { useMemo } from 'react';
import { useSession } from '@/core/company/SessionProvider';
import { uid } from '@/core/ids';
import type { Employee, Equipment, Material, MaterialRequest, ResourceData, Shift, Vehicle, CrewRecord } from './types';

/** Workforce and resource changes. Session-only: there is no backend yet. */
export function useResourceActions() {
  const { user, company, update, data } = useSession();
  return useMemo(() => {
    const set = (fn: (r: ResourceData) => ResourceData) => update((d) => ({ ...d, resources: fn(d.resources) }));
    const rec = (text: string) => ({ id: uid('sr'), date: new Date().toISOString().slice(0, 10), text, by: user.name });
    const cid = company.id;
    return {
      addEmployee: (e: Omit<Employee, 'id' | 'companyId'>) => set((r) => ({ ...r, employees: [{ ...e, id: uid('e'), companyId: cid }, ...r.employees] })),
      updateEmployee: (id: string, patch: Partial<Employee>) => set((r) => ({ ...r, employees: r.employees.map((e) => (e.id === id ? { ...e, ...patch } : e)) })),
      addCert: (id: string, name: string, expires: string) => set((r) => ({ ...r, employees: r.employees.map((e) => (e.id === id ? { ...e, certifications: [...e.certifications, { id: uid('cert'), name, expires }] } : e)) })),
      removeCert: (id: string, certId: string) => set((r) => ({ ...r, employees: r.employees.map((e) => (e.id === id ? { ...e, certifications: e.certifications.filter((c) => c.id !== certId) } : e)) })),

      addCrew: (c: Omit<CrewRecord, 'id' | 'companyId'>) => { const id = uid('cr'); set((r) => ({ ...r, crews: [...r.crews, { ...c, id, companyId: cid }], employees: r.employees.map((e) => (c.memberIds.includes(e.id) ? { ...e, crewId: id } : e)) })); return id; },
      updateCrew: (id: string, patch: Partial<CrewRecord>) => set((r) => ({ ...r, crews: r.crews.map((c) => (c.id === id ? { ...c, ...patch } : c)) })),

      addShift: (s: Omit<Shift, 'id' | 'companyId'>) => set((r) => ({ ...r, shifts: [...r.shifts, { ...s, id: uid('s'), companyId: cid }] })),
      removeShift: (id: string) => set((r) => ({ ...r, shifts: r.shifts.filter((s) => s.id !== id) })),

      addEquipment: (e: Omit<Equipment, 'id' | 'companyId' | 'history'>) => set((r) => ({ ...r, equipment: [{ ...e, id: uid('q'), companyId: cid, history: [rec('Added to inventory.')] }, ...r.equipment] })),
      updateEquipment: (id: string, patch: Partial<Equipment>, note?: string) => set((r) => ({ ...r, equipment: r.equipment.map((e) => (e.id === id ? { ...e, ...patch, history: note ? [rec(note), ...e.history] : e.history } : e)) })),
      addVehicle: (v: Omit<Vehicle, 'id' | 'companyId' | 'history'>) => set((r) => ({ ...r, vehicles: [{ ...v, id: uid('v'), companyId: cid, history: [rec('Added to fleet.')] }, ...r.vehicles] })),
      updateVehicle: (id: string, patch: Partial<Vehicle>, note?: string) => set((r) => ({ ...r, vehicles: r.vehicles.map((v) => (v.id === id ? { ...v, ...patch, history: note ? [rec(note), ...v.history] : v.history } : v)) })),

      addMaterial: (m: Omit<Material, 'id' | 'companyId' | 'allocations' | 'used'>) => set((r) => ({ ...r, materials: [{ ...m, id: uid('m'), companyId: cid, allocations: {}, used: 0 }, ...r.materials] })),
      adjustMaterial: (id: string, patch: Partial<Material>) => set((r) => ({ ...r, materials: r.materials.map((m) => (m.id === id ? { ...m, ...patch } : m)) })),
      allocateMaterial: (id: string, projectId: string, qty: number) => set((r) => ({ ...r, materials: r.materials.map((m) => (m.id === id ? { ...m, allocations: { ...m.allocations, [projectId]: Math.max(0, qty) } } : m)) })),

      requestMaterial: (q: Pick<MaterialRequest, 'materialId' | 'qty' | 'projectId' | 'neededBy' | 'reason'>) => set((r) => ({ ...r, requests: [{ ...q, id: uid('rq'), companyId: cid, requestedBy: user.name, status: 'requested', createdAt: new Date().toISOString() }, ...r.requests] })),
      decideRequest: (id: string, status: 'approved' | 'declined', note?: string) => set((r) => ({ ...r, requests: r.requests.map((q) => (q.id === id && q.status === 'requested' ? { ...q, status, decidedBy: user.name, decisionNote: note } : q)) })),
      /** Issues approved stock to the project. Returns an error string if stock on hand is insufficient. */
      fulfillRequest: (id: string): string | null => {
        const q = data.resources.requests.find((x) => x.id === id);
        const m = q && data.resources.materials.find((x) => x.id === q.materialId);
        if (!q || !m || q.status !== 'approved') return 'This request is not approved.';
        if (m.onHand < q.qty) return `Only ${m.onHand.toLocaleString()} ${m.unit} on hand.`;
        set((r) => ({
          ...r,
          requests: r.requests.map((x) => (x.id === id ? { ...x, status: 'fulfilled' } : x)),
          materials: r.materials.map((x) => (x.id === m.id ? { ...x, onHand: x.onHand - q.qty, used: x.used + q.qty, allocations: { ...x.allocations, [q.projectId]: Math.max(0, (x.allocations[q.projectId] ?? 0) - q.qty) } } : x)),
        }));
        return null;
      },
    };
  }, [user.name, company.id, update, data.resources]);
}
