import { FileLink, StoredImage } from '@/core/files/storage';
import { useState } from 'react';
import { MapPin, Plus } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { useOpsActions } from '@/core/ops/actions';
import { ISSUE_KINDS, type FieldIssue, type IssueKind } from '@/core/ops/types';
import { timeAgo } from '@/core/format';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { PhotoPicker } from '@/features/fiber/shared';
import { getPosition, ProjectLink } from './shared';

const SEV = { high: 'danger', medium: 'warning', low: 'neutral' } as const;

export function Issues({ presetProject }: { presetProject?: string }) {
  const { data: d, can } = useSession();
  const act = useOpsActions();
  const [status, setStatus] = useState('open'); const [kind, setKind] = useState('all'); const [adding, setAdding] = useState(false); const [acting, setActing] = useState<{ i: FieldIssue; to: 'acknowledged' | 'resolved' | 'open' } | null>(null);
  const rows = d.ops.issues.filter((i) => (status === 'all' ? true : status === 'open' ? i.status !== 'resolved' : i.status === 'resolved') && (kind === 'all' || i.kind === kind) && (!presetProject || i.projectId === presetProject));
  return (
    <Card title="Field issues" subtitle={`${rows.length} shown`} action={can('field.submit') && <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setAdding(true)}>Report an issue</Button>}>
      <div className="toolbar">
        <select className="select select--sm" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="open">Open and acknowledged</option><option value="resolved">Resolved</option><option value="all">All</option></select>
        <select className="select select--sm" aria-label="Issue type" value={kind} onChange={(e) => setKind(e.target.value)}><option value="all">All types</option>{ISSUE_KINDS.map((k) => <option key={k}>{k}</option>)}</select>
      </div>
      {rows.length === 0 ? <p className="empty">No issues match.</p> : (
        <ul className="list">{rows.map((i) => (
          <li key={i.id} className="list__item list__item--stack">
            <div><strong>{i.kind}</strong> <Badge tone={SEV[i.severity]}>{i.severity} severity</Badge> <Badge tone={i.status === 'resolved' ? 'success' : i.status === 'open' ? 'danger' : 'warning'} dot>{i.status}</Badge></div>
            <p>{i.description}</p>
            <span className="sub"><ProjectLink d={d} id={i.projectId} /> · reported by {i.reportedBy} {timeAgo(i.at)}{i.gps && <> · <MapPin size={12} aria-hidden /> {i.gps.lat}, {i.gps.lng}{i.gps.accuracyM ? ` (±${i.gps.accuracyM} m)` : ''}</>}</span>
            {i.kind === 'Unexpected utility' && i.status !== 'resolved' && <span className="notice notice--warn">Treat as an unverified, unknown utility. Stop work near it and follow your company’s locate and damage-prevention procedure. This app does not confirm safe excavation.</span>}
            {i.resolution && <span className="sub">Resolution: {i.resolution}</span>}
            {i.photos.length > 0 && <div className="fb-photos">{i.photos.map((u) => <FileLink key={u} src={u} className=""><StoredImage src={u} alt="Issue photo" /></FileLink>)}</div>}
            {can('projects.manage') && <div className="toolbar">
              {i.status === 'open' && <Button size="sm" onClick={() => setActing({ i, to: 'acknowledged' })}>Acknowledge</Button>}
              {i.status !== 'resolved' && <Button size="sm" onClick={() => setActing({ i, to: 'resolved' })}>Resolve</Button>}
              {i.status === 'resolved' && <Button size="sm" onClick={() => setActing({ i, to: 'open' })}>Reopen</Button>}
            </div>}
            <details><summary className="sub">History ({i.history.length})</summary><ul className="list">{i.history.map((h) => <li key={h.id} className="list__item list__item--stack"><span>{h.text}</span><span className="sub">{h.by} · {timeAgo(h.at)}</span></li>)}</ul></details>
          </li>
        ))}</ul>
      )}
      {adding && <NewIssue presetProject={presetProject} onClose={() => setAdding(false)} />}
      {acting && <ActModal to={acting.to} onClose={() => setActing(null)} onSave={(n) => act.updateIssue(acting.i.id, acting.to, n, acting.to === 'resolved' ? n : undefined)} />}
    </Card>
  );
}

