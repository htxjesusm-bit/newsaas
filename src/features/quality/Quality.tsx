import { useMemo, useState, type FormEvent } from 'react';
import { Printer } from 'lucide-react';
import { Badge, type Tone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { BrandMark } from '@/components/ui/BrandMark';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { useSession } from '@/core/company/SessionProvider';
import { canWriteCollection } from '@/core/data/permissions';
import { uid } from '@/core/ids';
import { SectionLayout } from '@/layout/SectionLayout';
import {
  INCIDENT_KINDS, INSPECTION_KINDS, type ChecklistItem, type Closeout, type Deficiency, type Incident, type Inspection,
  type InspectionKind, type ItemResult, type QEntry, type QualityData,
} from '@/core/quality/types';

const TABS = [
  { to: '/quality', label: 'Inspections', end: true }, { to: '/quality/deficiencies', label: 'Deficiencies' },
  { to: '/quality/incidents', label: 'Safety incidents' }, { to: '/quality/closeout', label: 'Closeout' },
];

export function QualityLayout() {
  return (
    <SectionLayout eyebrow="Construction" title="Quality & Safety" tabsLabel="Quality and safety sections" tabs={TABS}
      lede="Inspections, deficiencies, safety incidents and project closeout, with who did what and when."
      notice="Records are kept as entered by your team. The software does not certify work, determine OSHA recordability or replace your safety program." />
  );
}

/* ---------- shared ---------- */

const DEFAULT_ITEMS: Record<InspectionKind, string[]> = {
  'Pre-construction': ['811 locate ticket active and marks visible', 'Permits and traffic control plan on site', 'Potholing plan for crossings', 'Crew briefed on job hazards'],
  'QC – underground': ['Depth of cover meets spec', 'Conduit size, count and color correct', 'Tracer wire continuous', 'Warning tape installed', 'Handholes set to grade'],
  'QC – aerial': ['Attachment heights meet clearances', 'Lashing tight, no damage', 'Slack loops and storage per spec', 'Down guys and anchors as designed'],
  'QC – splicing': ['Splice trays labeled', 'Bend radius respected', 'Closure sealed and grounded', 'Splice matches splice sheet'],
  Restoration: ['Surfaces restored to original condition', 'Debris and spoil removed', 'Landscaping or sod replaced', 'Photos taken of restored area'],
  Safety: ['PPE worn by all workers', 'Excavations protected', 'Equipment inspected', 'First aid kit and extinguisher on site'],
  'Final walkthrough': ['As-built drawings complete', 'Test results accepted', 'Labels installed', 'Site clean'],
};
const CLOSEOUT_ITEMS = ['As-built drawings submitted', 'OTDR / power-meter test results submitted', 'Splice documentation submitted', 'All deficiencies verified closed',
  'Restoration complete and photographed', 'Permits closed out', 'Final invoice issued', 'Warranty / handover documents delivered'];

function useQuality() {
  const { data, user, company, role, update } = useSession();
  return useMemo(() => {
    const entry = (text: string): QEntry => ({ id: uid('qe'), at: new Date().toISOString(), by: user.name, text });
    const set = (fn: (q: QualityData) => QualityData) => update((d) => ({ ...d, quality: fn(d.quality) }));
    return {
      q: data.quality, user, cid: company.id, entry, set,
      canWrite: canWriteCollection(role, 'quality.inspections'),
      isReviewer: role === 'owner' || role === 'admin' || role === 'project_manager',
      projects: data.projects.filter((p) => !p.archivedAt),
      pname: (id?: string) => data.projects.find((p) => p.id === id)?.name ?? '—',
    };
  }, [data.quality, data.projects, user, company.id, role, update]);
}

const today = () => new Date().toISOString().slice(0, 10);
const Empty = ({ children }: { children: string }) => <p className="empty">{children}</p>;

/* ---------- inspections ---------- */

export function Inspections() {
  const { q, projects, pname, canWrite, set, cid, user, entry } = useQuality();
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState({ projectId: '', kind: INSPECTION_KINDS[0] as InspectionKind, title: '', date: today() });

  const create = (e: FormEvent) => {
    e.preventDefault();
    if (!form.projectId) return;
    const insp: Inspection = {
      id: uid('qi'), companyId: cid, projectId: form.projectId, kind: form.kind, title: form.title.trim() || form.kind, date: form.date, inspector: user.name,
      items: DEFAULT_ITEMS[form.kind].map((text) => ({ id: uid('qc'), text, result: 'open' })), photos: [], status: 'in_progress', history: [entry('Inspection started')],
    };
    set((x) => ({ ...x, inspections: [insp, ...x.inspections] }));
    setOpen(insp.id);
    setForm({ ...form, title: '' });
  };

  return (
    <div className="stack">
      {canWrite && (
        <Card title="Start an inspection" subtitle="Each type starts with a standard checklist you can add to. Failed items become deficiencies when you complete it.">
          {projects.length === 0 ? <Empty>Create a project first.</Empty> : (
            <form className="form__grid" onSubmit={create}>
              <Field label="Project *"><select className="select" required value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
                <option value="">Choose a project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
              <Field label="Type"><select className="select" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as InspectionKind })}>{INSPECTION_KINDS.map((k) => <option key={k}>{k}</option>)}</select></Field>
              <Field label="Title" hint="Optional, e.g. segment or station range"><input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
              <Field label="Date"><input className="input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
              <div><Button type="submit" variant="primary">Start inspection</Button></div>
            </form>
          )}
        </Card>
      )}
      <Card title="Inspections" flush>
        {q.inspections.length === 0 ? <Empty>No inspections yet.</Empty> : (
          <ul className="list">
            {q.inspections.map((i) => {
              const fails = i.items.filter((x) => x.result === 'fail').length;
              return (
                <li key={i.id} className="list__item list__item--col">
                  <button className="row-btn" aria-expanded={open === i.id} onClick={() => setOpen(open === i.id ? null : i.id)}>
                    <span className="list__grow"><strong>{i.title}</strong><span className="sub">{pname(i.projectId)} · {i.kind} · {i.date} · {i.inspector}</span></span>
                    {fails > 0 && <Badge tone="danger">{fails} failed</Badge>}
                    <Badge tone={i.status === 'completed' ? 'success' : 'warning'} dot>{i.status === 'completed' ? 'Completed' : 'In progress'}</Badge>
                  </button>
                  {open === i.id && <InspectionDetail insp={i} />}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

function InspectionDetail({ insp }: { insp: Inspection }) {
  const { set, canWrite, entry, cid, user } = useQuality();
  const [extra, setExtra] = useState('');
  const locked = insp.status === 'completed' || !canWrite;
  const patch = (fn: (i: Inspection) => Inspection) => set((x) => ({ ...x, inspections: x.inspections.map((i) => (i.id === insp.id ? fn(i) : i)) }));
  const setItem = (id: string, p: Partial<ChecklistItem>) => patch((i) => ({ ...i, items: i.items.map((it) => (it.id === id ? { ...it, ...p } : it)) }));
  const openCount = insp.items.filter((x) => x.result === 'open').length;

  const complete = () => {
    const failed = insp.items.filter((x) => x.result === 'fail');
    const defs: Deficiency[] = failed.map((it) => ({
      id: uid('qd'), companyId: cid, projectId: insp.projectId, inspectionId: insp.id, title: it.text, detail: it.note ?? '', severity: 'medium',
      status: 'open', photos: [], history: [entry(`Created from inspection "${insp.title}"`)],
    }));
    set((x) => ({
      ...x,
      deficiencies: [...defs, ...x.deficiencies],
      inspections: x.inspections.map((i) => (i.id === insp.id ? { ...i, status: 'completed', signedBy: user.name, signedAt: new Date().toISOString(), history: [entry(`Completed with ${failed.length} failed item(s)`), ...i.history] } : i)),
    }));
  };

  return (
    <div className="qa-detail">
      <table className="table"><thead><tr><th>Item</th><th>Result</th><th>Note</th></tr></thead><tbody>
        {insp.items.map((it) => (
          <tr key={it.id}>
            <td>{it.text}</td>
            <td><div className="seg seg--text" role="group" aria-label={`Result for ${it.text}`}>
              {(['pass', 'fail', 'na'] as ItemResult[]).map((r) => (
                <button key={r} type="button" disabled={locked} className={`seg__btn${it.result === r ? ' is-active' : ''}`} aria-pressed={it.result === r} onClick={() => setItem(it.id, { result: it.result === r ? 'open' : r })}>{r === 'na' ? 'N/A' : r === 'pass' ? 'Pass' : 'Fail'}</button>
              ))}
            </div></td>
            <td><input className="input" aria-label={`Note for ${it.text}`} disabled={locked} value={it.note ?? ''} onChange={(e) => setItem(it.id, { note: e.target.value })} /></td>
          </tr>
        ))}
      </tbody></table>
      {!locked && (
        <div className="row-actions">
          <input className="input" placeholder="Add a checklist item" aria-label="New checklist item" value={extra} onChange={(e) => setExtra(e.target.value)} />
          <Button disabled={!extra.trim()} onClick={() => { patch((i) => ({ ...i, items: [...i.items, { id: uid('qc'), text: extra.trim(), result: 'open' }] })); setExtra(''); }}>Add item</Button>
          <Button variant="primary" disabled={openCount > 0} title={openCount ? 'Mark every item first' : undefined} onClick={complete}>Complete inspection</Button>
          {openCount > 0 && <span className="sub">{openCount} item{openCount === 1 ? '' : 's'} not marked yet</span>}
        </div>
      )}
      {insp.signedBy && <p className="sub">Completed by {insp.signedBy} on {new Date(insp.signedAt!).toLocaleString('en-US')}.</p>}
    </div>
  );
}

/* ---------- deficiencies ---------- */

const DEF_TONE: Record<Deficiency['status'], Tone> = { open: 'danger', corrected: 'warning', verified: 'success' };

export function Deficiencies() {
  const { q, projects, pname, canWrite, isReviewer, set, cid, entry, user } = useQuality();
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const [form, setForm] = useState({ projectId: '', title: '', detail: '', severity: 'medium' as Deficiency['severity'], assignedTo: '', dueDate: '' });
  const [fix, setFix] = useState<Record<string, string>>({});
  const patch = (id: string, p: Partial<Deficiency>, text: string) => set((x) => ({ ...x, deficiencies: x.deficiencies.map((d) => (d.id === id ? { ...d, ...p, history: [entry(text), ...d.history] } : d)) }));
  const rows = q.deficiencies.filter((d) => filter === 'all' || d.status !== 'verified');

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!form.projectId || !form.title.trim()) return;
    const d: Deficiency = { id: uid('qd'), companyId: cid, projectId: form.projectId, title: form.title.trim(), detail: form.detail, severity: form.severity,
      assignedTo: form.assignedTo || undefined, dueDate: form.dueDate || undefined, status: 'open', photos: [], history: [entry('Deficiency recorded')] };
    set((x) => ({ ...x, deficiencies: [d, ...x.deficiencies] }));
    setForm({ ...form, title: '', detail: '' });
  };

  return (
    <div className="stack">
      {canWrite && projects.length > 0 && (
        <Card title="Record a deficiency">
          <form className="form__grid" onSubmit={add}>
            <Field label="Project *"><select className="select" required value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
              <option value="">Choose a project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field label="What is wrong *"><input className="input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
            <Field label="Severity"><select className="select" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value as Deficiency['severity'] })}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></Field>
            <Field label="Assigned to"><input className="input" value={form.assignedTo} onChange={(e) => setForm({ ...form, assignedTo: e.target.value })} /></Field>
            <Field label="Due date"><input className="input" type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /></Field>
            <Field label="Details" wide><textarea className="textarea" rows={2} value={form.detail} onChange={(e) => setForm({ ...form, detail: e.target.value })} /></Field>
            <div><Button type="submit" variant="primary">Add deficiency</Button></div>
          </form>
        </Card>
      )}
      <Card title="Deficiencies" flush action={<div className="seg seg--text" role="group" aria-label="Show"><button className={`seg__btn${filter === 'open' ? ' is-active' : ''}`} onClick={() => setFilter('open')}>Not verified</button><button className={`seg__btn${filter === 'all' ? ' is-active' : ''}`} onClick={() => setFilter('all')}>All</button></div>}>
        {rows.length === 0 ? <Empty>No deficiencies to show.</Empty> : (
          <ul className="list">
            {rows.map((d) => (
              <li key={d.id} className="list__item list__item--col">
                <div className="row-actions">
                  <span className="list__grow"><strong>{d.title}</strong><span className="sub">{pname(d.projectId)} · {d.severity} severity{d.assignedTo ? ` · ${d.assignedTo}` : ''}{d.dueDate ? ` · due ${d.dueDate}` : ''}</span>{d.detail && <span className="sub">{d.detail}</span>}{d.correction && <span className="sub">Correction: {d.correction}</span>}</span>
                  <Badge tone={DEF_TONE[d.status]} dot>{d.status === 'open' ? 'Open' : d.status === 'corrected' ? 'Corrected – awaiting verification' : `Verified by ${d.verifiedBy}`}</Badge>
                </div>
                {d.status === 'open' && canWrite && (
                  <div className="row-actions">
                    <input className="input" placeholder="What was done to correct it" aria-label={`Correction for ${d.title}`} value={fix[d.id] ?? ''} onChange={(e) => setFix({ ...fix, [d.id]: e.target.value })} />
                    <Button disabled={!fix[d.id]?.trim()} onClick={() => patch(d.id, { status: 'corrected', correction: fix[d.id].trim() }, 'Marked corrected')}>Mark corrected</Button>
                  </div>
                )}
                {d.status === 'corrected' && (isReviewer
                  ? <div className="row-actions"><Button variant="primary" onClick={() => patch(d.id, { status: 'verified', verifiedBy: user.name }, 'Verified')}>Verify correction</Button><Button onClick={() => patch(d.id, { status: 'open' }, 'Reopened: correction not accepted')}>Reopen</Button></div>
                  : <p className="sub">A project manager or administrator verifies corrections.</p>)}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

/* ---------- incidents ---------- */

export function Incidents() {
  const { q, projects, pname, canWrite, isReviewer, set, cid, entry, user } = useQuality();
  const blank = { projectId: '', date: today(), kind: INCIDENT_KINDS[0] as Incident['kind'], description: '', involved: '', immediateActions: '' };
  const [form, setForm] = useState(blank);
  const patch = (id: string, p: Partial<Incident>, text: string) => set((x) => ({ ...x, incidents: x.incidents.map((i) => (i.id === id ? { ...i, ...p, history: [entry(text), ...i.history] } : i)) }));

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!form.description.trim()) return;
    const inc: Incident = { id: uid('qn'), companyId: cid, projectId: form.projectId || undefined, date: form.date, kind: form.kind, description: form.description.trim(),
      involved: form.involved, immediateActions: form.immediateActions, reportedBy: user.name, status: 'open', oshaRecordable: 'undetermined', photos: [], history: [entry('Incident reported')] };
    set((x) => ({ ...x, incidents: [inc, ...x.incidents] }));
    setForm(blank);
  };

  return (
    <div className="stack">
      {canWrite && (
        <Card title="Report an incident" subtitle="Report injuries, near misses, utility strikes and damage the same day. For emergencies call 911; for utility strikes also call 811 and the utility owner.">
          <form className="form__grid" onSubmit={add}>
            <Field label="Type"><select className="select" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as Incident['kind'] })}>{INCIDENT_KINDS.map((k) => <option key={k}>{k}</option>)}</select></Field>
            <Field label="Date"><input className="input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
            <Field label="Project"><select className="select" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}><option value="">Not project-specific</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field label="People / equipment involved"><input className="input" value={form.involved} onChange={(e) => setForm({ ...form, involved: e.target.value })} /></Field>
            <Field label="What happened *" wide><textarea className="textarea" rows={3} required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
            <Field label="Immediate actions taken" wide><textarea className="textarea" rows={2} value={form.immediateActions} onChange={(e) => setForm({ ...form, immediateActions: e.target.value })} /></Field>
            <div><Button type="submit" variant="primary">Submit report</Button></div>
          </form>
        </Card>
      )}
      <Card title="Incidents" flush>
        {q.incidents.length === 0 ? <Empty>No incidents reported.</Empty> : (
          <ul className="list">
            {q.incidents.map((i) => (
              <li key={i.id} className="list__item list__item--col">
                <div className="row-actions">
                  <span className="list__grow"><strong>{i.kind} · {i.date}</strong><span className="sub">{i.projectId ? pname(i.projectId) : 'Not project-specific'} · reported by {i.reportedBy}</span><span>{i.description}</span>{i.immediateActions && <span className="sub">Actions: {i.immediateActions}</span>}</span>
                  <Badge tone={i.status === 'closed' ? 'success' : i.status === 'investigating' ? 'warning' : 'danger'} dot>{i.status === 'open' ? 'Open' : i.status === 'investigating' ? 'Investigating' : 'Closed'}</Badge>
                </div>
                {isReviewer && (
                  <div className="row-actions">
                    <Field label="Status"><select className="select" value={i.status} onChange={(e) => patch(i.id, { status: e.target.value as Incident['status'] }, `Status set to ${e.target.value}`)}><option value="open">Open</option><option value="investigating">Investigating</option><option value="closed">Closed</option></select></Field>
                    <Field label="OSHA recordable (your safety lead decides)"><select className="select" value={i.oshaRecordable ?? 'undetermined'} onChange={(e) => patch(i.id, { oshaRecordable: e.target.value as Incident['oshaRecordable'] }, `OSHA recordable set to ${e.target.value}`)}><option value="undetermined">Undetermined</option><option value="yes">Yes</option><option value="no">No</option></select></Field>
                    <Field label="Root cause"><input className="input" defaultValue={i.rootCause ?? ''} onBlur={(e) => e.target.value !== (i.rootCause ?? '') && patch(i.id, { rootCause: e.target.value }, 'Root cause updated')} /></Field>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

/* ---------- closeout ---------- */

export function CloseoutPage() {
  const { q, projects, pname, canWrite, isReviewer, set, cid, entry, user } = useQuality();
  const { data } = useSession();
  const [pid, setPid] = useState('');
  const [acc, setAcc] = useState({ name: '', title: '', date: today(), note: '' });
  const rec = q.closeout.find((c) => c.projectId === pid);
  const project = data.projects.find((p) => p.id === pid);
  const openDefs = q.deficiencies.filter((d) => d.projectId === pid && d.status !== 'verified');
  const insps = q.inspections.filter((i) => i.projectId === pid);
  const save = (fn: (c: Closeout) => Closeout) => set((x) => ({ ...x, closeout: x.closeout.map((c) => (c.projectId === pid ? fn(c) : c)) }));

  const start = () => set((x) => ({ ...x, closeout: [...x.closeout, { id: pid, companyId: cid, projectId: pid, items: CLOSEOUT_ITEMS.map((label) => ({ id: uid('qk'), label, done: false })), history: [entry('Closeout started')] }] }));

  return (
    <div className="stack">
      <Card title="Project closeout" subtitle="Track handover requirements, record customer acceptance and print a closeout summary." className="no-print">
        <Field label="Project"><select className="select" value={pid} onChange={(e) => setPid(e.target.value)}><option value="">Choose a project</option>{data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}{p.archivedAt ? ' (archived)' : ''}</option>)}</select></Field>
        {projects.length === 0 && <Empty>Create a project first.</Empty>}
      </Card>
      {pid && !rec && <Card title={pname(pid)}>{canWrite ? <Button variant="primary" onClick={start}>Start closeout checklist</Button> : <Empty>Closeout has not been started for this project.</Empty>}</Card>}
      {pid && rec && project && (
        <div className="closeout-print">
          <div className="print-only print-brand"><BrandMark /><span>Closeout summary · printed {new Date().toLocaleDateString()}</span></div>
          <Card title={`Closeout: ${project.name}`} subtitle={`${project.client} · ${project.address}, ${project.location}`}
            action={<Button size="sm" icon={<Printer size={16} />} onClick={() => window.print()} className="no-print">Print / save PDF</Button>}>
            {openDefs.length > 0 && <p className="notice notice--warn">{openDefs.length} deficienc{openDefs.length === 1 ? 'y is' : 'ies are'} not yet verified for this project.</p>}
            <ul className="checklist">
              {rec.items.map((it) => (
                <li key={it.id}>
                  <label className="check-row"><input type="checkbox" className="check" checked={it.done} disabled={!canWrite}
                    onChange={() => save((c) => ({ ...c, items: c.items.map((x) => (x.id === it.id ? { ...x, done: !x.done, by: user.name, at: new Date().toISOString() } : x)), history: [entry(`${it.done ? 'Unchecked' : 'Completed'}: ${it.label}`), ...c.history] }))} />
                    <span>{it.label}{it.done && it.by && <span className="sub"> · {it.by}, {new Date(it.at!).toLocaleDateString('en-US')}</span>}</span></label>
                </li>
              ))}
            </ul>
            <h3 className="h4">Inspections ({insps.length})</h3>
            {insps.length === 0 ? <p className="sub">None recorded.</p> : <ul className="plain">{insps.map((i) => <li key={i.id}>{i.date} · {i.title} · {i.status === 'completed' ? `completed by ${i.signedBy}` : 'in progress'} · {i.items.filter((x) => x.result === 'fail').length} failed</li>)}</ul>}
            <h3 className="h4">Customer acceptance</h3>
            {rec.acceptance ? (
              <p>Accepted by <strong>{rec.acceptance.name}</strong>, {rec.acceptance.title}, on {rec.acceptance.date}. {rec.acceptance.note} <span className="sub">(Recorded by {rec.acceptance.recordedBy})</span></p>
            ) : isReviewer ? (
              <form className="form__grid no-print" onSubmit={(e) => { e.preventDefault(); if (!acc.name.trim()) return; save((c) => ({ ...c, acceptance: { ...acc, recordedBy: user.name }, history: [entry(`Customer acceptance recorded (${acc.name})`), ...c.history] })); }}>
                <Field label="Customer representative *"><input className="input" required value={acc.name} onChange={(e) => setAcc({ ...acc, name: e.target.value })} /></Field>
                <Field label="Title"><input className="input" value={acc.title} onChange={(e) => setAcc({ ...acc, title: e.target.value })} /></Field>
                <Field label="Date"><input className="input" type="date" value={acc.date} onChange={(e) => setAcc({ ...acc, date: e.target.value })} /></Field>
                <Field label="Note"><input className="input" value={acc.note} onChange={(e) => setAcc({ ...acc, note: e.target.value })} /></Field>
                <div><Button type="submit" variant="primary">Record acceptance</Button></div>
              </form>
            ) : <p className="sub">Not yet recorded. A project manager or administrator records acceptance.</p>}
            <h3 className="h4">History</h3>
            <ul className="plain sub">{rec.history.slice(0, 20).map((h) => <li key={h.id}>{new Date(h.at).toLocaleString('en-US')} · {h.by} · {h.text}</li>)}</ul>
          </Card>
        </div>
      )}
    </div>
  );
}
