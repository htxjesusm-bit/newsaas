import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useSession } from '@/core/company/SessionProvider';
import { useResourceActions } from '@/core/resources/actions';
import { crewMembers, employeeName } from '@/core/resources/logic';
import { SPECIALTIES } from '@/core/resources/types';

export function Crews() {
  const { data, can } = useSession();
  const { addCrew, updateCrew, updateEmployee } = useResourceActions();
  const r = data.resources;
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<string | null>(null);
  const manage = can('projects.manage');
  const crew = r.crews.find((c) => c.id === edit);

  return (
    <div className="stack">
      <div className="toolbar">{manage && <Button variant="primary" onClick={() => setOpen(true)}>Create crew</Button>}</div>
      {r.crews.length === 0 && <Card><p className="empty">No crews yet.</p></Card>}
      <div className="grid--cards">
        {r.crews.map((c) => (
          <Card key={c.id} title={c.name} subtitle={`Foreman: ${employeeName(r, c.foremanId)}`} action={manage ? <Button size="sm" onClick={() => setEdit(c.id)}>Manage members</Button> : undefined}>
            <p>{c.specialties.map((s) => <Badge key={s} tone="brand">{s}</Badge>)} {c.specialties.length === 0 && <span className="sub">No specialties set</span>}</p>
            <ul className="list">{crewMembers(r, c).map((e) => <li key={e.id} className="list__item"><div><strong>{e.name}</strong><div className="sub">{e.jobTitle}</div></div>{e.status !== 'active' && <Badge tone="warning">{e.status === 'on_leave' ? 'On leave' : 'Inactive'}</Badge>}</li>)}</ul>
          </Card>))}
      </div>
      {open && <CrewForm onClose={() => setOpen(false)} onSave={(v) => { addCrew(v); setOpen(false); }} />}
      {crew && (
        <Modal title={`Members: ${crew.name}`} onClose={() => setEdit(null)}>
          <Field label="Foreman"><select value={crew.foremanId ?? ''} onChange={(e) => updateCrew(crew.id, { foremanId: e.target.value || undefined })}><option value="">None</option>{r.employees.filter((e) => e.status === 'active').map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
          <fieldset className="fieldset"><legend>Members</legend>
            {r.employees.map((e) => { const on = crew.memberIds.includes(e.id); const elsewhere = e.crewId && e.crewId !== crew.id; return (
              <label key={e.id} className="consent"><input type="checkbox" checked={on} onChange={() => { updateCrew(crew.id, { memberIds: on ? crew.memberIds.filter((x) => x !== e.id) : [...crew.memberIds, e.id] }); updateEmployee(e.id, { crewId: on ? undefined : crew.id }); }} />
                <span>{e.name} <span className="sub">{elsewhere ? `(currently in another crew; adding moves them)` : e.jobTitle}</span></span></label>); })}
          </fieldset>
        </Modal>)}
    </div>
  );
}

function CrewForm({ onClose, onSave }: { onClose: () => void; onSave: (v: { name: string; foremanId?: string; memberIds: string[]; specialties: string[] }) => void }) {
  const { data } = useSession();
  const [name, setName] = useState(''); const [foreman, setForeman] = useState(''); const [sp, setSp] = useState<string[]>([]); const [err, setErr] = useState('');
  function submit(e: FormEvent) { e.preventDefault(); if (!name.trim()) { setErr('Enter a crew name.'); return; } onSave({ name: name.trim(), foremanId: foreman || undefined, memberIds: foreman ? [foreman] : [], specialties: sp }); }
  return (
    <Modal title="Create crew" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={(e) => submit(e as unknown as FormEvent)}>Create crew</Button></>}>
      <form className="form" onSubmit={submit}>
        <Field label="Crew name" error={err}><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Foreman (optional)"><select value={foreman} onChange={(e) => setForeman(e.target.value)}><option value="">None</option>{data.resources.employees.filter((e) => e.status === 'active').map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
        <fieldset className="fieldset"><legend>Specialties</legend>{SPECIALTIES.map((s) => <label key={s} className="consent"><input type="checkbox" checked={sp.includes(s)} onChange={() => setSp(sp.includes(s) ? sp.filter((x) => x !== s) : [...sp, s])} /><span>{s}</span></label>)}</fieldset>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
