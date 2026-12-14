import type { NetworkImage } from '@/core/gis/networkImages';
import { useState } from 'react';
import { api } from '@/features/billing/client';
import { AlertTriangle, Crosshair, ExternalLink, Loader2, Save, Sparkles } from 'lucide-react';
import { LAYER_BY_ID } from '@/core/gis/meta';
import { geometryPoints, pathLengthM, formatLength } from '@/core/gis/geo';
import { depthOf } from '@/core/gis/depth';
import { EVIDENCE_CLASS, FIBER_PLACE, FIBER_STATUS, FIBER_TIER, SOURCE_CLASS, type BBox, type Catalog } from '@/core/gis/reference';
import { VerificationBadge, VerificationSection } from './VerificationSection';
import type { GisFeature } from '@/core/gis/types';
import type { Project } from '@/core/data/types';
import { Badge } from '@/components/ui/Badge';
import type { RefLayerStatus } from './useReferenceData';

const CLASS_TONE = { official_record: 'success', regional_dataset: 'warning', community: 'neutral', discovered: 'warning', company_gis: 'info' } as const;
const STATUS_NAME = { restricted: 'Restricted', not_physical: 'Not a physical route', not_utility: 'Not utility data', download_only: 'Bulk download only', requires_agreement: 'Owner agreement needed' } as const;

/** Layers panel section: automatic public data on or off, and what each source is doing in this view. */
export function PublicDataSection({ enabled, setEnabled, catalog, catalogError, status, discovering, hidden, toggleHidden, zoom, folded = 0, images = [] }: {
  enabled: boolean; setEnabled: (v: boolean) => void; catalog: Catalog | null; catalogError: string; status: RefLayerStatus[]; discovering: boolean; folded?: number;
  hidden: Set<string>; toggleHidden: (id: string) => void; zoom: number;
  /** Zoomed-out network images being drawn (see networkImages.ts). */
  images?: NetworkImage[];
}) {
  const bySource = new Map<string, RefLayerStatus[]>();
  for (const s of status) bySource.set(s.sourceId, [...(bySource.get(s.sourceId) ?? []), s]);
  const names = new Map((catalog?.sources ?? []).map((s) => [s.id, s]));
  const relevant = [...bySource.entries()].filter(([id, ls]) => hidden.has(id) || ls.some((l) => l.state !== 'outside'));
  return (
    <section className="gstack grefsec" aria-label="Public reference data">
      <div className="ghead-row"><h4 className="gh">Public reference data</h4>
        <label className="grow-row"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> <span>Load automatically</span></label></div>
      <p className="gsub">Published utility records for the area on screen (city GIS, state and federal datasets, OpenStreetMap), loaded as you move the map. Read-only and not verified: dashed rings, “Public record” in details. Never a substitute for 811 locates.</p>
      {enabled && catalogError && <p className="gwarn" role="alert"><AlertTriangle size={13} /> {catalogError}</p>}
      {enabled && !catalog && !catalogError && <p className="gsub"><Loader2 size={13} className="spin" /> Connecting to public sources…</p>}
      {enabled && catalog && relevant.length === 0 && <p className="gsub">No connected public source covers this area. Zoom in to street level to search public GIS catalogs here{discovering ? ' (searching…)' : ''}.</p>}
      {enabled && relevant.map(([id, ls]) => {
        const src = names.get(id); const disc = ls[0].discovered;
        const n = ls.reduce((a, l) => a + l.count, 0);
        const loading = ls.some((l) => l.state === 'loading'); const errs = ls.filter((l) => l.state === 'error' || l.error);
        const needZoom = ls.filter((l) => l.state === 'zoom'); const off = hidden.has(id);
        const gc = id.startsWith('gc:');
        const cls = gc ? 'company_gis' : src?.class ?? 'discovered';
        return (
          <div key={id} className="grefsrc">
            <label className="grow-row"><input type="checkbox" checked={!off} onChange={() => toggleHidden(id)} aria-label={`Show ${gc ? `GIS Cloud ${ls[0].title.split(':')[0]}` : src?.name ?? disc?.title}`} />
              <span><b>{gc ? `GIS Cloud: ${ls[0].title.split(':')[0]}` : src ? src.name : `${disc?.service || disc?.title} · ${disc?.title}`}</b><br /><span className="gsub">{gc ? `Your GIS Cloud account · ${ls.map((l) => l.title.split(': ').slice(1).join(': ')).join(', ')}` : src ? src.provider : `${disc?.owner || 'Unknown publisher'} · found in ArcGIS Hub`}</span></span></label>
            <div className="grefsrc__st">
              <Badge tone={CLASS_TONE[cls]}>{SOURCE_CLASS[cls].label}</Badge>
              {off ? <span className="gsub">Hidden</span>
                : loading ? <span className="gsub"><Loader2 size={12} className="spin" /> Loading…</span>
                : needZoom.length === ls.length && !n ? <span className="gsub">Zoom in to load (street level{zoom ? `; now ${zoom.toFixed(1)}` : ''})</span>
                : <span className="gsub">{n.toLocaleString()} in view{ls.some((l) => l.simplified) ? ' · simplified for this zoom; full records at street level' : ''}{needZoom.some((l) => l.count) ? ' · showing lines already loaded; zoom in to load more' : ''}{needZoom.some((l) => !l.count) ? ` · ${needZoom.filter((l) => !l.count).map((l) => l.title).join(', ')}: zoom in` : ''}{ls.some((l) => l.truncated) ? ' · area has more than one request returns; zoom in for all' : ''}</span>}
            </div>
            {!off && images.filter((im) => im.sourceId === id && zoom >= im.minZoom && zoom < im.maxZoom).map((im) => (
              <p key={im.id} className="gsub">Zoomed out: {im.title.toLowerCase()} drawn as an image by {im.provider} ({im.shows}). A picture of their records, not clickable: zoom in for the records.</p>
            ))}
            {!off && errs.length > 0 && <p className="gwarn">{errs[0].title}: {errs[0].error} Other sources are unaffected.</p>}
          </div>
        );
      })}
      {enabled && discovering && <p className="gsub"><Loader2 size={12} className="spin" /> Searching public GIS catalogs for this area…</p>}
      {enabled && folded > 0 && <p className="gsub">{folded} OpenStreetMap point{folded === 1 ? '' : 's'} within 4 m of the same kind of official city record {folded === 1 ? 'is' : 'are'} shown once, as the official record.</p>}
    </section>
  );
}

