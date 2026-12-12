import { FileLink, StoredImage, useUploader } from '@/core/files/storage';
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Plus } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { useOpsActions } from '@/core/ops/actions';
import type { FieldLog } from '@/core/ops/types';
import { timeAgo } from '@/core/format';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { getPosition, projectName } from './shared';

interface Item { key: string; kind: 'photo' | 'video' | 'note' | 'measurement' | 'gps'; source: string; text: string; value?: string; at: string; by: string; projectId?: string; url?: string; gps?: FieldLog['gps']; link?: string }

export function FieldDocs() {
  const { data: d, can } = useSession();
  const [q, setQ] = useState(''); const [kind, setKind] = useState('all'); const [project, setProject] = useState('all'); const [adding, setAdding] = useState(false);
  const items = useMemo<Item[]>(() => {
    const out: Item[] = d.ops.logs.map((l) => ({ key: l.id, kind: l.kind, source: l.workOrderId ? `Work order ${d.ops.workOrders.find((w) => w.id === l.workOrderId)?.code ?? ''}` : 'Field record', text: l.text, value: l.value, at: l.at, by: l.by, projectId: l.projectId, url: l.url, gps: l.gps }));
    for (const r of d.ops.reports) { for (const u of r.photos) out.push({ key: `${r.id}-${u}`, kind: 'photo', source: 'Daily report', text: `Photo from daily report ${r.date}`, at: `${r.date}T12:00:00`, by: r.author, projectId: r.projectId, url: u, link: `/operations/reports/${r.id}` }); if (r.obstacles.trim()) out.push({ key: `${r.id}-ob`, kind: 'note', source: 'Daily report', text: `Obstacles: ${r.obstacles}`, at: `${r.date}T12:00:00`, by: r.author, projectId: r.projectId, link: `/operations/reports/${r.id}` }); }
    for (const i of d.ops.issues) for (const u of i.photos) out.push({ key: `${i.id}-${u}`, kind: 'photo', source: `Issue: ${i.kind}`, text: i.description, at: i.at, by: i.reportedBy, projectId: i.projectId, url: u, gps: i.gps });
    for (const c of d.gis.captures) out.push({ key: c.id, kind: c.type === 'photo' ? 'photo' : c.type === 'measurement' ? 'measurement' : c.type === 'gps' ? 'gps' : 'note', source: 'Map field capture', text: c.note || c.photoName || 'Field capture', value: c.measurement ? `${c.measurement.value} ${c.measurement.unit}` : undefined, at: c.at, by: c.by, projectId: c.projectId, url: c.photoUrl, gps: c.position ? { lat: c.position[0], lng: c.position[1], accuracyM: c.accuracyM } : undefined, link: c.projectId ? `/mapping?project=${c.projectId}` : '/mapping' });
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }, [d]);
  const rows = items.filter((i) => (kind === 'all' || i.kind === kind) && (project === 'all' || i.projectId === project) && (!q.trim() || [i.text, i.value, i.by, i.source, projectName(d, i.projectId)].join(' ').toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <Card title="Field documentation" subtitle="Notes, measurements, GPS records and photos from field work, reports, issues and the map" action={can('field.submit') && <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setAdding(true)}>Add record</Button>}>
      <div className="toolbar">
        <input className="input toolbar__search" aria-label="Search field documentation" placeholder="Search notes, people, projects" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="select select--sm" aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value)}><option value="all">All types</option><option value="photo">Photos</option><option value="video">Videos</option><option value="note">Notes</option><option value="measurement">Measurements</option><option value="gps">GPS locations</option></select>
        <select className="select select--sm" aria-label="Project" value={project} onChange={(e) => setProject(e.target.value)}><option value="all">All projects</option>{d.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </div>
      <p className="sub">Photos and videos added in this session are held in your browser and are not uploaded. Videos are not supported yet; the type filter is ready for when file storage exists.</p>
      {rows.length === 0 ? <p className="empty">Nothing matches.</p> : (
        <ul className="list">{rows.map((i) => (
          <li key={i.key} className="list__item list__item--stack">
            <div><Badge tone="info">{i.kind}</Badge> <strong>{i.text}</strong>{i.value && <> — {i.value}</>}</div>
            {i.url && <FileLink src={i.url} className=""><StoredImage className="op-thumb" src={i.url} alt="Field photo" /></FileLink>}
            <span className="sub">{i.source} · {projectName(d, i.projectId)} · {i.by} · {timeAgo(i.at)}{i.gps && <> · <MapPin size={12} aria-hidden /> {i.gps.lat}, {i.gps.lng}</>}{i.link && <> · <Link className="link" to={i.link}>Open</Link></>}</span>
          </li>
        ))}</ul>
      )}
      {adding && <AddRecord onClose={() => setAdding(false)} />}
    </Card>
  );
}

