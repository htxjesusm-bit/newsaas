import { FileLink, StoredImage } from '@/core/files/storage';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Copy, Crosshair, ExternalLink, FilePlus2, Flag } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { CONFIDENCE, LAYER_BY_ID, SAFETY_NOTICE, levelAtLeast } from '@/core/gis/meta';
import { centerOf, formatArea, formatLength, geometryPoints, pathLengthM, plannedVsActual, polygonAreaM2 } from '@/core/gis/geo';
import type { GisFeature, ViewLevel } from '@/core/gis/types';
import { formatDate, timeAgo } from '@/core/format';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ProgressBar } from '@/components/ui/Badge';

const fmt = (p: [number, number]) => `${p[0].toFixed(6)}, ${p[1].toFixed(6)}`;

export function ConfidenceBadge({ c }: { c: GisFeature['confidence'] }) {
  return <Badge tone={CONFIDENCE[c].tone} dot>{CONFIDENCE[c].label}</Badge>;
}

export function AssetPanel({ feature, level, features, onSelect, onZoom, onAddNote }: {
  feature: GisFeature; level: ViewLevel; features: GisFeature[];
  onSelect: (id: string) => void; onZoom: (f: GisFeature) => void; onAddNote: (f: GisFeature) => void;
}) {
  const { data, updateFeature, can } = useSession();
  const [msg, setMsg] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [vnote, setVnote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const project = data.projects.find((p) => p.id === feature.projectId);
  const fiberCable = data.fiber.cables.find((c) => c.gisName === feature.name);
  const fiberNode = data.fiber.nodes.find((n) => n.gisName === feature.name);
  const fiberTo = fiberCable ? `/fiber/cables/${fiberCable.id}` : fiberNode ? `/fiber/closures/${fiberNode.id}` : undefined;
  const c = centerOf(feature.geometry);
  const pva = plannedVsActual(feature);
  const linked = data.gis.captures.filter((x) => x.featureId === feature.id);
  const photos = linked.filter((x) => x.photoUrl);
  const g = feature.geometry;
  const canVerify = can('projects.manage') && !feature.thirdParty && ['recorded', 'estimated', 'outdated', 'unknown'].includes(feature.confidence);
  const resolve = (name: string) => features.find((f) => f.name === name);

  const copy = async () => {
    try { await navigator.clipboard.writeText(fmt(c)); setMsg('Coordinates copied.'); } catch { setMsg('Copy is not available in this browser.'); }
  };

  return (
    <div className="asset">
      <div className="asset__head">
        <div><p className="eyebrow">{LAYER_BY_ID[feature.layer].label}</p><h3>{feature.name}</h3><p className="sub">{feature.label}</p></div>
        <ConfidenceBadge c={feature.confidence} />
      </div>
      <p className="asset__meaning">{CONFIDENCE[feature.confidence].meaning}</p>
      {feature.thirdParty && <p className="notice notice--warn">Third-party record. {SAFETY_NOTICE}</p>}
      {feature.needsVerification && <p className="notice notice--warn">Marked for field verification.</p>}

      <dl className="facts facts--tight">
        <div><dt>Status</dt><dd>{feature.status}</dd></div>
        <div><dt>Project</dt><dd>{project ? <Link className="link" to={`/projects/${project.id}`}>{project.name}</Link> : 'Not linked to a project'}</dd></div>
        {g.kind === 'line' && <div><dt>Recorded length</dt><dd>{formatLength(pathLengthM(g.path))}</dd></div>}
        {g.kind === 'polygon' && <div><dt>Area</dt><dd>{formatArea(polygonAreaM2(g.ring))}</dd></div>}
        {levelAtLeast(level, 'field') && <div><dt>GPS (WGS 84)</dt><dd>{fmt(c)}</dd></div>}
        {levelAtLeast(level, 'field') && <div><dt>Source</dt><dd>{feature.source}</dd></div>}
        {levelAtLeast(level, 'field') && <div><dt>Last field verified</dt><dd>{feature.lastVerified ? formatDate(feature.lastVerified) : 'Never'}</dd></div>}
      </dl>

      {pva && (
        <section className="asset__sec">
          <h4>Planned vs actual</h4>
          <ProgressBar value={feature.progressPct ?? pva.completionPct} tone="success" label="Installed" />
          <p className="sub">Planned {formatLength(pva.plannedM)} · installed so far {formatLength(pva.actualM)} ({feature.progressPct ?? pva.completionPct}%) · largest offset from plan {formatLength(pva.maxOffsetM)}.</p>
          <p className="sub">Offset is measured from field-recorded points against the design line. It is a comparison aid, not an acceptance result.</p>
        </section>
      )}

      <section className="asset__sec">
        <h4>Connected infrastructure</h4>
        {feature.connectedTo.length === 0 ? <p className="sub">No connections recorded.</p> : (
          <ul className="chips">{feature.connectedTo.map((n) => { const r = resolve(n); return <li key={n}>{r ? <button className="chip" onClick={() => onSelect(r.id)}>{n}</button> : <span className="chip chip--static" title="Not in current map records">{n}</span>}</li>; })}</ul>
        )}
      </section>

      {levelAtLeast(level, 'engineering') && (
        <section className="asset__sec">
          <h4>Technical attributes</h4>
          {Object.keys(feature.details).length === 0 ? <p className="sub">No attributes recorded.</p> : (
            <table className="table table--tight"><tbody>{Object.entries(feature.details).map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>)}</tbody></table>
          )}
          <p className="sub">{geometryPoints(g).length} vertices. Positions are WGS 84 and carry no stated survey accuracy unless noted in the record.</p>
        </section>
      )}

      {levelAtLeast(level, 'field') && (
        <>
          <section className="asset__sec">
            <h4>Photos</h4>
            {photos.length === 0 ? <p className="sub">No photos attached. Photos added in Field capture appear here.</p> : <div className="thumbs">{photos.map((p) => p.photoUrl && <FileLink key={p.id} src={p.photoUrl} className=""><StoredImage src={p.photoUrl} alt={p.photoName ?? 'Field photo'} /></FileLink>)}</div>}
          </section>
          <section className="asset__sec">
            <h4>Documents</h4>
            {feature.documents.length === 0 ? <p className="sub">No documents linked.</p> : <ul className="plain">{feature.documents.map((d) => <li key={d}>{d} <span className="sub">(sample record, no file)</span></li>)}</ul>}
          </section>
          {linked.length > 0 && (
            <section className="asset__sec"><h4>Field records (session only)</h4><ul className="plain">{linked.map((x) => <li key={x.id}><b>{x.type}</b> · {timeAgo(x.at)} · {x.note || 'No note'}</li>)}</ul></section>
          )}
        </>
      )}

      <section className="asset__sec">
        <h4>History</h4>
        <ul className="plain">{feature.history.map((h, i) => <li key={i}>{h.text} <span className="sub">{h.by} · {timeAgo(h.at)}</span></li>)}</ul>
      </section>

      <section className="asset__sec">
        <h4>Actions</h4>
        <div className="btn-row">
          <Button size="sm" icon={<Crosshair size={14} />} onClick={() => onZoom(feature)}>Zoom to</Button>
          <Button size="sm" icon={<Copy size={14} />} onClick={copy}>Copy coordinates</Button>
          {fiberTo && <Link className="btn btn--secondary btn--sm" to={fiberTo}><ExternalLink size={14} /> Open fiber record</Link>}
          {project && <Link className="btn btn--secondary btn--sm" to={`/projects/${project.id}`}><ExternalLink size={14} /> Open project</Link>}
          <Button size="sm" icon={<FilePlus2 size={14} />} onClick={() => onAddNote(feature)}>Add field note</Button>
          {!feature.needsVerification && <Button size="sm" icon={<Flag size={14} />} onClick={() => updateFeature(feature.id, { needsVerification: true }, 'Field verification requested.')}>Request verification</Button>}
          {canVerify && <Button size="sm" icon={<BadgeCheck size={14} />} onClick={() => setVerifying((v) => !v)}>Record verification</Button>}
        </div>
        <span className="sub" role="status">{msg}</span>
        {verifying && (
          <div className="verify">
            <p className="sub">Only record verification after a person has confirmed this asset’s position on site.</p>
            <textarea className="textarea" rows={2} value={vnote} onChange={(e) => setVnote(e.target.value)} placeholder="How was it verified? (method, who, measurements)" aria-label="Verification note" />
            <label className="check-row"><input type="checkbox" className="check" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> I confirmed this position on site</label>
            <Button size="sm" variant="primary" disabled={!confirmed || !vnote.trim()} onClick={() => {
              updateFeature(feature.id, { confidence: 'field_verified', lastVerified: new Date().toISOString(), needsVerification: false }, `Field verification recorded: ${vnote.trim()}`);
              setVerifying(false); setVnote(''); setConfirmed(false);
            }}>Confirm verification</Button>
          </div>
        )}
        {feature.thirdParty && <p className="sub">Third-party utility positions cannot be verified here. Record potholing or locate evidence as a field capture instead.</p>}
      </section>
    </div>
  );
}
