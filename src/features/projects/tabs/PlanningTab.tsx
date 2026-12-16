import { DescriptionField } from '../DescriptionField';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { uid } from '@/core/ids';
import { formatDue, formatNumber } from '@/core/format';
import { REQ_CATEGORIES, REQ_STATE, RISK_KINDS, readiness, reqState, type ReqState } from '@/core/projects/meta';
import type { PhaseStatus, Requirement, RequirementCategory, RequirementStatus, Risk, RiskKind } from '@/core/data/types';
import { Card } from '@/components/ui/Card';
import { Badge, ProgressBar } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { TabBar } from '@/components/ui/TabBar';
import { ReqBadge, type TabProps } from '../shared';
import { MilestoneList } from './MilestoneList';

const VIEWS = ['readiness', 'scope', 'quantities', 'risks'] as const;
type View = (typeof VIEWS)[number];

export function PlanningTab(props: TabProps) {
  const [params, setParams] = useSearchParams();
  const raw = params.get('view') as View | null;
  const view: View = raw && VIEWS.includes(raw) ? raw : 'readiness';
  const { plan } = props;
  const openRisks = plan.risks.filter((r) => r.status !== 'resolved').length;
  return (
    <div className="stack">
      <TabBar label="Planning views" active={view} onSelect={(v) => setParams({ view: v }, { replace: true })} items={[
        { id: 'readiness', label: 'Readiness checklist', count: plan.requirements.filter((r) => r.status !== 'complete').length },
        { id: 'scope', label: 'Scope & phases' },
        { id: 'quantities', label: 'Quantities & footage' },
        { id: 'risks', label: 'Risks & issues', count: openRisks },
      ]} />
      {view === 'readiness' && <Readiness {...props} />}
      {view === 'scope' && <Scope {...props} />}
      {view === 'quantities' && <Quantities {...props} />}
      {view === 'risks' && <Risks {...props} />}
    </div>
  );
}