export function AddRecord({ onClose, presetProject, presetWo, presetKind }: { onClose: () => void; presetProject?: string; presetWo?: string; presetKind?: 'note' | 'measurement' | 'gps' | 'photo' }) {
  const { data: d } = useSession();
  const act = useOpsActions(); const file = useRef<HTMLInputElement>(null);
  const [v, setV] = useState({ kind: (presetKind ?? 'note') as 'note' | 'measurement' | 'gps' | 'photo', projectId: presetProject ?? d.projects[0]?.id ?? '', text: '', value: '' });
  const [gps, setGps] = useState<FieldLog['gps']>(); const [msg, setMsg] = useState(''); const [url, setUrl] = useState<string>(); const [err, setErr] = useState('');
  const uploader = useUploader('field');
  const loc = async () => { setMsg('Getting location…'); try { setGps(await getPosition()); setMsg(''); } catch (e) { setMsg(e instanceof Error ? e.message : 'Location failed'); } };
  const save = () => {
    if (!v.text.trim()) return setErr('Add a short description.');
    if (v.kind === 'measurement' && !v.value.trim()) return setErr('Enter the measured value and unit, e.g. 6.2 ft.');
    if (v.kind === 'gps' && !gps) return setErr('Record the GPS location first.');
    if (v.kind === 'photo' && !url) return setErr('Choose a photo.');
    act.addLog({ kind: v.kind, projectId: v.projectId || undefined, workOrderId: presetWo, text: v.text.trim(), value: v.value.trim() || undefined, gps, url }); onClose();
  };
  return (
    <Modal title="Add field record" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save record</Button></>}>
      <div className="form__grid">
        <Field label="Type"><select className="select" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as typeof v.kind })}><option value="note">Note</option><option value="measurement">Measurement</option><option value="gps">GPS location</option><option value="photo">Photo</option></select></Field>
        <Field label="Project"><select className="select" value={v.projectId} onChange={(e) => setV({ ...v, projectId: e.target.value })}>{d.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Description *" error={err} wide><textarea className="textarea" rows={2} value={v.text} onChange={(e) => setV({ ...v, text: e.target.value })} /></Field>
        {v.kind === 'measurement' && <Field label="Value and unit *"><input className="input" inputMode="decimal" value={v.value} onChange={(e) => setV({ ...v, value: e.target.value })} placeholder="6.2 ft" /></Field>}
      </div>
      {v.kind === 'gps' && <div className="toolbar"><Button size="sm" icon={<MapPin size={14} />} onClick={loc}>Record GPS now</Button><span className="sub">{gps ? `${gps.lat}, ${gps.lng} (±${gps.accuracyM} m)` : msg}</span></div>}
      {v.kind === 'photo' && <div className="toolbar"><input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void uploader.upload([f]).then((r) => { if (r[0]) setUrl(r[0]); }); }} /><Button size="sm" disabled={uploader.busy} onClick={() => file.current?.click()}>{uploader.busy ? 'Uploading…' : 'Take or choose photo'}</Button>{url && <StoredImage className="op-thumb" src={url} alt="Selected photo" />}{uploader.error && <span className="field__error" role="alert">{uploader.error}</span>}</div>}
    </Modal>
  );
}
