import { Box, Crosshair, Loader2, MapPin, RotateCw } from 'lucide-react';
import type { AddressReport as Report, ReportRow } from '@/core/gis/addressReport';
import { panelRows, type PanelRow } from '@/core/gis/nearRow';
import type { Nearest, ServiceId } from '@/core/gis/nearest';
import type { LatLng } from '@/core/gis/types';
import { utilityColor } from '@/core/gis/utilityKind';
import { far } from '@/core/gis/words';
import { AddressReport, ClosestRecords, ReportFacts } from './AddressReport';

export interface PropertyOwner { name: string; id?: string; phone?: string; website?: string; report?: string; note?: string }
export interface PropertyOwnerGroup { kind: 'water' | 'sewer' | 'electric' | 'gas'; owners: PropertyOwner[]; source: string; asOf: string; error?: string }
export interface PropertyBuilding { id: string; ring: LatLng[]; use?: string; areaSqFt?: number; heightM?: number; imaged?: string; contains: boolean }
export interface PropertyState {
  at: LatLng; near: number; busy: boolean; error?: string; label?: string;
  property?: { at: LatLng; building: PropertyBuilding | null; buildingError?: string; address?: string; addressSource?: string };
  owners?: PropertyOwnerGroup[];
  /** The full report; undefined while it is being written. */
  report?: Report; reportFailed?: boolean;
}

const OWNER_LABEL = { water: 'Water', sewer: 'Sewer', electric: 'Electric', gas: 'Gas' } as const;
/** Who serves the address, from the quick lookup, for when the full report did not load. */
const ownerRows = (gs: PropertyOwnerGroup[]): ReportRow[] => gs.flatMap((g) => (g.owners[0] ? [{ label: OWNER_LABEL[g.kind], value: g.owners.slice(0, 3).map((o) => o.name).join(' or '), phone: g.owners[0].phone, url: g.owners[0].website ?? g.owners[0].report, note: g.owners[0].note }] : []));

/** One house, building or piece of land: its full report, with the records on the map a click away. */
export function PropertyPanel({ p, nearest, loading, threeD, can3D, onToggle3D, onSelect, onShow, onZoom, onRetry }: {
  p: PropertyState; nearest: Partial<Record<ServiceId, Nearest>>; loading: boolean; threeD: boolean; can3D: boolean;
  onToggle3D: () => void; onSelect: (id: string) => void; onShow: (at: LatLng) => void; onZoom: () => void; onRetry: () => void;
}) {
  const b = p.property?.building, r = p.report, writing = !r && !p.reportFailed;
  const { rows, also } = panelRows(r?.sections.find((s) => s.id === 'records')?.rows ?? [], nearest, p.at, !!b);
  const open = (x: PanelRow) => (x.id ? onSelect(x.id) : x.at && onShow(x.at));
  const more = also.length > 0 && (
    <div className="arpt-also"><h5>Also within 500 ft</h5><ul>{also.map((n) => (
      <li key={n.service}><button type="button" onClick={() => onSelect(n.feature.id)}><i style={{ background: utilityColor(n.feature) ?? 'var(--edge)' }} aria-hidden /><span>{n.feature.reference?.noun ?? (n.feature.label || n.feature.name)}</span><b>{n.distanceM < 0.3 ? 'Here' : far(n.distanceM)}</b></button></li>
    ))}</ul></div>
  );
  const address = r?.address ?? p.property?.address ?? p.label;
  return (
    <div className="gstack gprop" data-testid="property-panel">
      <div>
        <p className="geyebrow">{p.busy ? 'Looking up this spot' : b ? 'Address report' : 'Land report'}</p>
        <h3>{address ?? `${p.at[0].toFixed(6)}, ${p.at[1].toFixed(6)}`}</h3>
        {p.property?.address && !p.label && <p className="gsub">{p.property.addressSource === 'USA Structures' ? 'Address on the building record' : /^\d{5}\b/.test(p.property.address) ? 'Nearest place' : 'Nearest address; it may belong to a neighbor'}</p>}
      </div>
      <div className="gbtns">
        <button className="btn btn--secondary btn--sm" onClick={onZoom}><Crosshair size={14} /> Zoom to</button>
        {can3D && <button className="btn btn--primary btn--sm" aria-pressed={threeD} onClick={onToggle3D}><Box size={14} /> {threeD ? 'Show in 2D' : 'Show in 3D'}</button>}
      </div>
      {writing && <p className="arpt-wait" role="status"><Loader2 size={16} className="spin" aria-hidden /> <span><b>Writing the full report</b> Closest pipes and lines, who serves this address, the ground and the 811 rules. This takes a few seconds.</span></p>}
      {p.reportFailed && <div className="arpt-wait" role="alert"><span><b>The full report did not load.</b> Here is what the map has on this address.</span><button className="btn btn--secondary btn--sm" onClick={onRetry}><RotateCw size={14} /> Try again</button></div>}
      {r ? <AddressReport r={r} rows={rows} more={more} onOpen={open} /> : <>
        {rows.length > 0 && <ClosestRecords rows={rows} onOpen={open} />}
        {rows.length === 0 && loading && <p className="gsub">Loading the records on the map…</p>}
        {p.reportFailed && more}
        {p.reportFailed && !!p.owners?.some((g) => g.owners.length) && <ReportFacts title="Who serves this address" rows={ownerRows(p.owners)} />}
      </>}
      {Object.keys(nearest).length > 0 && <p className="gsub">The white dashed lines on the map only measure the distance to the nearest record. They are not pipes or wires.</p>}
      <p className="gwarn"><MapPin size={12} aria-hidden /> Published records can be wrong, old or incomplete. Always call 811 before digging.</p>
    </div>
  );
}
