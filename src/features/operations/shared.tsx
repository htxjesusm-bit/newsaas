import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import type { DashboardData } from '@/core/data/types';
import { REPORT_STATUS, WO_STATUS } from '@/core/ops/logic';
import type { DailyReport, Priority, WoStatus } from '@/core/ops/types';

export const OPS_NOTE = 'Sample data for demonstration. Nothing here was recorded by a real crew. Changes last for this browser session only: there is no backend, and offline sync is not implemented yet.';

export const WoBadge = ({ s }: { s: WoStatus }) => <Badge tone={WO_STATUS[s].tone} dot>{WO_STATUS[s].label}</Badge>;
export const ReportBadge = ({ s }: { s: DailyReport['status'] }) => <Badge tone={REPORT_STATUS[s].tone} dot>{REPORT_STATUS[s].label}</Badge>;
export const PriorityBadge = ({ p }: { p: Priority }) => <Badge tone={p === 'high' ? 'danger' : p === 'low' ? 'neutral' : 'info'}>{p === 'high' ? 'High' : p === 'low' ? 'Low' : 'Normal'} priority</Badge>;

export const projectName = (d: DashboardData, id?: string) => d.projects.find((p) => p.id === id)?.name ?? '—';
export const crewName = (d: DashboardData, id?: string) => d.crews.find((c) => c.id === id)?.crew ?? 'Unassigned';

export function ProjectLink({ d, id }: { d: DashboardData; id?: string }) {
  if (!id) return <>—</>;
  return <Link className="link" to={`/projects/${id}`}>{projectName(d, id)}</Link>;
}
export const mapTo = (projectId: string, gisName?: string) => `/mapping?project=${projectId}${gisName ? `&highlight=${encodeURIComponent(gisName)}` : ''}`;

export const num = (v: string) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };

/** Current device location via the browser Geolocation API. Rejects with a readable message. */
export function getPosition(): Promise<{ lat: number; lng: number; accuracyM: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This device or browser does not provide location.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), accuracyM: Math.round(p.coords.accuracy) }),
      (e) => reject(new Error(e.code === e.PERMISSION_DENIED ? 'Location permission was denied. Allow location in the browser to record GPS.' : 'Could not get a location fix. Try again outdoors.')),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  });
}