function ActModal({ to, onSave, onClose }: { to: string; onSave: (n: string) => void; onClose: () => void }) {
  const [n, setN] = useState(''); const [err, setErr] = useState('');
  const save = () => { if (to === 'resolved' && !n.trim()) return setErr('Describe how it was resolved.'); onSave(n.trim()); onClose(); };
  return <Modal title={to === 'resolved' ? 'Resolve issue' : to === 'open' ? 'Reopen issue' : 'Acknowledge issue'} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
    <Field label={to === 'resolved' ? 'How was it resolved? *' : 'Note'} error={err}><textarea className="textarea" rows={3} autoFocus value={n} onChange={(e) => setN(e.target.value)} /></Field>
  </Modal>;
}

export function NewIssue({ onClose, presetProject, presetWo }: { onClose: () => void; presetProject?: string; presetWo?: string }) {
  const { data: d } = useSession();
  const act = useOpsActions();
  const [v, setV] = useState({ kind: 'Unexpected utility' as IssueKind, severity: 'medium' as FieldIssue['severity'], projectId: presetProject ?? d.projects.find((p) => p.stage === 'in_progress')?.id ?? d.projects[0]?.id ?? '', workOrderId: presetWo ?? '', description: '' });
  const [gps, setGps] = useState<FieldIssue['gps']>(); const [gpsMsg, setGpsMsg] = useState(''); const [photos, setPhotos] = useState<string[]>([]); const [err, setErr] = useState('');
  const getGps = async () => { setGpsMsg('Getting location…'); try { const p = await getPosition(); setGps(p); setGpsMsg(''); } catch (e) { setGpsMsg(e instanceof Error ? e.message : 'Location failed.'); } };
  const save = () => { if (v.description.trim().length < 10) return setErr('Describe what you found (at least a sentence).'); act.addIssue({ ...v, workOrderId: v.workOrderId || undefined, description: v.description.trim(), gps, photos }); onClose(); };
  return (
    <Modal title="Report a field issue" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Submit issue</Button></>}>
      <div className="form__grid">
        <Field label="What happened?"><select className="select" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as IssueKind })}>{ISSUE_KINDS.map((k) => <option key={k}>{k}</option>)}</select></Field>
        <Field label="Severity"><select className="select" value={v.severity} onChange={(e) => setV({ ...v, severity: e.target.value as FieldIssue['severity'] })}><option value="high">High: work stopped or safety concern</option><option value="medium">Medium</option><option value="low">Low</option></select></Field>
        <Field label="Project"><select className="select" value={v.projectId} onChange={(e) => setV({ ...v, projectId: e.target.value, workOrderId: '' })}>{d.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Work order"><select className="select" value={v.workOrderId} onChange={(e) => setV({ ...v, workOrderId: e.target.value })}><option value="">Not linked</option>{d.ops.workOrders.filter((w) => w.projectId === v.projectId).map((w) => <option key={w.id} value={w.id}>{w.code} {w.title}</option>)}</select></Field>
        <Field label="Description *" error={err} wide><textarea className="textarea" rows={4} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></Field>
      </div>
      <div className="toolbar"><Button size="sm" icon={<MapPin size={14} />} onClick={getGps}>Record my GPS location</Button><PhotoPicker folder="issues" onPick={(u) => setPhotos((p) => [...p, ...u])} />
        <span className="sub">{gps ? `GPS ${gps.lat}, ${gps.lng} (±${gps.accuracyM} m)` : gpsMsg}{photos.length ? ` · ${photos.length} photo(s) attached` : ''}</span></div>
      {v.kind === 'Unexpected utility' && <p className="notice notice--warn">Do not assume what the utility is. Stop work nearby and follow your locate and damage-prevention procedure.</p>}
    </Modal>
  );
}