/** Details for a public reference record: who published it, what it is, and what it cannot be relied on for. */
export function ReferenceDetail({ f, onZoom, onAsk, projects, canCopy, onCopy, others = [], coverage, onSelect }: {
  others?: GisFeature[]; coverage?: BBox; onSelect?: (id: string) => void;
  f: GisFeature; onZoom: (f: GisFeature) => void; onAsk: (q: string) => void; projects: Project[]; canCopy: boolean; onCopy: (projectId: string | undefined) => void;
}) {
  const r = f.reference!;
  const g = f.geometry;
  const pts = geometryPoints(g);
  const at = g.kind === 'point' ? g.at : pts[Math.floor(pts.length / 2)];
  return (
    <div className="gstack">
      <div><p className="geyebrow">{r.class === 'company_gis' ? 'GIS Cloud record' : 'Public record'} · {LAYER_BY_ID[f.layer]?.label}</p><h3>{f.name}</h3><p className="gsub">{f.label}</p></div>
      <div className="gchips"><Badge tone={CLASS_TONE[r.class]} dot>{r.class === 'discovered' && r.reviewed ? 'Discovered public layer (reviewed)' : SOURCE_CLASS[r.class].label}</Badge><VerificationBadge f={f} others={others} /></div>
      <p className="gsub">{r.class === 'discovered' && r.reviewed ? 'Found in a public GIS catalog, then reviewed by Ractify for content and terms. Not verified in the field.' : SOURCE_CLASS[r.class].hint}</p>
      {r.simplified && <p className="gnote">Simplified for this zoom level: the line is generalized for display and the source attributes are not loaded yet. Use Zoom to for the full record.</p>}
      <dl className="gfacts">
        <div><dt>What it is</dt><dd>{r.noun}</dd></div>
        <div><dt>{r.class === 'company_gis' ? 'From' : 'Published by'}</dt><dd>{r.provider}</dd></div>
        <div><dt>Dataset</dt><dd>{r.homepage ? <a className="glink" href={r.homepage} target="_blank" rel="noreferrer">{r.sourceName} <ExternalLink size={11} /></a> : r.sourceName}</dd></div>
        <div><dt>{g.kind === 'point' ? 'Coordinates' : 'Midpoint'}</dt><dd>{at ? `${at[0].toFixed(6)}, ${at[1].toFixed(6)}` : '—'} (WGS 84)</dd></div>
        {g.kind === 'line' && !r.simplified && <div><dt>Mapped length</dt><dd>{formatLength(pathLengthM(g.path))}</dd></div>}
        <div><dt>Source updated</dt><dd>{r.updated}</dd></div>
        <div><dt>Retrieved</dt><dd>{new Date(r.retrievedAt).toLocaleString()}</dd></div>
        <div><dt>Stated accuracy</dt><dd>{r.accuracy}</dd></div>
        <div><dt>License / credit</dt><dd>{r.license}{f.attribution ? ` · ${f.attribution}` : ''}</dd></div>
        <div><dt>Quality level</dt><dd>None assigned. ASCE 38 levels need documented investigation; a published map record is not one.</dd></div>
        {r.fiber && <>
          {r.fiber.place && <div><dt>Placement</dt><dd>{FIBER_PLACE[r.fiber.place]} <span className="gsub">(stated in “{r.fiber.from.place}”)</span></dd></div>}
          {r.fiber.tier && <div><dt>Network tier</dt><dd>{FIBER_TIER[r.fiber.tier]} <span className="gsub">(stated in “{r.fiber.from.tier}”)</span></dd></div>}
          {r.fiber.status && <div><dt>Status</dt><dd>{FIBER_STATUS[r.fiber.status]} <span className="gsub">(stated in “{r.fiber.from.status}”)</span></dd></div>}
          {r.fiber.owner && <div><dt>Owner</dt><dd>{r.fiber.owner} <span className="gsub">(as recorded in “{r.fiber.from.owner}”; not confirmed)</span></dd></div>}
          {r.fiber.fibers && <div><dt>Fibers</dt><dd>{r.fiber.fibers} <span className="gsub">(stated in “{r.fiber.from.fibers}”)</span></dd></div>}
        </>}
        {(() => { const d = depthOf(f); return d ? <div><dt>Depth</dt><dd>{d.kind === 'estimated' ? `Estimated ${d.ft} ft: typical for this asset type. The source states no depth.` : `${d.ft.toFixed(1)} ft (${d.note})`}</dd></div> : null; })()}
        {f.layer === 'telecom' && !r.fiber?.place && <div><dt>Placement</dt><dd>Not stated by the source (aerial or underground unknown)</dd></div>}
        {r.evidence && <>
          <div><dt>Evidence</dt><dd>{EVIDENCE_CLASS[r.evidence.cls] ?? r.evidence.cls}</dd></div>
          <div><dt>Verification stated by source</dt><dd>{r.evidence.verificationMethod ?? 'None stated'}</dd></div>
          {r.evidence.statedAccuracy && <div><dt>Accuracy stated by source</dt><dd>{r.evidence.statedAccuracy}</dd></div>}
          <div><dt>Source coordinate system</dt><dd>{r.evidence.sourceCrs ?? 'Not stated'} (shown in WGS 84)</dd></div>
          {r.evidence.publisherUpdated && <div><dt>Record edited by publisher</dt><dd>{r.evidence.publisherUpdated.slice(0, 10)}</dd></div>}
          <div><dt>Stored by Ractify</dt><dd>{new Date(r.evidence.storedAt).toLocaleDateString()}{r.evidence.version > 1 ? ` · version ${r.evidence.version} (changed by the publisher since first collected)` : ''}</dd></div>
        </>}
      </dl>
      <VerificationSection f={f} others={others} coverage={coverage} onSelect={onSelect} />
      {Object.keys(f.details).length > 0 && <><h4 className="gh">Attributes from the source</h4><dl className="gfacts">{Object.entries(f.details).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></>}
      <p className="gwarn"><AlertTriangle size={13} /> {r.limitations}</p>
      <div className="gbtns">
        <button className="btn btn--secondary btn--sm" onClick={() => onZoom(f)}><Crosshair size={14} /> Zoom to</button>
        <button className="btn btn--secondary btn--sm" onClick={() => onAsk(`Explain this public record (${f.name}, ${r.noun} from ${r.provider}) and how far it can be relied on for planning work here.`)}><Sparkles size={14} /> Ask AI</button>
      </div>
      {canCopy && !r.simplified && (
        <details className="gsrc__why"><summary>Save a copy to company records</summary>
          <form className="gstack" onSubmit={(e) => { e.preventDefault(); const v = new FormData(e.currentTarget).get('project') as string; onCopy(v || undefined); }}>
            <p className="gsub">The copy keeps this source, its attributes and the retrieval date, and is marked unverified. It can then be edited, verified or rated like your own records.</p>
            <label className="gfield">Project<select className="select" name="project" defaultValue=""><option value="">No project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <button className="btn btn--primary btn--sm" type="submit"><Save size={14} /> Save copy</button>
          </form>
        </details>
      )}
    </div>
  );
}

/** Data sources panel: every connected public source, and researched sources that cannot be connected, with why. */
const HEALTH_TONE = { ok: 'success', degraded: 'warning', down: 'danger', unknown: 'neutral' } as const;
const HEALTH_TEXT = { ok: 'Answering', degraded: 'Partly answering', down: 'Not answering', unknown: 'Not checked yet' } as const;

export function SourceCatalog({ catalog, catalogError, companyId, viewBounds }: { catalog: Catalog | null; catalogError: string; companyId?: string; viewBounds?: () => [number, number, number, number] | null }) {
  const [cov, setCov] = useState<{ busy?: boolean; text?: string; rows?: { layer_id: string; category: string; records: number; last_retrieved: string }[] }>({});
  const checkCoverage = async () => {
    const b = viewBounds?.();
    if (!b || !companyId) return;
    const span = Math.max(b[2] - b[0], b[3] - b[1]);
    const c = span > 0.5 ? [((b[0] + b[2]) / 2) - 0.25, ((b[1] + b[3]) / 2) - 0.25, ((b[0] + b[2]) / 2) + 0.25, ((b[1] + b[3]) / 2) + 0.25] : b;
    setCov({ busy: true });
    try {
      const r = await api<{ stored: { layer_id: string; category: string; records: number; last_retrieved: string }[] | null }>('/api/gis/public', { method: 'POST', body: { companyId, action: 'coverage', bbox: c } });
      setCov(r.stored === null ? { text: 'The shared database store is not set up yet, so records are kept in server memory only. Run the migration 20261213000006_public_gis_store.sql in Supabase.' } : { rows: r.stored, text: r.stored.length ? undefined : 'No public records stored for this area yet. They are stored as soon as someone views the area at street level.' });
    } catch (e) { setCov({ text: (e as Error).message }); }
  };
  const health = new Map((catalog?.health ?? []).map((h) => [h.layerId, h]));
  const titles = new Map((catalog?.sources ?? []).flatMap((s) => s.layers.map((l) => [l.id, `${s.name}: ${l.title}`] as const)));
  if (catalogError) return <p className="gwarn">Public source list unavailable: {catalogError}</p>;
  if (!catalog) return <p className="gsub"><Loader2 size={13} className="spin" /> Loading public source list…</p>;
  return (
    <div className="gstack">
      <h4 className="gh">Connected public sources ({catalog.sources.length})</h4>
      <p className="gsub">These load automatically for the area on the map. Areas without a connected source are searched in public GIS catalogs (ArcGIS Hub) at street level; layers found there are marked “not reviewed”.</p>
      {catalog.sources.map((s) => (
        <details key={s.id} className="gcard gsrc">
          <summary><b>{s.name}</b> <Badge tone={CLASS_TONE[s.class]}>{SOURCE_CLASS[s.class].label}</Badge><br /><span className="gsub">{s.provider} · {s.coverageLabel}</span></summary>
          <dl className="gfacts">
            <div><dt>Contains</dt><dd>{s.contents}</dd></div>
            <div><dt>Layers</dt><dd><ul className="gplain">{s.layers.map((l) => { const h = health.get(l.id); return (
              <li key={l.id}>{l.title} (from zoom {l.minZoom}) <Badge tone={HEALTH_TONE[h?.status ?? 'unknown']}>{HEALTH_TEXT[h?.status ?? 'unknown']}</Badge>
                {h && <span className="gsub">{h.recordCount !== undefined ? ` · ${h.recordCount.toLocaleString()} records published` : ''}{h.lastEdit ? ` · publisher last edited ${h.lastEdit.slice(0, 10)}` : ''}{h.crs ? ` · stored in ${h.crs}` : ''}{h.lastChecked ? ` · checked ${new Date(h.lastChecked).toLocaleDateString()}` : ''}{h.status === 'down' && h.lastError ? ` · ${h.lastError}` : ''}</span>}</li>); })}</ul></dd></div>
            <div><dt>Geometry</dt><dd>{s.geometry}</dd></div>
            <div><dt>Updated</dt><dd>{s.updated}</dd></div>
            <div><dt>Accuracy</dt><dd>{s.accuracy}</dd></div>
            <div><dt>Coordinate system</dt><dd>{s.crs}</dd></div>
            <div><dt>Access</dt><dd>{s.access}</dd></div>
            <div><dt>License</dt><dd>{s.license}</dd></div>
            <div><dt>Credit</dt><dd>{s.attribution}</dd></div>
            <div><dt>Limits</dt><dd>{s.limitations}</dd></div>
          </dl>
          <a className="glink" href={s.homepage} target="_blank" rel="noreferrer">Publisher page <ExternalLink size={11} /></a>
        </details>
      ))}
      <h4 className="gh">Stored for the area on screen</h4>
      <p className="gsub">Public records are kept once for all companies in a spatially indexed store, refreshed when a publisher edits its data (checked daily).</p>
      <button className="btn btn--secondary btn--sm" disabled={cov.busy || !viewBounds} onClick={() => void checkCoverage()}>{cov.busy ? 'Checking…' : 'Check stored records here'}</button>
      {cov.text && <p className="gsub">{cov.text}</p>}
      {cov.rows && cov.rows.length > 0 && <ul className="gplain">{cov.rows.map((r) => <li key={r.layer_id}>{titles.get(r.layer_id) ?? r.layer_id}: {Number(r.records).toLocaleString()} records, last retrieved {new Date(r.last_retrieved).toLocaleDateString()}</li>)}</ul>}
      <h4 className="gh">Researched, not connected ({catalog.unconnected.length})</h4>
      {catalog.unconnected.map((u) => (
        <div key={u.id} className="gcard gsrc">
          <div><b>{u.name}</b> <Badge tone="neutral">{STATUS_NAME[u.status]}</Badge><br /><span className="gsub">{u.provider}</span></div>
          <p className="gsub">{u.contents}</p>
          <p>{u.reason}</p>
        </div>
      ))}
    </div>
  );
}
