import { FileLink, useUploader } from '@/core/files/storage';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Paperclip, Plus } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { useFiberActions } from '@/core/fiber/actions';
import type { TestRecord, TestType } from '@/core/fiber/types';
import { formatDate, timeAgo } from '@/core/format';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';

const REPORTED: Record<TestRecord['reported'], { label: string; tone: 'success' | 'danger' | 'neutral' }> = {
  meets_spec: { label: 'Technician states within limit', tone: 'success' }, exceeds_spec: { label: 'Technician states above limit', tone: 'danger' }, not_stated: { label: 'No result stated', tone: 'neutral' },
};

export function TestingTab() {
  const { data, can } = useSession();
  const act = useFiberActions();
  const [cable, setCable] = useState('all'); const [type, setType] = useState('all'); const [review, setReview] = useState('all'); const [adding, setAdding] = useState(false);
  const f = data.fiber;
  const rows = f.tests.filter((t) => (cable === 'all' || t.cableId === cable) && (type === 'all' || t.type === type) && (review === 'all' || t.review === review)).sort((a, b) => b.date.localeCompare(a.date));
  const manage = can('projects.manage');
  return (
    <Card title="Fiber test records" subtitle="Values are recorded as reported by the technician or instrument. This software does not grade or certify results; a qualified person must review them."
      action={manage && <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setAdding(true)}>Add test record</Button>}>
      <div className="toolbar">
        <select className="select select--sm" aria-label="Cable" value={cable} onChange={(e) => setCable(e.target.value)}><option value="all">All cables</option>{f.cables.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select className="select select--sm" aria-label="Test type" value={type} onChange={(e) => setType(e.target.value)}><option value="all">All test types</option><option>OTDR</option><option>Insertion loss</option><option>Power meter</option></select>
        <select className="select select--sm" aria-label="Review status" value={review} onChange={(e) => setReview(e.target.value)}><option value="all">All review states</option><option value="unreviewed">Not reviewed</option><option value="reviewed">Reviewed</option></select>
      </div>
      {rows.length === 0 ? <p className="empty">No test records match.</p> : (
        <div className="table-wrap"><table className="table"><thead><tr><th>Cable / strands</th><th>Test</th><th>Date / technician</th><th>Reported value</th><th>Technician statement</th><th>Files</th><th>Review</th></tr></thead><tbody>
          {rows.map((t) => {
            const c = f.cables.find((x) => x.id === t.cableId);
            return (
              <tr key={t.id}>
                <td><Link className="link" to={`/fiber/cables/${t.cableId}?tab=tests`}><strong>{c?.name}</strong></Link><span className="sub">Strands {t.strands}</span></td>
                <td>{t.type}<span className="sub">{t.wavelengthNm} nm</span></td>
                <td>{formatDate(t.date)}<span className="sub">{t.technician}</span></td>
                <td>{t.resultDb !== undefined ? `${t.resultDb} dB` : 'Not stated'}{t.lengthFt ? <span className="sub">{t.lengthFt} ft</span> : null}</td>
                <td><Badge tone={REPORTED[t.reported].tone}>{REPORTED[t.reported].label}</Badge><span className="sub">{t.specNote}</span></td>
                <td>{t.files.length === 0 ? <span className="sub">None attached</span> : t.files.map((x) => x.url ? <FileLink key={x.url} src={x.url} download={x.name}>{x.name}</FileLink> : <span key={x.name} className="sub" title="Only the file name was recorded for this entry">{x.name} (name only)</span>)}</td>
                <td>{t.review === 'reviewed' ? <><Badge tone="success">Reviewed</Badge><span className="sub">{t.reviewedBy} · {t.reviewedAt && timeAgo(t.reviewedAt)}</span></> : manage ? <Button size="sm" onClick={() => act.reviewTest(t.id)}>Mark reviewed</Button> : <Badge tone="warning">Not reviewed</Badge>}</td>
              </tr>
            );
          })}
        </tbody></table></div>
      )}
      {adding && <AddTest onClose={() => setAdding(false)} />}
    </Card>
  );
}

