import { depthOf, FT_PER_M } from '@/core/gis/depth';
import { lineVertical, structure3d } from '@/core/gis/stand3d';
import { structureDepth } from '@/core/gis/recordDepth';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Copy, Crosshair, ExternalLink, FilePlus2, Flag, Move, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { FileLink, StoredImage } from '@/core/files/storage';
import { useSession } from '@/core/company/SessionProvider';
import { canWriteCollection } from '@/core/data/permissions';
import { COLLECTION_METHOD, CONFIDENCE, CONFIDENCE_ORDER, CONSTRUCTION, CONSTRUCTION_ORDER, EVIDENCE, EVIDENCE_ORDER, LAYER_BY_ID, QUALITY, QUALITY_ORDER, SAFETY_NOTICE, levelAtLeast } from '@/core/gis/meta';
import { centerOf, formatArea, formatLength, geometryPoints, pathLengthM, plannedVsActual, polygonAreaM2 } from '@/core/gis/geo';
import { checkQuality, explainConfidence, highestSupported } from '@/core/gis/quality';
import type { ConstructionStatus, Confidence, EvidenceKind, GisFeature, QualityLevel, ViewLevel } from '@/core/gis/types';
import { formatDate, timeAgo } from '@/core/format';
import { uid } from '@/core/ids';
import { Badge, ProgressBar } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ProfileView } from './ProfileView';
import { VerificationBadge, VerificationSection } from './VerificationSection';

const fmt = (p: [number, number]) => `${p[0].toFixed(6)}, ${p[1].toFixed(6)}`;
const MANAGERS = ['owner', 'admin', 'project_manager'];

export function ConfidenceBadge({ c }: { c: Confidence }) {
  return <Badge tone={CONFIDENCE[c].tone} dot>{CONFIDENCE[c].label}</Badge>;
}

/** Depth in words: what the record states (and how it was read), else the estimate the 3D view uses, else nothing. */
function recordedDepth(f: GisFeature, others: GisFeature[]): string {
  const ft = (m: number) => `${(m * FT_PER_M).toFixed(1)} ft`;
  const s = structureDepth(f);
  const body = structure3d(f);
  if (!s && (body?.basis === 'marker' || body?.basis === 'record_height')) return body.note;
  if (s) return `${ft(s.m)}, from the record: ${s.note}`;
  const v = f.geometry.kind === 'line' ? lineVertical(f, others.filter((o) => o.geometry.kind === 'point')) : null;
  // These notes say what the record leaves out, so they are not "from the record".
  if (v && (v.basis === 'unplaced' || v.basis === 'overhead' || v.basis === 'surface')) return `${v.note}.`;
  if (v && v.basis !== 'estimated') return `${v.coverM ? `Top of pipe ${ft(v.coverM[0])}${Math.abs(v.coverM[0] - v.coverM[1]) > 0.05 ? ` to ${ft(v.coverM[1])}` : ''} deep. ` : ''}From the record, not measured by you: ${v.note}`;
  const d = depthOf(f);
  return d ? `Not recorded. Estimated ${d.ft} ft (typical for this asset type; enter a real depth to replace it)` : 'Not recorded';
}

