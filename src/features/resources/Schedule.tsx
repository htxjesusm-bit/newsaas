import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useSession } from '@/core/company/SessionProvider';
import { useResourceActions } from '@/core/resources/actions';
import { crewName, findConflicts } from '@/core/resources/logic';
import type { Shift } from '@/core/resources/types';
import { formatDate, todayIso } from '@/core/format';

export function Schedule() {
  const { data, can } = useSession();
  const { addShift, removeShift } = useResourceActions();
  const r = data.resources;
  const [open, setOpen] = useState(false);
  const [crew, setCrew] = useState('');
  const conflicts = findConflicts(r);
  const flagged = new Set(conflicts.flatMap((c) => c.shiftIds));
  const shifts = [...r.shifts].filter((s) => !crew || s.crewId === crew).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const manage = can('projects.manage');
  const days = [...new Set(shifts.map((s) => s.date))];

  return (
    <div className="stack">
      <div className="toolbar">
        <select aria-label="Filter by crew" value={crew} onChange={(e) => setCrew(e.target.value)}><option value="">All crews</option>{r.crews.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        {manage && <Button variant="primary" onClick={() => setOpen(true)}>Schedule shift</Button>}
      </div>
      {conflicts.length > 0 && <Card title={`${conflicts.length} scheduling conflict${conflicts.length > 1 ? 's' : ''}`}><ul className="list">{conflicts.map((c, i) => <li key={i} className="list__item"><Badge tone="danger">{c.kind}</Badge> {c.text}</li>)}</ul></Card>}
      {days.length === 0 && <Card><p className="empty">No shifts scheduled.</p></Card>}
      {days.map((d) => (
        <Card key={d} title={d === todayIso() ? `Today · ${formatDate(d)}` : formatDate(d)} flush>
          <div className="table-wrap"><table className="table"><thead><tr><th>Time</th><th>Crew</th><th>Project</th><th>Location</th><th /></tr></thead><tbody>
            {shifts.filter((s) => s.date === d).map((s) => (
              <tr key={s.id}><td>{s.start}–{s.end} {flagged.has(s.id) && <Badge tone="danger">Conflict</Badge>}</td><td>{crewName(r, s.crewId)}</td><td>{data.projects.find((p) => p.id === s.projectId)?.name ?? '—'}</td><td>{s.location}{s.note && <div className="sub">{s.note}</div>}</td>
                <td>{manage && <Button size="sm" variant="ghost" onClick={() => removeShift(s.id)}>Remove</Button>}</td></tr>))}
          </tbody></table></div>
        </Card>))}
      {open && <ShiftForm onClose={() => setOpen(false)} onSave={(s) => { addShift(s); setOpen(false); }} />}
    </div>
  );
}

function ShiftForm({ onClose, onSave }: { onClose: () => void; onSave: (s: Omit<Shift, 'id' | 'companyId'>) => void }) {
  const { data } = useSession();
  const r = data.resources;
  const [f, setF] = useState({ crewId: r.crews[0]?.id ?? '', projectId: data.projects[0]?.id ?? '', date: todayIso(), start: '07:00', end: '15:30', location: '', note: '' });
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f, v: string) => setF((s) => ({ ...s, [k]: v }));
  const preview = f.crewId && f.start < f.end ? findConflicts(r, [...r.shifts, { ...f, id: 'new', companyId: '' }]).filter((c) => c.shiftIds.includes('new')) : [];
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!f.crewId || !f.projectId) return setErr('Choose a crew and a project.');
    if (!f.date) return setErr('Choose a date.');
    if (f.start >= f.end) return setErr('End time must be after start time.');
    if (!f.location.trim()) return setErr('Enter a location.');
    onSave({ ...f, location: f.location.trim(), note: f.note || undefined });
  }
  return (
    <Modal title="Schedule shift" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={(e) => submit(e as unknown as FormEvent)}>{preview.length ? 'Schedule anyway' : 'Schedule shift'}</Button></>}>
      <form className="form" onSubmit={submit}><div className="form__grid">
        <Field label="Crew"><select value={f.crewId} onChange={(e) => set('crewId', e.target.value)}>{r.crews.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Project"><select value={f.projectId} onChange={(e) => set('projectId', e.target.value)}>{data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Date"><input type="date" value={f.date} onChange={(e) => set('date', e.target.value)} /></Field>
        <Field label="Location"><input value={f.location} onChange={(e) => set('location', e.target.value)} /></Field>
        <Field label="Start"><input type="time" value={f.start} onChange={(e) => set('start', e.target.value)} /></Field>
        <Field label="End"><input type="time" value={f.end} onChange={(e) => set('end', e.target.value)} /></Field>
      </div><Field label="Note (optional)"><input value={f.note} onChange={(e) => set('note', e.target.value)} /></Field>
        {err && <p className="field__error" role="alert">{err}</p>}
        {preview.map((c, i) => <p key={i} className="notice" role="alert"><strong>{c.kind}:</strong> {c.text}</p>)}
        <button type="submit" hidden /></form>
    </Modal>
  );
}