function Readiness({ project, plan, canManage }: TabProps) {
  const { updatePlan, data } = useSession();
  const [filter, setFilter] = useState<ReqState | 'all'>('all');
  const [cat, setCat] = useState<RequirementCategory | 'all'>('all');
  const [adding, setAdding] = useState(false);
  const r = readiness(plan.requirements);
  const rows = plan.requirements
    .filter((x) => (filter === 'all' || reqState(x) === filter) && (cat === 'all' || x.category === cat))
    .sort((a, b) => REQ_STATE[reqState(a)].order - REQ_STATE[reqState(b)].order || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
  const setStatus = (req: Requirement, status: RequirementStatus) =>
    updatePlan(project.id, (p) => ({ ...p, requirements: p.requirements.map((x) => (x.id === req.id ? { ...x, status } : x)) }), `Requirement “${req.title}” marked ${status}.`);
  const remove = (req: Requirement) =>
    updatePlan(project.id, (p) => ({ ...p, requirements: p.requirements.filter((x) => x.id !== req.id) }), `Requirement “${req.title}” removed.`);

  return (
    <>
      <div className={`ready-banner ${r.ready ? 'ready-banner--ok' : 'ready-banner--warn'}`} role="status">
        {r.ready ? <CheckCircle2 size={22} aria-hidden /> : <TriangleAlert size={22} aria-hidden />}
        <div>
          <strong>{r.total === 0 ? 'No requirements added yet.' : r.ready ? 'Ready: all requirements are complete.' : `Not ready: ${r.total - r.complete} of ${r.total} requirements are open.`}</strong>
          <span>{r.ready ? 'Crews can mobilize once the project manager moves the project to Ready for Construction.' : 'Resolve the items below before crews begin work.'}</span>
        </div>
      </div>
      <Card flush title="Readiness checklist" subtitle="Permits, easements, right-of-way, locates, inspections and approvals"
        action={canManage && <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setAdding(true)}>Add requirement</Button>}>
        <div className="toolbar">
          <div className="stage-chips">
            <button className={`chip${filter === 'all' ? ' is-active' : ''}`} onClick={() => setFilter('all')}>All <b>{r.total}</b></button>
            {(['overdue', 'missing', 'pending', 'complete'] as const).map((k) => <button key={k} className={`chip${filter === k ? ' is-active' : ''}`} onClick={() => setFilter(k)}>{REQ_STATE[k].label} <b>{r[k]}</b></button>)}
          </div>
          <select className="select" value={cat} onChange={(e) => setCat(e.target.value as RequirementCategory | 'all')} aria-label="Category">
            <option value="all">All categories</option>{REQ_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        {rows.length === 0 ? <p className="empty empty--pad">Nothing matches this filter.</p> : (
          <ul className="list list--pad">
            {rows.map((x) => (
              <li key={x.id} className="list__item">
                <div className="list__grow"><strong>{x.title}</strong><span className="sub">{x.category}{x.owner ? ` · ${x.owner}` : ''}{x.dueDate ? ` · Due ${formatDue(x.dueDate)}` : ''}</span></div>
                <ReqBadge state={reqState(x)} />
                {canManage && (
                  <>
                    <select className="select select--sm" aria-label={`Status of ${x.title}`} value={x.status} onChange={(e) => setStatus(x, e.target.value as RequirementStatus)}>
                      <option value="complete">Complete</option><option value="pending">Pending</option><option value="missing">Missing</option>
                    </select>
                    <button className="icon-btn" aria-label={`Remove ${x.title}`} onClick={() => remove(x)}><Trash2 size={16} /></button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {adding && <AddRequirement onClose={() => setAdding(false)} onAdd={(req) => { updatePlan(project.id, (p) => ({ ...p, requirements: [...p.requirements, req] }), `Requirement “${req.title}” added.`); setAdding(false); }} owners={data.staff.map((s) => s.name)} />}
    </>
  );
}

function AddRequirement({ onClose, onAdd, owners }: { onClose: () => void; onAdd: (r: Requirement) => void; owners: string[] }) {
  const [title, setTitle] = useState(''); const [category, setCategory] = useState<RequirementCategory>('Permit');
  const [dueDate, setDue] = useState(''); const [owner, setOwner] = useState(''); const [err, setErr] = useState('');
  const save = () => { if (!title.trim()) { setErr('Enter a title.'); return; } onAdd({ id: uid('rq'), title: title.trim(), category, status: 'missing', dueDate: dueDate || undefined, owner: owner || undefined }); };
  return (
    <Modal title="Add requirement" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Add</Button></>}>
      <div className="form__grid form__grid--one">
        <Field label="What is required? *" error={err}><input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Category"><select className="select" value={category} onChange={(e) => setCategory(e.target.value as RequirementCategory)}>{REQ_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Due date"><input className="input" type="date" value={dueDate} onChange={(e) => setDue(e.target.value)} /></Field>
        <Field label="Owner"><select className="select" value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">Unassigned</option>{owners.map((o) => <option key={o}>{o}</option>)}</select></Field>
      </div>
    </Modal>
  );
}

const PHASE_LABEL: Record<PhaseStatus, string> = { not_started: 'Not started', in_progress: 'In progress', complete: 'Complete' };

function Scope({ project, plan, canManage }: TabProps) {
  const { updateProject, updatePlan } = useSession();
  const [scope, setScope] = useState(project.scope);
  return (
    <div className="grid grid--two">
      <div className="stack">
        <Card title="Project Description" subtitle="What is being built and any constraints">
          <DescriptionField hideLabel rows={6} value={scope} disabled={!canManage} onChange={setScope} />
          {canManage && <div className="form__actions"><Button variant="primary" disabled={scope === project.scope} onClick={() => updateProject(project.id, { scope }, 'Project description updated.')}>Save description</Button></div>}
        </Card>
        <Card title="Milestones"><MilestoneList project={project} plan={plan} canManage={canManage} /></Card>
      </div>
      <Card title="Construction phases" subtitle="Dates are editable; phases drive the Schedule tab">
        <ul className="list">
          {plan.phases.map((ph) => (
            <li key={ph.id} className="list__item list__item--stack">
              <div className="list__row"><strong>{ph.name}</strong>
                {canManage ? (
                  <select className="select select--sm" aria-label={`Status of ${ph.name}`} value={ph.status} onChange={(e) => updatePlan(project.id, (p) => ({ ...p, phases: p.phases.map((x) => (x.id === ph.id ? { ...x, status: e.target.value as PhaseStatus } : x)) }), `Phase “${ph.name}” set to ${PHASE_LABEL[e.target.value as PhaseStatus].toLowerCase()}.`)}>
                    {Object.entries(PHASE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                ) : <Badge>{PHASE_LABEL[ph.status]}</Badge>}
              </div>
              <div className="date-pair">
                <input className="input" type="date" aria-label={`${ph.name} start`} disabled={!canManage} value={ph.startDate} onChange={(e) => e.target.value && updatePlan(project.id, (p) => ({ ...p, phases: p.phases.map((x) => (x.id === ph.id ? { ...x, startDate: e.target.value } : x)) }))} />
                <span className="sub">to</span>
                <input className="input" type="date" aria-label={`${ph.name} end`} disabled={!canManage} value={ph.endDate} min={ph.startDate} onChange={(e) => e.target.value && updatePlan(project.id, (p) => ({ ...p, phases: p.phases.map((x) => (x.id === ph.id ? { ...x, endDate: e.target.value } : x)) }))} />
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function NumberCell({ value, label, disabled, onCommit }: { value: number; label: string; disabled: boolean; onCommit: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  const commit = () => { const n = Number(text.replace(/,/g, '')); if (Number.isFinite(n) && n >= 0) onCommit(n); else setText(String(value)); };
  return <input className="input input--num" inputMode="decimal" aria-label={label} disabled={disabled} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />;
}

function Quantities({ project, plan, canManage }: TabProps) {
  const { updatePlan } = useSession();
  const [adding, setAdding] = useState(false);
  const patch = (id: string, f: 'target' | 'actual', n: number, item: string) =>
    updatePlan(project.id, (p) => ({ ...p, quantities: p.quantities.map((q) => (q.id === id ? { ...q, [f]: n } : q)) }), `${item}: ${f} set to ${formatNumber(n)}.`);
  return (
    <Card flush title="Quantities & footage targets" subtitle="Planned targets versus recorded actuals (entered manually)"
      action={canManage && <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setAdding(true)}>Add quantity</Button>}>
      {plan.quantities.length === 0 ? <p className="empty empty--pad">No quantity targets yet.</p> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Item</th><th>Unit</th><th>Target</th><th>Actual</th><th>Complete</th></tr></thead>
          <tbody>{plan.quantities.map((q) => (
            <tr key={q.id}>
              <td><strong>{q.item}</strong></td><td>{q.unit}</td>
              <td><NumberCell value={q.target} label={`${q.item} target`} disabled={!canManage} onCommit={(n) => patch(q.id, 'target', n, q.item)} /></td>
              <td><NumberCell value={q.actual} label={`${q.item} actual`} disabled={!canManage} onCommit={(n) => patch(q.id, 'actual', n, q.item)} /></td>
              <td className="progress-cell"><ProgressBar value={q.target ? (q.actual / q.target) * 100 : 0} label={`${q.item} complete`} /><span>{q.target ? Math.round((q.actual / q.target) * 100) : 0}%</span></td>
            </tr>))}</tbody>
        </table></div>
      )}
      {adding && <AddQuantity onClose={() => setAdding(false)} onAdd={(q) => { updatePlan(project.id, (p) => ({ ...p, quantities: [...p.quantities, q] }), `Quantity target “${q.item}” added.`); setAdding(false); }} />}
    </Card>
  );
}

function AddQuantity({ onClose, onAdd }: { onClose: () => void; onAdd: (q: { id: string; item: string; unit: string; target: number; actual: number }) => void }) {
  const [item, setItem] = useState(''); const [unit, setUnit] = useState('ft'); const [target, setTarget] = useState(''); const [err, setErr] = useState('');
  const save = () => { if (!item.trim() || !(Number(target) > 0)) { setErr('Enter an item and a target greater than zero.'); return; } onAdd({ id: uid('qt'), item: item.trim(), unit, target: Number(target), actual: 0 }); };
  return (
    <Modal title="Add quantity target" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Add</Button></>}>
      <div className="form__grid form__grid--one">
        <Field label="Item *" error={err}><input className="input" autoFocus placeholder="e.g. Trench footage" value={item} onChange={(e) => setItem(e.target.value)} /></Field>
        <Field label="Unit"><select className="select" value={unit} onChange={(e) => setUnit(e.target.value)}>{['ft', 'ea', 'mi', 'hrs'].map((u) => <option key={u}>{u}</option>)}</select></Field>
        <Field label="Target *"><input className="input" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

const SEV_ORDER = { high: 0, medium: 1, low: 2 };

function Risks({ project, plan, canManage }: TabProps) {
  const { updatePlan, data } = useSession();
  const [show, setShow] = useState<'open' | 'all'>('open');
  const [adding, setAdding] = useState(false);
  const rows = plan.risks.filter((r) => show === 'all' || r.status !== 'resolved').sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]);
  const setStatus = (r: Risk, status: Risk['status']) => updatePlan(project.id, (p) => ({ ...p, risks: p.risks.map((x) => (x.id === r.id ? { ...x, status } : x)) }), `Risk “${r.title}” marked ${status}.`);
  return (
    <Card title="Risks & issues" subtitle="Delays, missing information, utility conflicts, shortages and unresolved approvals"
      action={<div className="btn-row"><select className="select select--sm" value={show} onChange={(e) => setShow(e.target.value as 'open' | 'all')} aria-label="Show"><option value="open">Open only</option><option value="all">Include resolved</option></select>{canManage && <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setAdding(true)}>Log issue</Button>}</div>}>
      {rows.length === 0 ? <p className="empty">No {show === 'open' ? 'open ' : ''}risks or issues.</p> : (
        <ul className="list">
          {rows.map((r) => (
            <li key={r.id} className={`list__item${r.status === 'resolved' ? ' is-done' : ''}`}>
              <span className={`sev-dot sev-dot--${r.severity === 'high' ? 'critical' : r.severity === 'medium' ? 'warning' : 'info'}`} aria-hidden />
              <div className="list__grow"><strong>{r.title}</strong><span className="sub">{r.detail}</span><span className="sub">{r.kind}{r.owner ? ` · ${r.owner}` : ''}</span></div>
              <Badge tone={r.severity === 'high' ? 'danger' : r.severity === 'medium' ? 'warning' : 'neutral'}>{r.severity}</Badge>
              {canManage ? (
                <select className="select select--sm" aria-label={`Status of ${r.title}`} value={r.status} onChange={(e) => setStatus(r, e.target.value as Risk['status'])}>
                  <option value="open">Open</option><option value="mitigating">Mitigating</option><option value="resolved">Resolved</option>
                </select>
              ) : <Badge>{r.status}</Badge>}
            </li>
          ))}
        </ul>
      )}
      {adding && <AddRisk owners={data.staff.map((s) => s.name)} onClose={() => setAdding(false)} onAdd={(r) => { updatePlan(project.id, (p) => ({ ...p, risks: [r, ...p.risks] }), `Issue logged: ${r.title}.`); setAdding(false); }} />}
    </Card>
  );
}

function AddRisk({ onClose, onAdd, owners }: { onClose: () => void; onAdd: (r: Risk) => void; owners: string[] }) {
  const [kind, setKind] = useState<RiskKind>('Delay'); const [title, setTitle] = useState(''); const [detail, setDetail] = useState('');
  const [severity, setSeverity] = useState<Risk['severity']>('medium'); const [owner, setOwner] = useState(''); const [err, setErr] = useState('');
  const save = () => { if (!title.trim()) { setErr('Enter a short title.'); return; } onAdd({ id: uid('rk'), kind, title: title.trim(), detail: detail.trim(), severity, status: 'open', owner: owner || undefined, createdAt: new Date().toISOString() }); };
  return (
    <Modal title="Log a risk or issue" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Log issue</Button></>}>
      <div className="form__grid form__grid--one">
        <Field label="Type"><select className="select" value={kind} onChange={(e) => setKind(e.target.value as RiskKind)}>{RISK_KINDS.map((k) => <option key={k}>{k}</option>)}</select></Field>
        <Field label="Title *" error={err}><input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Details" hint="What is known, what is not, and what is needed."><textarea className="textarea" rows={3} value={detail} onChange={(e) => setDetail(e.target.value)} /></Field>
        <Field label="Severity"><select className="select" value={severity} onChange={(e) => setSeverity(e.target.value as Risk['severity'])}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></Field>
        <Field label="Owner"><select className="select" value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">Unassigned</option>{owners.map((o) => <option key={o}>{o}</option>)}</select></Field>
      </div>
    </Modal>
  );
}