export function AssetPanel({ feature, level, features, compareWith, onSelect, onZoom, onAddNote, onAsk, onDeleted, onReshape }: {
  feature: GisFeature; level: ViewLevel; features: GisFeature[];
  /** Records from every loaded source (company and public), for verification and source comparison. */
  compareWith?: GisFeature[];
  onSelect: (id: string) => void; onZoom: (f: GisFeature) => void; onAddNote: (f: GisFeature) => void; onAsk: (q: string) => void; onDeleted: () => void;
  onReshape?: (f: GisFeature) => void;
}) {
  const { data, updateFeature, deleteFeature, role, user } = useSession();
  const canEdit = canWriteCollection(role, 'gis.features');
  const isManager = MANAGERS.includes(role);
  const [msg, setMsg] = useState('');
  const [mode, setMode] = useState<'none' | 'edit' | 'evidence' | 'quality' | 'verify' | 'delete' | 'depth'>('none');
  const project = data.projects.find((p) => p.id === feature.projectId);
  const def = LAYER_BY_ID[feature.layer];
  const fiberCable = data.fiber.cables.find((c) => c.gisName === feature.name);
  const fiberNode = data.fiber.nodes.find((n) => n.gisName === feature.name);
  const fiberTo = fiberCable ? `/fiber/cables/${fiberCable.id}` : fiberNode ? `/fiber/closures/${fiberNode.id}` : undefined;
  const c = centerOf(feature.geometry);
  const pva = plannedVsActual(feature);
  const linked = data.gis.captures.filter((x) => x.featureId === feature.id);
  const media = linked.filter((x) => x.photoUrl || x.videoUrl || x.audioUrl);
  const g = feature.geometry;
  const suggestion = highestSupported(feature.evidence);
  const reasons = useMemo(() => explainConfidence(feature), [feature]);
  const crew = data.crews.map((x) => ({ id: x.id, name: x.crew })).find((x) => x.id === feature.crewId);
  const resolve = (name: string) => features.find((f) => f.name === name);

  const copy = async () => { try { await navigator.clipboard.writeText(fmt(c)); setMsg('Coordinates copied.'); } catch { setMsg('Copy is not available in this browser.'); } };
  const setStatus = (s: ConstructionStatus | '') => {
    if (!s) { updateFeature(feature.id, { constructionStatus: undefined }, 'Construction status cleared.'); return; }
    updateFeature(feature.id, { constructionStatus: s }, `Construction status set to ${CONSTRUCTION[s].label}.`);
  };

  return (
    <div className="gasset">
      <div className="gasset__head">
        <div><p className="geyebrow">{def?.noun ?? feature.layer}{feature.thirdParty ? ' · third-party record' : ''}</p><h3>{feature.name}</h3><p className="gsub">{feature.label}</p></div>
        <div className="gasset__badges"><VerificationBadge f={feature} others={compareWith ?? features} /><ConfidenceBadge c={feature.confidence} />{feature.quality && <span className="gql" style={{ borderColor: QUALITY[feature.quality.level].color, color: QUALITY[feature.quality.level].color }}>{feature.quality.level}</span>}</div>
      </div>
      {feature.thirdParty && <p className="gwarn">{SAFETY_NOTICE}</p>}
      {feature.needsVerification && <p className="gnote">Field verification requested.</p>}

      <dl className="gfacts">
        {!feature.thirdParty && <div><dt>Construction</dt><dd>{feature.constructionStatus ? <span className="gstatus" style={{ ['--c' as string]: CONSTRUCTION[feature.constructionStatus].color }}>{CONSTRUCTION[feature.constructionStatus].label}</span> : 'Not set'}</dd></div>}
        <div><dt>Status note</dt><dd>{feature.status || '—'}</dd></div>
        <div><dt>Project</dt><dd>{project ? <Link className="link" to={`/projects/${project.id}`}>{project.name}</Link> : 'Not linked'}</dd></div>
        {crew && <div><dt>Crew</dt><dd>{crew.name}</dd></div>}
        {g.kind === 'line' && <div><dt>Length</dt><dd>{formatLength(pathLengthM(g.path))}</dd></div>}
        {g.kind === 'polygon' && <div><dt>Area</dt><dd>{formatArea(polygonAreaM2(g.ring))}</dd></div>}
        <div><dt>Location (WGS 84)</dt><dd>{fmt(c)}</dd></div>
        <div><dt>Depth</dt><dd>{typeof feature.depthM === 'number' ? `${feature.depthM.toFixed(2)} m (${(feature.depthM * 3.2808).toFixed(1)} ft), ${feature.depthSource ?? 'source not stated'}` : feature.depthProfile?.length ? `${feature.depthProfile.length} profile station(s)` : recordedDepth(feature, compareWith ?? features)}</dd></div>
        <div><dt>Source</dt><dd>{feature.source || 'Not recorded'}</dd></div>
        <div><dt>Collected by</dt><dd>{feature.collectionMethod ? COLLECTION_METHOD[feature.collectionMethod]?.label ?? feature.collectionMethod : 'Not stated'}</dd></div>
        {feature.dataDate && <div><dt>Data date</dt><dd>{formatDate(feature.dataDate)}</dd></div>}
        {feature.attribution && <div><dt>Data provider</dt><dd>{feature.attribution}</dd></div>}
        {feature.importId && <div><dt>Imported</dt><dd>{data.gis.imports?.find((i) => i.id === feature.importId)?.name ?? 'Yes'}</dd></div>}
        <div><dt>Last field verified</dt><dd>{feature.lastVerified ? formatDate(feature.lastVerified) : 'Never'}</dd></div>
        {feature.createdAt && <div><dt>Added</dt><dd>{formatDate(feature.createdAt)}</dd></div>}
      </dl>
      <VerificationSection f={feature} others={compareWith ?? features} imports={data.gis.imports} onSelect={onSelect} />

      {canEdit && !feature.thirdParty && (
        <section className="gsec">
          <h4>Construction status</h4>
          <div className="gchips">{CONSTRUCTION_ORDER.map((s) => {
            const locked = s === 'field_verified' && !isManager;
            return <button key={s} className={`gchip${feature.constructionStatus === s ? ' is-on' : ''}`} disabled={locked} title={locked ? 'Only project managers, admins and owners can mark work field verified.' : CONSTRUCTION[s].meaning} onClick={() => setStatus(s)}>{CONSTRUCTION[s].label}</button>;
          })}<button className="gchip" onClick={() => setStatus('')}>Clear</button></div>
          <p className="gsub">Status is only changed by a person. Field captures never mark work complete on their own; a reviewer approves them first.</p>
        </section>
      )}

      {pva && (
        <section className="gsec">
          <h4>Planned vs actual</h4>
          <ProgressBar value={feature.progressPct ?? pva.completionPct} tone="success" label="Installed length" />
          <p className="gsub">Planned {formatLength(pva.plannedM)} · as-built recorded {formatLength(pva.actualM)} ({feature.progressPct ?? pva.completionPct}% of planned length) · largest offset from plan {formatLength(pva.maxOffsetM)}. Length recorded is not acceptance of the work.</p>
        </section>
      )}

      <section className="gsec">
        <div className="ghead-row"><h4>Data confidence</h4><button className="glink" onClick={() => onAsk(`Explain the data confidence of ${feature.name} and what investigation would improve it.`)}><Sparkles size={13} /> Ask AI</button></div>
        <ul className="gplain gwhy">{reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
        {suggestion && suggestion !== feature.quality?.level && <p className="gsub">The evidence on file meets the minimum for <b>{suggestion}</b>. A reviewer must assign a level; it is never set automatically.</p>}
        <div className="gbtns">
          {canEdit && <Button size="sm" icon={<Plus size={14} />} onClick={() => setMode(mode === 'evidence' ? 'none' : 'evidence')}>Add evidence</Button>}
          {isManager && <Button size="sm" icon={<BadgeCheck size={14} />} onClick={() => setMode(mode === 'quality' ? 'none' : 'quality')}>Quality level</Button>}
        </div>
        {mode === 'evidence' && <EvidenceForm onCancel={() => setMode('none')} onSave={(e, note) => { updateFeature(feature.id, { evidence: [...(feature.evidence ?? []), { ...e, id: uid('ev'), at: new Date().toISOString(), by: user.name }] }, note); setMode('none'); }} />}
        {mode === 'quality' && <QualityForm feature={feature} onCancel={() => setMode('none')} onSave={(level, basis) => {
          if (!level) updateFeature(feature.id, { quality: undefined }, 'Quality level removed.');
          else updateFeature(feature.id, { quality: { level, basis, by: user.name, at: new Date().toISOString() } }, `Quality level set to ${level}: ${basis}`);
          setMode('none');
        }} />}
      </section>

      {g.kind === 'line' && levelAtLeast(level, 'field') && (
        <section className="gsec">
          <div className="ghead-row"><h4>Underground profile</h4>{canEdit && <button className="glink" onClick={() => setMode(mode === 'depth' ? 'none' : 'depth')}>{mode === 'depth' ? 'Close' : 'Edit depths'}</button>}</div>
          {mode === 'depth' && <DepthEditor feature={feature} onSave={(pts) => { updateFeature(feature.id, { depthProfile: pts }, `Depth profile updated (${pts.length} station${pts.length === 1 ? '' : 's'}).`); setMode('none'); }} />}
          <ProfileView line={feature} features={features} onSelect={onSelect} />
        </section>
      )}
      {g.kind === 'point' && canEdit && mode === 'depth' && <DepthPointEditor feature={feature} onSave={(d, src) => { updateFeature(feature.id, { depthM: d, depthSource: d === undefined ? undefined : src }, d === undefined ? 'Depth cleared.' : `Depth recorded: ${d} m (${src}).`); setMode('none'); }} />}

      <section className="gsec">
        <h4>Connected infrastructure</h4>
        {feature.connectedTo.length === 0 ? <p className="gsub">No connections recorded.</p> : (
          <ul className="gchips">{feature.connectedTo.map((n) => { const r = resolve(n); return <li key={n}>{r ? <button className="gchip" onClick={() => onSelect(r.id)}>{n}</button> : <span className="gchip is-static" title="Not in the current map records">{n}</span>}</li>; })}</ul>
        )}
      </section>

      {levelAtLeast(level, 'engineering') && (
        <section className="gsec">
          <h4>Attributes</h4>
          {Object.keys(feature.details).length === 0 ? <p className="gsub">No attributes recorded.</p> : (
            <table className="gtable"><tbody>{Object.entries(feature.details).map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>)}</tbody></table>
          )}
          <p className="gsub">{geometryPoints(g).length} vertices, WGS 84. No survey accuracy is implied unless an evidence entry states one.</p>
        </section>
      )}

      <section className="gsec">
        <h4>Field records ({linked.length})</h4>
        {media.length > 0 && <div className="gthumbs">{media.map((p) => p.photoUrl ? <FileLink key={p.id} src={p.photoUrl} className=""><StoredImage src={p.photoUrl} alt={p.photoName ?? 'Field photo'} /></FileLink> : <FileLink key={p.id} src={(p.videoUrl ?? p.audioUrl)!} className="gthumb-file">{p.videoUrl ? 'Video' : 'Voice note'}</FileLink>)}</div>}
        {linked.length === 0 ? <p className="gsub">No field records linked. Add one with “Add field record”.</p> : <ul className="gplain">{linked.slice(0, 12).map((x) => <li key={x.id}><b>{x.type}</b> · {x.by} · {timeAgo(x.at)} · <Badge tone={x.review === 'approved' ? 'success' : x.review === 'rejected' ? 'neutral' : 'warning'}>{x.review ?? 'pending'}</Badge>{x.note && <span className="gsub block">{x.note}</span>}</li>)}</ul>}
      </section>

      <section className="gsec">
        <h4>Documents</h4>
        {feature.documents.length === 0 ? <p className="gsub">No documents linked.</p> : <ul className="gplain">{feature.documents.map((d) => <li key={d}>{d.startsWith('sb://') ? <FileLink src={d}>{d.split('/').pop()}</FileLink> : d}</li>)}</ul>}
      </section>

      <section className="gsec">
        <h4>History</h4>
        <ul className="gplain">{feature.history.slice(0, 20).map((h, i) => <li key={i}>{h.text} <span className="gsub">{h.by} · {timeAgo(h.at)}</span></li>)}</ul>
      </section>

      <section className="gsec">
        <h4>Actions</h4>
        <div className="gbtns">
          <Button size="sm" icon={<Crosshair size={14} />} onClick={() => onZoom(feature)}>Zoom to</Button>
          <Button size="sm" icon={<Copy size={14} />} onClick={copy}>Copy coordinates</Button>
          <Button size="sm" icon={<FilePlus2 size={14} />} onClick={() => onAddNote(feature)}>Add field record</Button>
          {g.kind === 'point' && canEdit && <Button size="sm" onClick={() => setMode(mode === 'depth' ? 'none' : 'depth')}>Record depth</Button>}
          <Button size="sm" icon={<Sparkles size={14} />} onClick={() => onAsk(g.kind === 'line' ? `Show all recorded utilities near ${feature.name} and summarize the potential conflicts.` : `Explain the infrastructure near ${feature.name}.`)}>Ask AI about this</Button>
          {fiberTo && <Link className="btn btn--secondary btn--sm" to={fiberTo}><ExternalLink size={14} /> Fiber record</Link>}
          {!feature.needsVerification && canEdit && <Button size="sm" icon={<Flag size={14} />} onClick={() => updateFeature(feature.id, { needsVerification: true }, 'Field verification requested.')}>Request verification</Button>}
          {canEdit && !feature.thirdParty && ['recorded', 'estimated', 'outdated', 'unknown'].includes(feature.confidence) && isManager && <Button size="sm" icon={<BadgeCheck size={14} />} onClick={() => setMode(mode === 'verify' ? 'none' : 'verify')}>Record field verification</Button>}
          {canEdit && <Button size="sm" icon={<Pencil size={14} />} onClick={() => setMode(mode === 'edit' ? 'none' : 'edit')}>Edit</Button>}
          {canEdit && onReshape && <Button size="sm" icon={<Move size={14} />} onClick={() => onReshape(feature)}>{g.kind === 'point' ? 'Move' : 'Edit shape'}</Button>}
          {canEdit && <Button size="sm" variant="danger" icon={<Trash2 size={14} />} onClick={() => setMode('delete')}>Delete</Button>}
        </div>
        <span className="gsub" role="status">{msg}</span>
        {mode === 'verify' && <VerifyForm onCancel={() => setMode('none')} onSave={(note, acc) => {
          updateFeature(feature.id, { confidence: 'field_verified', lastVerified: new Date().toISOString(), needsVerification: false, evidence: [...(feature.evidence ?? []), { id: uid('ev'), kind: 'observed', at: new Date().toISOString(), by: user.name, method: note, accuracyM: acc }] }, `Field verification recorded: ${note}`);
          setMode('none');
        }} />}
        {mode === 'edit' && <EditForm feature={feature} crews={data.crews.map((x) => ({ id: x.id, name: x.crew }))} projects={data.projects.filter((p) => !p.archivedAt)} onCancel={() => setMode('none')} onSave={(patch) => { updateFeature(feature.id, patch, 'Record edited.'); setMode('none'); }} />}
        {mode === 'delete' && (
          <div className="gconfirm" role="alertdialog" aria-label="Confirm delete">
            <p><b>Delete {feature.name}?</b> The record, its evidence and history are removed for everyone in the company. Field records linked to it are kept. This cannot be undone.</p>
            <div className="gbtns"><Button size="sm" variant="danger" onClick={() => { deleteFeature(feature.id); onDeleted(); }}>Delete record</Button><Button size="sm" onClick={() => setMode('none')}>Cancel</Button></div>
          </div>
        )}
      </section>
    </div>
  );
}