function AddTest({ onClose }: { onClose: () => void }) {
  const { data, user } = useSession();
  const act = useFiberActions();
  const input = useRef<HTMLInputElement>(null);
  const [v, setV] = useState({ cableId: data.fiber.cables[0]?.id ?? '', strands: '', type: 'OTDR' as TestType, date: new Date().toISOString().slice(0, 10), tech: user.name, wl: '1550', val: '', len: '', reported: 'not_stated' as TestRecord['reported'], note: '' });
  const uploader = useUploader('tests');
  const [files, setFiles] = useState<{ name: string; url?: string }[]>([]); const [err, setErr] = useState('');
  const set = (k: keyof typeof v, x: string) => setV((s) => ({ ...s, [k]: x }));
  const save = () => {
    if (!v.cableId) return setErr('Choose a cable.');
    if (!v.strands.trim()) return setErr('Enter the strands tested, for example 1–12.');
    if (!v.tech.trim()) return setErr('Enter the technician.');
    if (v.val && isNaN(Number(v.val))) return setErr('Reported value must be a number.');
    act.addTest({ cableId: v.cableId, strands: v.strands.trim(), type: v.type, date: v.date, technician: v.tech.trim(), wavelengthNm: Number(v.wl) || 1550, resultDb: v.val ? Number(v.val) : undefined, lengthFt: v.len ? Number(v.len) : undefined, reported: v.reported, specNote: v.note.trim() || 'No note.', files });
    onClose();
  };
  return (
    <Modal title="Add test record" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save record</Button></>}>
      <p className="note">Enter the result exactly as the technician or instrument reported it. Saving does not certify the test; it starts as <strong>Not reviewed</strong>.</p>
      {err && <p className="field__error" role="alert">{err}</p>}
      <div className="form__grid">
        <Field label="Cable *"><select className="select" value={v.cableId} onChange={(e) => set('cableId', e.target.value)}>{data.fiber.cables.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Strands tested *"><input className="input" value={v.strands} onChange={(e) => set('strands', e.target.value)} placeholder="1–12" /></Field>
        <Field label="Test type"><select className="select" value={v.type} onChange={(e) => set('type', e.target.value)}><option>OTDR</option><option>Insertion loss</option><option>Power meter</option></select></Field>
        <Field label="Wavelength (nm)"><select className="select" value={v.wl} onChange={(e) => set('wl', e.target.value)}><option>1310</option><option>1550</option><option>1625</option></select></Field>
        <Field label="Date"><input className="input" type="date" value={v.date} onChange={(e) => set('date', e.target.value)} /></Field>
        <Field label="Technician *"><input className="input" value={v.tech} onChange={(e) => set('tech', e.target.value)} /></Field>
        <Field label="Reported loss (dB)"><input className="input" inputMode="decimal" value={v.val} onChange={(e) => set('val', e.target.value)} /></Field>
        <Field label="Measured length (ft)"><input className="input" inputMode="numeric" value={v.len} onChange={(e) => set('len', e.target.value)} /></Field>
        <Field label="Technician’s statement"><select className="select" value={v.reported} onChange={(e) => set('reported', e.target.value)}><option value="not_stated">No result stated</option><option value="meets_spec">States within limit</option><option value="exceeds_spec">States above limit</option></select></Field>
        <Field label="Limit / note" wide><input className="input" value={v.note} onChange={(e) => set('note', e.target.value)} placeholder="Which limit applies and where it came from" /></Field>
      </div>
      <input ref={input} type="file" multiple hidden onChange={(e) => { const list = Array.from(e.target.files ?? []); e.target.value = ''; void uploader.upload(list).then((refs) => setFiles((p) => [...p, ...refs.map((url, i) => ({ name: list[i].name, url }))])); }} />
      <div><Button size="sm" icon={<Paperclip size={14} />} disabled={uploader.busy} onClick={() => input.current?.click()}>{uploader.busy ? 'Uploading…' : 'Attach report files (OTDR .sor, PDF)'}</Button><span className="sub"> {files.length ? files.map((f) => f.name).join(', ') : 'No files attached.'}</span>{uploader.error && <span className="field__error" role="alert"> {uploader.error}</span>}</div>
    </Modal>
  );
}
