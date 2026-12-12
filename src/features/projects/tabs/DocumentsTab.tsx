import { useState } from 'react';
import { ChevronDown, ChevronRight, ExternalLink, FilePlus2, Upload } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { uid } from '@/core/ids';
import { formatBytes, formatDate } from '@/core/format';
import { DOC_CATEGORIES } from '@/core/projects/meta';
import type { DocCategory, DocRevision, ProjectDocument } from '@/core/data/types';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { FileLink, useUploader } from '@/core/files/storage';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import type { TabProps } from '../shared';

const revFromFile = (rev: number, by: string, file: File, url: string, note?: string): DocRevision =>
  ({ rev, uploadedAt: new Date().toISOString(), uploadedBy: by, note, fileName: file.name, sizeBytes: file.size, url });

export function DocumentsTab({ project, plan, canManage }: TabProps) {
  const { updatePlan, user } = useSession();
  const [cat, setCat] = useState<DocCategory | 'all'>('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState(''); const [category, setCategory] = useState<DocCategory>('Plans'); const [err, setErr] = useState('');

  const rows = plan.documents.filter((d) => (cat === 'all' || d.category === cat) && (!q || d.name.toLowerCase().includes(q.toLowerCase())));
  const latest = (d: ProjectDocument) => d.revisions[d.revisions.length - 1];

  const uploader = useUploader('documents');
  const addDoc = async () => {
    if (!file) { setErr('Choose a file.'); return; }
    const [url] = await uploader.upload([file]);
    if (!url) return;
    const doc: ProjectDocument = { id: uid('dc'), name: name.trim() || file.name, category, revisions: [revFromFile(1, user.name, file, url)] };
    updatePlan(project.id, (p) => ({ ...p, documents: [doc, ...p.documents] }), `Document “${doc.name}” added.`);
    setAdding(false); setFile(null); setName(''); setErr('');
  };
  const addRevision = async (d: ProjectDocument, f: File) => {
    const [url] = await uploader.upload([f]);
    if (!url) return;
    updatePlan(project.id, (p) => ({ ...p, documents: p.documents.map((x) => (x.id === d.id ? { ...x, revisions: [...x.revisions, revFromFile(x.revisions.length + 1, user.name, f, url)] } : x)) }), `New revision (Rev ${d.revisions.length + 1}) of “${d.name}”.`);
  };

  return (
    <Card flush title="Documents" subtitle="Plans, drawings, contracts, permits, photos and attachments"
      action={canManage && <Button size="sm" variant="primary" icon={<FilePlus2 size={14} />} onClick={() => setAdding(true)}>Add document</Button>}>
      {uploader.busy && <p className="notice" role="status">Uploading…</p>}
      {uploader.error && <p className="notice notice--warn" role="alert">{uploader.error}</p>}
      <div className="toolbar">
        <input className="input toolbar__grow" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search documents" aria-label="Search documents" />
        <select className="select" value={cat} onChange={(e) => setCat(e.target.value as DocCategory | 'all')} aria-label="Category">
          <option value="all">All categories</option>{DOC_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      {rows.length === 0 ? <p className="empty empty--pad">No documents match.</p> : (
        <ul className="list list--pad">
          {rows.map((d) => {
            const l = latest(d); const expanded = open === d.id;
            return (
              <li key={d.id} className="list__item list__item--stack">
                <div className="list__row">
                  <button className="link-btn doc-toggle" onClick={() => setOpen(expanded ? null : d.id)} aria-expanded={expanded}>
                    {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />} {d.name}
                  </button>
                  <div className="btn-row">
                    <Badge tone="neutral">{d.category}</Badge><Badge tone="brand">Rev {l.rev}</Badge>
                    {l.url && <FileLink className="btn btn--secondary btn--sm" src={l.url} download={l.fileName}><ExternalLink size={14} /> Open</FileLink>}
                    {canManage && (
                      <label className="btn btn--secondary btn--sm file-btn"><Upload size={14} /> New revision
                        <input type="file" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void addRevision(d, f); }} />
                      </label>
                    )}
                  </div>
                </div>
                <span className="sub">Updated {formatDate(l.uploadedAt)} by {l.uploadedBy}{l.sizeBytes ? ` · ${formatBytes(l.sizeBytes)}` : ' · no file attached'}</span>
                {expanded && (
                  <ol className="revisions">
                    {[...d.revisions].reverse().map((r) => <li key={r.rev}><b>Rev {r.rev}</b> · {formatDate(r.uploadedAt)} · {r.uploadedBy}{r.note ? ` · ${r.note}` : ''}{r.url && <> · <FileLink src={r.url} download={r.fileName}>{r.fileName}</FileLink></>}</li>)}
                  </ol>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {adding && (
        <Modal title="Add document" onClose={() => setAdding(false)} footer={<><Button onClick={() => setAdding(false)}>Cancel</Button><Button variant="primary" disabled={uploader.busy} onClick={() => void addDoc()}>{uploader.busy ? 'Uploading…' : 'Add document'}</Button></>}>
          <div className="form__grid form__grid--one">
            <Field label="File *" error={err}><input className="input" type="file" onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !name) setName(f.name); }} /></Field>
            <Field label="Document name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Category"><select className="select" value={category} onChange={(e) => setCategory(e.target.value as DocCategory)}>{DOC_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
          </div>
        </Modal>
      )}
    </Card>
  );
}
