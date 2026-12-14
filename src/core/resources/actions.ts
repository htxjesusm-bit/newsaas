import { useMemo } from 'react';
import { useSession } from '@/core/company/SessionProvider';
import { uid } from '@/core/ids';
import type { Material, MaterialRequest, ResourceData } from './types';

/** Material inventory and request changes. */
export function useResourceActions() {
  const { user, company, update, data } = useSession();
  return useMemo(() => {
    const set = (fn: (r: ResourceData) => ResourceData) => update((d) => ({ ...d, resources: fn(d.resources) }));
    const cid = company.id;
    return {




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
