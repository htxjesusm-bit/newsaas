import { useCallback, useEffect, useState } from 'react';
import { api } from '@/features/billing/client';
import { useSession } from '@/core/company/SessionProvider';

export interface AssistantStatus { configured: boolean; enabled: boolean; canManage: boolean; research?: { configured: boolean } }
export interface Source { collection: string; id: string; label: string }

/** Status of the company AI assistant, read from the server (never assumed in the browser). */
export function useAssistantStatus() {
  const { company, isLocal } = useSession();
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    // The local test workspace has no server functions: there the assistant is simply unavailable (no error shown).
    api<AssistantStatus>(`/api/ai/assistant?companyId=${encodeURIComponent(company.id)}`).then(setStatus)
      .catch((e: Error) => (isLocal ? setStatus({ configured: false, enabled: false, canManage: false }) : setError(e.message)));
  }, [company.id, isLocal]);
  const setEnabled = useCallback(async (enabled: boolean) => {
    setError(null);
    try { setStatus(await api<AssistantStatus>('/api/ai/assistant', { method: 'PATCH', body: { companyId: company.id, enabled } })); }
    catch (e) { setError((e as Error).message); }
  }, [company.id]);
  return { status, error, setEnabled };
}

export const askAssistant = (companyId: string, question: string, history: { role: 'user' | 'assistant'; content: string }[]) =>
  api<{ answer: string; sources: Source[] }>('/api/ai/assistant', { method: 'POST', body: { companyId, question, history } });

/** Where a cited record lives in the app. */
export function sourceLink(s: Source): string {
  const map: Record<string, string> = {
    projects: `/projects/${s.id}`, plans: `/projects/${s.id}`, tasks: '/', 'fiber.cables': `/fiber/cables/${s.id}`, 'fiber.nodes': `/fiber/closures/${s.id}`,
    'ops.reports': `/operations/reports/${s.id}`, 'ops.workOrders': `/operations/work-orders/${s.id}`, 'ops.issues': '/operations/issues',
    'gis.features': '/mapping', 'quality.deficiencies': '/quality/deficiencies', 'quality.inspections': '/quality', 'quality.incidents': '/quality/incidents',
  };
  return map[s.collection] ?? (s.collection.startsWith('finance.') ? '/finance' : s.collection.startsWith('resources.') ? '/resources' : '/');
}

export interface MapContext { selectedId?: string; at?: [number, number]; radiusM?: number }
/** Map question: the server adds distances computed from stored geometry. Optional photo for asset identification. */
export const askMapAssistant = (companyId: string, question: string, history: { role: 'user' | 'assistant'; content: string }[], map?: MapContext, image?: { mediaType: string; data: string }) =>
  api<{ answer: string; sources: Source[] }>('/api/ai/assistant', { method: 'POST', body: { companyId, question, history, map, image } });

/** Downscales a photo in the browser (longest side 1600 px, JPEG) so it stays under the request size limit. */
export async function photoForAi(file: File): Promise<{ mediaType: string; data: string }> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', 0.85);
  return { mediaType: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) };
}
