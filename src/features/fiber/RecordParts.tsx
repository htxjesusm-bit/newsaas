import { FileLink, StoredImage } from '@/core/files/storage';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { formatDate, timeAgo } from '@/core/format';
import { useFiberActions } from '@/core/fiber/actions';
import type { Entry, RecordStatus } from '@/core/fiber/types';
import { PhotoPicker } from './shared';

export function AddEntryModal({ target, id, onClose }: { target: 'cable' | 'node'; id: string; onClose: () => void }) {
  const act = useFiberActions();
  const [kind, setKind] = useState<Entry['kind']>('note'); const [text, setText] = useState(''); const [photos, setPhotos] = useState<string[]>([]); const [err, setErr] = useState('');
  const save = () => { if (!text.trim()) return setErr('Describe what was done or found.'); act.addEntry(target, id, kind, text.trim(), photos); onClose(); };
  return (
    <Modal title="Add field note or revision" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save entry</Button></>}>
      <div className="form__grid form__grid--one">
        <Field label="Entry type"><select className="select" value={kind} onChange={(e) => setKind(e.target.value as Entry['kind'])}><option value="note">Field note</option><option value="install">Installation record</option><option value="maintenance">Maintenance</option><option value="revision">Revision / correction</option></select></Field>
        <Field label="Details *" error={err}><textarea className="textarea" rows={4} autoFocus value={text} onChange={(e) => setText(e.target.value)} /></Field>
        <div><PhotoPicker onPick={(u) => setPhotos((p) => [...p, ...u])} />{photos.length > 0 && <span className="sub"> {photos.length} photo(s) attached</span>}</div>
      </div>
    </Modal>
  );
}

export function VerifyModal({ target, id, name, current, onClose }: { target: 'cable' | 'node'; id: string; name: string; current: RecordStatus; onClose: () => void }) {
  const act = useFiberActions();
  const [record, setRecord] = useState<RecordStatus>(current === 'verified' ? 'unconfirmed' : 'verified'); const [note, setNote] = useState(''); const [ok, setOk] = useState(false); const [err, setErr] = useState('');
  const save = () => {
    if (!note.trim()) return setErr('Say what you checked (for example “reel tag and splice sheet”).');
    if (record === 'verified' && !ok) return setErr('Confirm that you checked this record yourself.');
    act.setRecord(target, id, record, note.trim()); onClose();
  };
  return (
    <Modal title={`Update record status: ${name}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save status</Button></>}>
      <div className="form__grid form__grid--one">
        <Field label="Record status"><select className="select" value={record} onChange={(e) => setRecord(e.target.value as RecordStatus)}><option value="verified">Verified</option><option value="unconfirmed">Unconfirmed</option><option value="incomplete">Incomplete</option></select></Field>
        <Field label="What did you check? *" error={err}><textarea className="textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {record === 'verified' && <label className="check-row"><input type="checkbox" className="check" checked={ok} onChange={(e) => setOk(e.target.checked)} /> I personally checked this record against the field or source documents.</label>}
      </div>
    </Modal>
  );
}

export function Timeline({ entries }: { entries: Entry[] }) {
  const LABEL: Record<Entry['kind'], string> = { note: 'Field note', revision: 'Revision', install: 'Installation', maintenance: 'Maintenance' };
  if (!entries.length) return <p className="empty">No entries yet.</p>;
  return (
    <ul className="list">
      {entries.map((e) => (
        <li key={e.id} className="list__item list__item--stack">
          <div><strong>{LABEL[e.kind]}</strong> <span className="sub">{e.by} · {formatDate(e.at.slice(0, 10))} ({timeAgo(e.at)})</span></div>
          <p>{e.text}</p>
          {e.photos && e.photos.length > 0 && <div className="fb-photos">{e.photos.map((u) => <FileLink key={u} src={u} className=""><StoredImage src={u} alt="Field photo" /></FileLink>)}</div>}
        </li>
      ))}
    </ul>
  );
}
