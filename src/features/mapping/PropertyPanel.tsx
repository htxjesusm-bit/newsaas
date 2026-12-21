import { Box, Crosshair, Loader2, MapPin } from 'lucide-react';
import { depthOf, statedPlacement } from '@/core/gis/depth';
import { M_TO_FT } from '@/core/gis/geo';
import { propertyServices, SERVICES, type Nearest, type ServiceId } from '@/core/gis/nearest';
import { structure3d } from '@/core/gis/stand3d';
import type { GisFeature, LatLng } from '@/core/gis/types';
import { utilityColor, utilityFacts } from '@/core/gis/utilityKind';

export interface PropertyOwner { name: string; id?: string; phone?: string; website?: string; report?: string; note?: string }
export interface PropertyOwnerGroup { kind: 'water' | 'sewer' | 'electric' | 'gas'; owners: PropertyOwner[]; source: string; asOf: string; error?: string }
export interface PropertyBuilding { id: string; ring: LatLng[]; use?: string; areaSqFt?: number; heightM?: number; imaged?: string; contains: boolean }
export interface PropertyState {
  at: LatLng; busy: boolean; error?: string; label?: string;
  property?: { at: LatLng; building: PropertyBuilding | null; buildingError?: string; address?: string; addressSource?: string };
  owners?: PropertyOwnerGroup[];
}

const feet = (m: number) => (m < 0.3 ? 'under or over this spot' : `${Math.round(m * M_TO_FT).toLocaleString()} ft away`);
function depthText(f: GisFeature): string {
  const body = structure3d(f);
  if (body?.basis === 'marker' || body?.up) return body.note;
  if (body && !body.estimated) return `${(body.m * M_TO_FT).toFixed(1)} ft deep on record`;
  const d = depthOf(f);
  if (d) return d.kind === 'estimated' ? `no depth on record (typical: about ${d.ft} ft)` : `${d.ft.toFixed(1)} ft deep on record`;
  return statedPlacement(f) === 'aerial' ? 'overhead' : f.layer === 'electric' || f.layer === 'telecom' ? 'overhead or underground not stated' : 'no depth on record';
}