function EvidenceForm({ onSave, onCancel }: { onSave: (e: { kind: EvidenceKind; method: string; accuracyM?: number; depthM?: number; note?: string }, note: string) => void; onCancel: () => void }) {
  const [kind, setKind] = useState<EvidenceKind>('documented');
  const [method, setMethod] = useState(''); const [acc, setAcc] = useState(''); const [depth, setDepth] = useState(''); const [unit, setUnit] = useState<'ft' | 'm'>('ft');
  const toM = (v: string) => (v.trim() === '' ? undefined : unit === 'ft' ? Number(v) / 3.2808 : Number(v));
  return (
    <div className="gform">
      <label className="gfield">Kind of evidence<select className="select" value={kind} onChange={(e) => setKind(e.target.value as EvidenceKind)}>{EVIDENCE_ORDER.map((k) => <option key={k} value={k}>{EVIDENCE[k].label}</option>)}</select><span className="gsub">{EVIDENCE[kind].meaning}</span></label>
      <label className="gfield">Method and source *<input className="input" value={method} onChange={(e) => setMethod(e.target.value)} placeholder="e.g. Vacuum excavation by ABC Locating, ticket 2412-0099" /></label>
      <div className="gform__row">
        <label className="gfield">Horizontal accuracy<input className="input" inputMode="decimal" value={acc} onChange={(e) => setAcc(e.target.value)} placeholder={unit} /></label>
        <label className="gfield">Depth to top<input className="input" inputMode="decimal" value={depth} onChange={(e) => setDepth(e.target.value)} placeholder={unit} /></label>
        <label className="gfield">Unit<select className="select" value={unit} onChange={(e) => setUnit(e.target.value as 'ft' | 'm')}><option value="ft">ft</option><option value="m">m</option></select></label>
      </div>
      <div className="gbtns"><Button size="sm" variant="primary" disabled={!method.trim()} onClick={() => onSave({ kind, method: method.trim(), accuracyM: toM(acc), depthM: toM(depth) }, `${EVIDENCE[kind].label} evidence added: ${method.trim()}`)}>Save evidence</Button><Button size="sm" onClick={onCancel}>Cancel</Button></div>
    </div>
  );
}

