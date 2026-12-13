import { AlertTriangle, Crosshair, ExternalLink, Loader2, Save, Sparkles } from 'lucide-react';
import { LAYER_BY_ID } from '@/core/gis/meta';
import { geometryPoints, pathLengthM, formatLength } from '@/core/gis/geo';
import { SOURCE_CLASS, type Catalog } from '@/core/gis/reference';
import type { GisFeature } from '@/core/gis/types';
import type { Project } from '@/core/data/types';
import { Badge } from '@/components/ui/Badge';
import type { RefLayerStatus } from './useReferenceData';

const CLASS_TONE = { official_record: 'success', regional_dataset: 'warning', community: 'neutral', discovered: 'warning' } as const;
const STATUS_NAME = { restricted: 'Restricted', not_physical: 'Not a physical route', not_utility: 'Not utility data', download_only: 'Bulk download only', requires_agreement: 'Owner agreement needed' } as const;

/** Layers panel section: automatic public data on or off, and what each source is doing in this view. */
export function PublicDataSection({ enabled, setEnabled, catalog, catalogError, status, discovering, hidden, toggleHidden, zoom }: {
  enabled: boolean; setEnabled: (v: boolean) => void; catalog: Catalog | null; catalogError: string; status: RefLayerStatus[]; discovering: boolean;
  hidden: Set<string>; toggleHidden: (id: string) => void; zoom: number;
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
        const cls = src?.class ?? 'discovered';
        return (
          <div key={id} className="grefsrc">
            <label className="grow-row"><input type="checkbox" checked={!off} onChange={() => toggleHidden(id)} aria-label={`Show ${src?.name ?? disc?.title}`} />
              <span><b>{src ? src.name : `${disc?.service || disc?.title} · ${disc?.title}`}</b><br /><span className="gsub">{src ? src.provider : `${disc?.owner || 'Unknown publisher'} · found in ArcGIS Hub`}</span></span></label>
            <div className="grefsrc__st">
              <Badge tone={CLASS_TONE[cls]}>{SOURCE_CLASS[cls].label}</Badge>
              {off ? <span className="gsub">Hidden</span>
                : loading ? <span className="gsub"><Loader2 size={12} className="spin" /> Loading…</span>
                : needZoom.length === ls.length ? <span className="gsub">Zoom in to load (street level{zoom ? `; now ${zoom.toFixed(1)}` : ''})</span>
                : <span className="gsub">{n.toLocaleString()} in view{needZoom.length ? ` · ${needZoom.map((l) => l.title).join(', ')}: zoom in` : ''}{ls.some((l) => l.truncated) ? ' · area has more than one request returns; zoom in for all' : ''}</span>}
            </div>
            {!off && errs.length > 0 && <p className="gwarn">{errs[0].title}: {errs[0].error} Other sources are unaffected.</p>}
          </div>
        );
      })}
      {enabled && discovering && <p className="gsub"><Loader2 size={12} className="spin" /> Searching public GIS catalogs for this area…</p>}
    </section>
  );
}

/** Details for a public reference record: who published it, what it is, and what it cannot be relied on for. */
export function ReferenceDetail({ f, onZoom, onAsk, projects, canCopy, onCopy }: {
  f: GisFeature; onZoom: (f: GisFeature) => void; onAsk: (q: string) => void; projects: Project[]; canCopy: boolean; onCopy: (projectId: string | undefined) => void;
}) {
  const r = f.reference!;
  const g = f.geometry;
  const pts = geometryPoints(g);
  const at = g.kind === 'point' ? g.at : pts[Math.floor(pts.length / 2)];
  return (
    <div className="gstack">
      <div><p className="geyebrow">Public record · {LAYER_BY_ID[f.layer]?.label}</p><h3>{f.name}</h3><p className="gsub">{f.label}</p></div>
      <div className="gchips"><Badge tone={CLASS_TONE[r.class]} dot>{SOURCE_CLASS[r.class].label}</Badge><Badge tone="neutral">Not verified</Badge></div>
      <p className="gsub">{SOURCE_CLASS[r.class].hint}</p>
      <dl className="gfacts">
        <div><dt>What it is</dt><dd>{r.noun}</dd></div>
        <div><dt>Published by</dt><dd>{r.provider}</dd></div>
        <div><dt>Dataset</dt><dd>{r.homepage ? <a className="glink" href={r.homepage} target="_blank" rel="noreferrer">{r.sourceName} <ExternalLink size={11} /></a> : r.sourceName}</dd></div>
        <div><dt>{g.kind === 'point' ? 'Coordinates' : 'Midpoint'}</dt><dd>{at ? `${at[0].toFixed(6)}, ${at[1].toFixed(6)}` : '—'} (WGS 84)</dd></div>
        {g.kind === 'line' && <div><dt>Mapped length</dt><dd>{formatLength(pathLengthM(g.path))}</dd></div>}
        <div><dt>Source updated</dt><dd>{r.updated}</dd></div>
        <div><dt>Retrieved</dt><dd>{new Date(r.retrievedAt).toLocaleString()}</dd></div>
        <div><dt>Stated accuracy</dt><dd>{r.accuracy}</dd></div>
        <div><dt>License / credit</dt><dd>{r.license}{f.attribution ? ` · ${f.attribution}` : ''}</dd></div>
        <div><dt>Quality level</dt><dd>None assigned. ASCE 38 levels need documented investigation; a published map record is not one.</dd></div>
      </dl>
      {Object.keys(f.details).length > 0 && <><h4 className="gh">Attributes from the source</h4><dl className="gfacts">{Object.entries(f.details).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></>}
      <p className="gwarn"><AlertTriangle size={13} /> {r.limitations}</p>
      <div className="gbtns">
        <button className="btn btn--secondary btn--sm" onClick={() => onZoom(f)}><Crosshair size={14} /> Zoom to</button>
        <button className="btn btn--secondary btn--sm" onClick={() => onAsk(`Explain this public record (${f.name}, ${r.noun} from ${r.provider}) and how far it can be relied on for planning work here.`)}><Sparkles size={14} /> Ask AI</button>
      </div>
      {canCopy && (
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
export function SourceCatalog({ catalog, catalogError }: { catalog: Catalog | null; catalogError: string }) {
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
            <div><dt>Layers</dt><dd>{s.layers.map((l) => `${l.title} (from zoom ${l.minZoom})`).join('; ')}</dd></div>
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