/** One house, building or piece of land: the nearest published record of each utility, or whom to ask when none is published. */
export function PropertyPanel({ p, nearest, loading, failed, threeD, can3D, onToggle3D, onSelect, onZoom }: {
  p: PropertyState; nearest: Partial<Record<ServiceId, Nearest>>; loading: boolean; failed: ReadonlySet<string>; threeD: boolean; can3D: boolean;
  onToggle3D: () => void; onSelect: (id: string) => void; onZoom: () => void;
}) {
  const b = p.property?.building;
  const ownersOf = (id: ServiceId) => p.owners?.find((g) => g.kind === id);
  return (
    <div className="gstack gprop" data-testid="property-panel">
      <div>
        <p className="geyebrow">{p.busy ? 'Looking up this spot' : b ? 'Building' : 'Land'}</p>
        <h3>{p.property?.address ?? p.label ?? `${p.at[0].toFixed(6)}, ${p.at[1].toFixed(6)}`}</h3>
        {p.property?.address && <p className="gsub">{p.property.addressSource === 'USA Structures' ? 'Address on the building record' : /^\d{5}\b/.test(p.property.address) ? 'Nearest place: no street address here' : 'Nearest address; it may belong to a neighbor'}</p>}
      </div>
      {p.busy && <p className="gsub" role="status"><Loader2 size={12} className="spin" /> Finding the building and who serves it…</p>}
      {p.error && <p className="gwarn">{p.error}</p>}
      {p.property?.buildingError && <p className="gwarn">{p.property.buildingError}</p>}
      {b && <p className="gsub">{[b.use, b.areaSqFt && `${b.areaSqFt.toLocaleString()} sq ft footprint`, b.imaged && `seen in imagery ${b.imaged.slice(0, 4)}`, !b.contains && 'closest building to the point'].filter(Boolean).join(' · ')}</p>}
      <div className="gbtns">
        <button className="btn btn--secondary btn--sm" onClick={onZoom}><Crosshair size={14} /> Zoom to</button>
        {can3D && <button className="btn btn--primary btn--sm" aria-pressed={threeD} onClick={onToggle3D}><Box size={14} /> {threeD ? 'Show in 2D' : 'Show in 3D'}</button>}
      </div>
      <h4 className="gh">Utilities here</h4>
      <ul className="gprop__list">
        {propertyServices(nearest).map((s) => {
          const n = nearest[s.id], g = ownersOf(s.id);
          // Power lines read best as their own label ("12 kV overhead electric line"); a year that is not a year is left out.
          const facts = !n ? [] : s.id === 'electric' && n.feature.label ? [n.feature.label]
            : utilityFacts(n.feature.details ?? {}).facts.filter((x) => x.key !== 'owner' && (x.key !== 'installed' || /\d{4}/.test(x.value))).map((x) => `${x.label.toLowerCase()} ${x.value}`);
          return (
            <li key={s.id} data-service={s.id} data-state={n ? 'found' : loading ? 'loading' : 'none'}>
              <i style={{ background: n ? utilityColor(n.feature) ?? '#71717a' : 'transparent' }} aria-hidden />
              <div>
                <b>{s.label}</b>
                {n ? <>
                  <button className="glink" onClick={() => onSelect(n.feature.id)}>{n.feature.name}</button>
                  <span className="gsub">{[feet(n.distanceM), ...facts, depthText(n.feature)].join(' · ')}</span>
                  {(s.id === 'well' || s.id === 'inventory') && <span className="gsub">Approximate location. This record cannot confirm service to this property.</span>}
                  {n.feature.reference && <span className="gsub">From {n.feature.reference.provider}</span>}
                </> : <span className="gsub">{loading ? 'Loading records…' : failed.has(s.id) ? 'None loaded within 500 ft. Some sources did not answer, so there may be more.' : 'No published record within 500 ft.'}</span>}
                {!n && !loading && s.id === 'sewer' && <span className="gsub">Ask the city or county public works office.</span>}
                {!n && !loading && s.id === 'storm' && <span className="gsub">Ask the city, county or state road office.</span>}
                {!n && !loading && (s.id === 'fiber' || s.id === 'telecom') && <span className="gsub">Companies rarely publish these. <a href={`https://broadbandmap.fcc.gov/location-summary/fixed?lat=${p.at[0].toFixed(5)}&lon=${p.at[1].toFixed(5)}&zoom=15`} target="_blank" rel="noreferrer noopener">See who offers service here (FCC)</a></span>}
                {g && <span className="gsub">{g.error ?? (g.owners.length
                  ? <>Served by {g.owners.slice(0, 3).map((o, i) => <span key={o.name + (o.id ?? '')}>{i > 0 && ' or '}{o.website || o.report ? <a href={o.website ?? o.report} target="_blank" rel="noreferrer noopener">{o.name}</a> : o.name}{o.phone ? `, ${o.phone}` : ''}{o.note ? ` (${o.note})` : ''}</span>)}</>
                  : s.id === 'water' ? 'Outside every mapped water system: the building may use a well.' : s.id === 'sewer' ? 'Outside every mapped sewer system: the building may use a septic system.' : 'No serving company on record here.')}</span>}
              </div>
            </li>
          );
        })}
      </ul>
      {!loading && SERVICES.some((s) => !nearest[s.id]) && <p className="gsub">We check {SERVICES.length} utility categories everywhere and list nearby wells, inventory points and outfalls separately. Missing records do not rule out utilities here.</p>}
      {Object.keys(nearest).length > 0 && <p className="gsub">The white dashed lines on the map only measure the distance to the nearest record. They are not pipes or wires: connections to buildings are rarely published.</p>}
      <p className="gwarn"><MapPin size={12} aria-hidden /> Published records can be wrong, old or incomplete. Always call 811 before digging.</p>
    </div>
  );
}