function QualityForm({ feature, onSave, onCancel }: { feature: GisFeature; onSave: (l: QualityLevel | null, basis: string) => void; onCancel: () => void }) {
  const [level, setLevel] = useState<QualityLevel>(feature.quality?.level ?? highestSupported(feature.evidence) ?? 'QL-D');
  const [basis, setBasis] = useState('');
  const chk = checkQuality(level, feature.evidence);
  return (
    <div className="gform">
      <div className="gchips">{QUALITY_ORDER.map((q) => <button key={q} className={`gchip${level === q ? ' is-on' : ''}`} onClick={() => setLevel(q)}>{q}</button>)}</div>
      <p className="gsub"><b>{QUALITY[level].label}:</b> {QUALITY[level].meaning} Requires {QUALITY[level].requires.toLowerCase()}</p>
      {chk.met ? <p className="gok">The evidence on file meets the minimum for {level}.</p> : <p className="gwarn">Cannot assign {level}: the record is missing {chk.missing.join(' and ')}. Add that evidence first.</p>}
      <label className="gfield">Basis for this level *<textarea className="textarea" rows={2} value={basis} onChange={(e) => setBasis(e.target.value)} placeholder="Which evidence supports it, and who is responsible for the classification" /></label>
      <div className="gbtns">
        <Button size="sm" variant="primary" disabled={!chk.met || !basis.trim()} onClick={() => onSave(level, basis.trim())}>Assign {level}</Button>
        {feature.quality && <Button size="sm" onClick={() => onSave(null, '')}>Remove level</Button>}
        <Button size="sm" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

function VerifyForm({ onSave, onCancel }: { onSave: (note: string, acc?: number) => void; onCancel: () => void }) {
  const [note, setNote] = useState(''); const [ok, setOk] = useState(false); const [acc, setAcc] = useState('');
  return (
    <div className="gform">
      <p className="gsub">Only record verification after a person has confirmed this asset’s position on site.</p>
      <textarea className="textarea" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="How was it verified? (method, who, measurements)" aria-label="Verification note" />
      <label className="gfield">Horizontal accuracy (m, optional)<input className="input" inputMode="decimal" value={acc} onChange={(e) => setAcc(e.target.value)} /></label>
      <label className="grow-row"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> I confirmed this position on site</label>
      <div className="gbtns"><Button size="sm" variant="primary" disabled={!ok || !note.trim()} onClick={() => onSave(note.trim(), acc ? Number(acc) : undefined)}>Confirm verification</Button><Button size="sm" onClick={onCancel}>Cancel</Button></div>
    </div>
  );
}

function EditForm({ feature, projects, crews, onSave, onCancel }: { feature: GisFeature; projects: { id: string; name: string }[]; crews: { id: string; name: string }[]; onSave: (p: Partial<GisFeature>) => void; onCancel: () => void }) {
  const [v, setV] = useState({ name: feature.name, label: feature.label, status: feature.status, source: feature.source, confidence: feature.confidence, projectId: feature.projectId ?? '', crewId: feature.crewId ?? '' });
  const [attrs, setAttrs] = useState(Object.entries(feature.details).map(([k, val]) => ({ k, v: val })));
  const s = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  return (
    <div className="gform">
      <div className="gform__row"><label className="gfield">Asset ID<input className="input" value={v.name} onChange={s('name')} /></label><label className="gfield">Description<input className="input" value={v.label} onChange={s('label')} /></label></div>
      <label className="gfield">Status note<input className="input" value={v.status} onChange={s('status')} /></label>
      <label className="gfield">Source<input className="input" value={v.source} onChange={s('source')} /></label>
      <div className="gform__row">
        <label className="gfield">Position status<select className="select" value={v.confidence} onChange={s('confidence')}>{CONFIDENCE_ORDER.filter((c) => c !== 'field_verified' || feature.confidence === 'field_verified').map((c) => <option key={c} value={c}>{CONFIDENCE[c].label}</option>)}</select></label>
        <label className="gfield">Project<select className="select" value={v.projectId} onChange={s('projectId')}><option value="">None</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="gfield">Crew<select className="select" value={v.crewId} onChange={s('crewId')}><option value="">None</option>{crews.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      </div>
      <fieldset className="gfs"><legend>Attributes</legend>
        {attrs.map((a, i) => <div key={i} className="gform__row"><input className="input" aria-label="Attribute name" value={a.k} onChange={(e) => setAttrs(attrs.map((x, j) => (j === i ? { ...x, k: e.target.value } : x)))} /><input className="input" aria-label="Attribute value" value={a.v} onChange={(e) => setAttrs(attrs.map((x, j) => (j === i ? { ...x, v: e.target.value } : x)))} /><button className="gicon" aria-label="Remove attribute" onClick={() => setAttrs(attrs.filter((_, j) => j !== i))}><Trash2 size={14} /></button></div>)}
        <button className="glink" onClick={() => setAttrs([...attrs, { k: '', v: '' }])}>+ Add attribute</button>
      </fieldset>
      <p className="gsub">Field verified status is set only through “Record field verification”.</p>
      <div className="gbtns"><Button size="sm" variant="primary" disabled={!v.name.trim()} onClick={() => onSave({ name: v.name.trim(), label: v.label.trim(), status: v.status.trim(), source: v.source.trim(), confidence: v.confidence as Confidence, projectId: v.projectId || undefined, crewId: v.crewId || undefined, details: Object.fromEntries(attrs.filter((a) => a.k.trim()).map((a) => [a.k.trim(), a.v])) })}>Save changes</Button><Button size="sm" onClick={onCancel}>Cancel</Button></div>
    </div>
  );
}

function DepthEditor({ feature, onSave }: { feature: GisFeature; onSave: (pts: NonNullable<GisFeature['depthProfile']>) => void }) {
  const len = feature.geometry.kind === 'line' ? pathLengthM(feature.geometry.path) : 0;
  const [rows, setRows] = useState((feature.depthProfile ?? []).map((p) => ({ st: (p.stationM * 3.2808).toFixed(1), d: (p.depthM * 3.2808).toFixed(2), src: p.source })));
  const valid = rows.every((r) => r.st !== '' && r.d !== '' && Number(r.st) >= 0 && Number(r.st) <= len * 3.2808 + 0.5 && Number(r.d) >= 0);
  return (
    <div className="gform">
      <p className="gsub">Stations are feet from the first vertex (line length {(len * 3.2808).toFixed(0)} ft). Depth is feet to the top of the bore or pipe. Mark each as measured (field) or design.</p>
      {rows.map((r, i) => (
        <div key={i} className="gform__row">
          <input className="input" inputMode="decimal" aria-label="Station (ft)" placeholder="Station ft" value={r.st} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, st: e.target.value } : x)))} />
          <input className="input" inputMode="decimal" aria-label="Depth (ft)" placeholder="Depth ft" value={r.d} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, d: e.target.value } : x)))} />
          <select className="select" aria-label="Depth source" value={r.src} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, src: e.target.value as 'measured' | 'design' } : x)))}><option value="measured">Measured</option><option value="design">Design</option></select>
          <button className="gicon" aria-label="Remove station" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
        </div>
      ))}
      <div className="gbtns">
        <button className="glink" onClick={() => setRows([...rows, { st: '', d: '', src: 'measured' }])}>+ Add station</button>
        <Button size="sm" variant="primary" disabled={!valid} onClick={() => onSave(rows.map((r) => ({ stationM: Number(r.st) / 3.2808, depthM: Number(r.d) / 3.2808, source: r.src })).sort((a, b) => a.stationM - b.stationM))}>Save profile</Button>
      </div>
    </div>
  );
}

function DepthPointEditor({ feature, onSave }: { feature: GisFeature; onSave: (d: number | undefined, src: 'measured' | 'design' | 'record') => void }) {
  const [d, setD] = useState(typeof feature.depthM === 'number' ? (feature.depthM * 3.2808).toFixed(2) : '');
  const [src, setSrc] = useState<'measured' | 'design' | 'record'>(feature.depthSource ?? 'measured');
  return (
    <div className="gform">
      <div className="gform__row">
        <label className="gfield">Depth to top (ft)<input className="input" inputMode="decimal" value={d} onChange={(e) => setD(e.target.value)} /></label>
        <label className="gfield">Source<select className="select" value={src} onChange={(e) => setSrc(e.target.value as typeof src)}><option value="measured">Measured in field</option><option value="record">From a record</option><option value="design">Design</option></select></label>
      </div>
      <div className="gbtns"><Button size="sm" variant="primary" disabled={d !== '' && !(Number(d) >= 0)} onClick={() => onSave(d === '' ? undefined : Number(d) / 3.2808, src)}>Save depth</Button></div>
    </div>
  );
}
