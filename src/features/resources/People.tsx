import { useMemo, useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { ROLES, ROLE_LABELS, type Role } from '@/core/auth/permissions';
import { useSession } from '@/core/company/SessionProvider';
import { useResourceActions } from '@/core/resources/actions';
import { certIssues, crewName, expiry } from '@/core/resources/logic';
import type { Employee, EmploymentStatus } from '@/core/resources/types';
import { formatDate } from '@/core/format';

const STATUS: Record<EmploymentStatus, { label: string; tone: 'success' | 'warning' | 'neutral' }> = { active: { label: 'Active', tone: 'success' }, on_leave: { label: 'On leave', tone: 'warning' }, inactive: { label: 'Inactive', tone: 'neutral' } };
const ROLE_ACCESS: Record<Role, string> = {
  owner: 'Full access, including billing and company settings.', admin: 'Full access, including company settings and team.',
  project_manager: 'Manages projects, approvals and finance views.', engineer: 'Views projects and submits field data.',
  foreman: 'Manages projects and crews; submits field reports.', crew: 'Views assignments and submits field updates.', viewer: 'Read-only dashboard access.',
};

export function People() {
  const { data, can } = useSession();
  const r = data.resources;
  const [q, setQ] = useState(''); const [role, setRole] = useState(''); const [status, setStatus] = useState('');
  const [sel, setSel] = useState<string | null>(null); const [adding, setAdding] = useState(false);
  const rows = useMemo(() => r.employees.filter((e) => (!role || e.role === role) && (!status || e.status === status) && `${e.name} ${e.jobTitle} ${e.email}`.toLowerCase().includes(q.toLowerCase())), [r.employees, q, role, status]);
  const manage = can('projects.manage');
  const emp = r.employees.find((e) => e.id === sel);

  return (
    <div className="stack">
      <div className="toolbar">
        <input type="search" aria-label="Search employees" placeholder="Search name, title, email…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Filter by role" value={role} onChange={(e) => setRole(e.target.value)}><option value="">All roles</option>{ROLES.map((x) => <option key={x} value={x}>{ROLE_LABELS[x]}</option>)}</select>
        <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
        {manage && <Button variant="primary" onClick={() => setAdding(true)}>Add employee</Button>}
      </div>
      <Card flush>
        {rows.length === 0 ? <p className="empty">No employees match.</p> : (
          <div className="table-wrap"><table className="table"><thead><tr><th>Name</th><th>Role</th><th>Crew</th><th>Status</th><th>Certifications</th></tr></thead><tbody>
            {rows.map((e) => { const bad = certIssues(e); return (
              <tr key={e.id}><td><button className="link-btn" onClick={() => setSel(e.id)}>{e.name}</button><div className="sub">{e.jobTitle}</div></td>
                <td>{ROLE_LABELS[e.role]}</td><td>{crewName(r, e.crewId)}</td><td><Badge tone={STATUS[e.status].tone} dot>{STATUS[e.status].label}</Badge></td>
                <td>{bad.length ? <Badge tone={bad.some((c) => expiry(c.expires) === 'expired') ? 'danger' : 'warning'}>{bad.length} need attention</Badge> : <span className="sub">{e.certifications.length} on file</span>}</td></tr>); })}
          </tbody></table></div>)}
      </Card>
      <Card title="Role access" subtitle="What each role can do in the app. Roles are assigned per company in Account settings.">
        <ul className="list">{ROLES.map((x) => <li key={x} className="list__item"><div><strong>{ROLE_LABELS[x]}</strong><div className="sub">{ROLE_ACCESS[x]}</div></div></li>)}</ul>
      </Card>
      {adding && <AddEmployee onClose={() => setAdding(false)} />}
      {emp && <EmployeeModal id={emp.id} onClose={() => setSel(null)} />}
    </div>
  );
}

function AddEmployee({ onClose }: { onClose: () => void }) {
  const { data } = useSession();
  const { addEmployee } = useResourceActions();
  const [f, setF] = useState({ name: '', jobTitle: '', role: 'crew' as Role, email: '', phone: '', crewId: '', ecName: '', ecRel: '', ecPhone: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f, v: string) => setF((s) => ({ ...s, [k]: v }));
  function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!f.name.trim()) er.name = 'Enter a name.';
    if (!f.jobTitle.trim()) er.jobTitle = 'Enter a job title.';
    if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) er.email = 'Enter a valid email.';
    setErr(er); if (Object.keys(er).length) return;
    addEmployee({ name: f.name.trim(), jobTitle: f.jobTitle.trim(), role: f.role, email: f.email.trim(), phone: f.phone.trim(), status: 'active', crewId: f.crewId || undefined, projectIds: [], qualifications: [], certifications: [], emergencyContact: { name: f.ecName, relation: f.ecRel, phone: f.ecPhone } });
    onClose();
  }
  return (
    <Modal title="Add employee" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={(e) => submit(e as unknown as FormEvent)}>Add employee</Button></>}>
      <p className="notice">This adds a directory record only. It does not create a sign-in; invite people under Account settings, Team.</p>
      <form className="form" onSubmit={submit}><div className="form__grid">
        <Field label="Full name" error={err.name}><input value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label="Job title" error={err.jobTitle}><input value={f.jobTitle} onChange={(e) => set('jobTitle', e.target.value)} /></Field>
        <Field label="Role"><select value={f.role} onChange={(e) => set('role', e.target.value)}>{ROLES.map((x) => <option key={x} value={x}>{ROLE_LABELS[x]}</option>)}</select></Field>
        <Field label="Crew"><select value={f.crewId} onChange={(e) => set('crewId', e.target.value)}><option value="">None</option>{data.resources.crews.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Email" error={err.email}><input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} /></Field>
        <Field label="Phone"><input type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
        <Field label="Emergency contact"><input value={f.ecName} onChange={(e) => set('ecName', e.target.value)} /></Field>
        <Field label="Relationship"><input value={f.ecRel} onChange={(e) => set('ecRel', e.target.value)} /></Field>
        <Field label="Emergency phone"><input type="tel" value={f.ecPhone} onChange={(e) => set('ecPhone', e.target.value)} /></Field>
      </div><button type="submit" hidden /></form>
    </Modal>
  );
}

function EmployeeModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, can } = useSession();
  const { updateEmployee, addCert, removeCert } = useResourceActions();
  const e = data.resources.employees.find((x) => x.id === id) as Employee;
  const [cert, setCert] = useState({ name: '', expires: '' });
  const [err, setErr] = useState('');
  const manage = can('projects.manage');
  const projects = data.projects.filter((p) => e.projectIds.includes(p.id));
  return (
    <Modal title={e.name} onClose={onClose}>
      <dl className="facts">
        <div><dt>Title</dt><dd>{e.jobTitle}</dd></div><div><dt>Role</dt><dd>{ROLE_LABELS[e.role]}</dd></div>
        <div><dt>Email</dt><dd>{e.email || '—'}</dd></div><div><dt>Phone</dt><dd>{e.phone || '—'}</dd></div>
        <div><dt>Crew</dt><dd>{crewName(data.resources, e.crewId)}</dd></div>
        <div><dt>Projects</dt><dd>{projects.map((p) => p.name).join(', ') || '—'}</dd></div>
        <div><dt>Qualifications</dt><dd>{e.qualifications.join(', ') || '—'}</dd></div>
        {can('company.settings') && <div><dt>Emergency contact</dt><dd>{e.emergencyContact.name ? `${e.emergencyContact.name} (${e.emergencyContact.relation}) ${e.emergencyContact.phone}` : '—'}</dd></div>}
      </dl>
      {manage && <Field label="Employment status"><select value={e.status} onChange={(ev) => updateEmployee(e.id, { status: ev.target.value as EmploymentStatus })}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>}
      <h3 className="sub-heading">Certifications &amp; training</h3>
      {e.certifications.length === 0 && <p className="empty">None recorded.</p>}
      <ul className="list">{e.certifications.map((c) => { const x = expiry(c.expires); return (
        <li key={c.id} className="list__item"><div><strong>{c.name}</strong><div className="sub">Expires {formatDate(c.expires)}</div></div>
          <Badge tone={x === 'expired' ? 'danger' : x === 'soon' ? 'warning' : 'success'}>{x === 'expired' ? 'Expired' : x === 'soon' ? 'Expires within 60 days' : 'Current'}</Badge>
          {manage && <Button size="sm" variant="ghost" onClick={() => removeCert(e.id, c.id)}>Remove</Button>}</li>); })}</ul>
      {manage && (
        <form className="form" onSubmit={(ev) => { ev.preventDefault(); if (!cert.name.trim() || !cert.expires) { setErr('Enter a name and expiration date.'); return; } setErr(''); addCert(e.id, cert.name.trim(), cert.expires); setCert({ name: '', expires: '' }); }}>
          <div className="form__grid"><Field label="Certification name"><input value={cert.name} onChange={(x) => setCert({ ...cert, name: x.target.value })} /></Field>
            <Field label="Expires" error={err}><input type="date" value={cert.expires} onChange={(x) => setCert({ ...cert, expires: x.target.value })} /></Field></div>
          <div><Button type="submit">Add certification</Button></div>
        </form>)}
      <p className="sub">Expiration reminders appear on the Overview. Automatic email reminders are not connected.</p>
    </Modal>
  );
}
