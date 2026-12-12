import { StoredImage } from '@/core/files/storage';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useSession } from '@/core/company/SessionProvider';
import { useOpsActions } from '@/core/ops/actions';
import { EMPTY_PRODUCTION, PRODUCTION_FIELDS, type DailyReport, type Production } from '@/core/ops/types';
import { todayIso } from '@/core/format';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { PhotoPicker } from '@/features/fiber/shared';
import { num } from './shared';

const WEATHER = ['Clear', 'Partly cloudy', 'Overcast', 'Light rain', 'Heavy rain', 'Windy', 'Hot (over 95°F)', 'Cold (under 32°F)', 'Fog / low visibility'];
type Form = Omit<DailyReport, 'id' | 'companyId' | 'history' | 'author' | 'status' | 'review'>;

/** New report (draft autosaved to this device) or edit of a draft / returned report. */
export function ReportForm() {
  const { id } = useParams();
  const { data: d, company } = useSession();
  const act = useOpsActions(); const nav = useNavigate(); const [sp] = useSearchParams();
  const existing = id ? d.ops.reports.find((r) => r.id === id) : undefined;
  const draftKey = `app.draft.report.${company.id}`;
  const wo = d.ops.workOrders.find((w) => w.id === sp.get('wo'));
  const crewId = wo?.crewId ?? sp.get('crew') ?? undefined;
  const crew = d.crews.find((c) => c.id === crewId);

  const initial = (): Form => {
    if (existing) { const { id: _i, companyId: _c, history: _h, author: _a, status: _s, review: _r, ...rest } = existing; return rest; }
    try { const saved = localStorage.getItem(draftKey); if (saved && !wo && !crewId) return JSON.parse(saved) as Form; } catch { /* ignore */ }
    return { projectId: wo?.projectId ?? crew?.projectId ?? d.projects.find((p) => p.stage === 'in_progress')?.id ?? d.projects[0]?.id ?? '', workOrderId: wo?.id, crewId, date: todayIso(), weather: 'Clear', crewMembers: crew ? `${crew.lead} (foreman), ${crew.headcount - 1} crew` : '', locations: wo?.location ?? '', completed: '', production: { ...EMPTY_PRODUCTION }, materials: '', delays: '', obstacles: '', safety: '', notes: '', photos: [] };
  };
  const [f, setF] = useState<Form>(initial);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [restored] = useState(() => !existing && !wo && !crewId && !!localStorage.getItem(draftKey));
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } if (!existing) { const { photos: _p, ...rest } = f; localStorage.setItem(draftKey, JSON.stringify({ ...rest, photos: [] })); } }, [f, existing, draftKey]);

  if (existing && (existing.status === 'approved' || existing.status === 'submitted')) return <Card title="Report locked"><p className="empty">Submitted and approved reports cannot be edited. A reviewer can return it for correction. <Link className="link" to={`/operations/reports/${existing.id}`}>Back to report</Link></p></Card>;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((o) => ({ ...o, [k]: v }));
  const projWos = d.ops.workOrders.filter((w) => w.projectId === f.projectId);
  const validate = () => {
    const e: Record<string, string> = {};
    if (!f.projectId) e.projectId = 'Choose a project.';
    if (!f.completed.trim()) e.completed = 'Describe the work completed.';
    if (!f.locations.trim()) e.locations = 'Enter the work location(s).';
    if (!f.crewMembers.trim()) e.crewMembers = 'List the crew members on site.';
    if (f.date > todayIso()) e.date = 'The report date cannot be in the future.';
    setErrs(e); return Object.keys(e).length === 0;
  };
  const save = (submit: boolean) => {
    if (submit && !validate()) return;
    const rid = act.saveReport({ ...f, id: existing?.id });
    if (submit) act.submitReport(rid);
    if (!existing) localStorage.removeItem(draftKey);
    nav(`/operations/reports/${rid}`);
  };
  return (
    <div className="stack">
      <header className="page-head"><p className="eyebrow"><Link className="link" to="/operations/reports">Daily reports</Link> / {existing ? 'Edit' : 'New'}</p><h1>{existing ? 'Edit daily report' : 'New daily report'}</h1>
        {existing?.status === 'returned' && existing.review && <p className="notice notice--warn" role="alert"><strong>Returned by {existing.review.by}:</strong> {existing.review.comment}</p>}
        {restored && <p className="notice" role="status">Restored your unsaved draft from this device. Drafts are stored only in this browser.</p>}
      </header>
      <Card title="Report details">
        <div className="form__grid">
          <Field label="Project *" error={errs.projectId}><select className="select" value={f.projectId} onChange={(e) => setF((o) => ({ ...o, projectId: e.target.value, workOrderId: undefined }))}>{d.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field label="Work order"><select className="select" value={f.workOrderId ?? ''} onChange={(e) => { const w = d.ops.workOrders.find((x) => x.id === e.target.value); setF((o) => ({ ...o, workOrderId: w?.id, crewId: w?.crewId ?? o.crewId, locations: o.locations || w?.location || '' })); }}><option value="">Not linked</option>{projWos.map((w) => <option key={w.id} value={w.id}>{w.code} {w.title}</option>)}</select></Field>
          <Field label="Date *" error={errs.date}><input className="input" type="date" max={todayIso()} value={f.date} onChange={(e) => set('date', e.target.value)} /></Field>
          <Field label="Crew"><select className="select" value={f.crewId ?? ''} onChange={(e) => set('crewId', e.target.value || undefined)}><option value="">Not specified</option>{d.crews.map((c) => <option key={c.id} value={c.id}>{c.crew}</option>)}</select></Field>
          <Field label="Weather"><select className="select" value={f.weather} onChange={(e) => set('weather', e.target.value)}>{[...new Set([f.weather, ...WEATHER])].map((w) => <option key={w}>{w}</option>)}</select></Field>
          <Field label="Work locations *" error={errs.locations}><input className="input" value={f.locations} onChange={(e) => set('locations', e.target.value)} /></Field>
          <Field label="Crew members on site *" error={errs.crewMembers} wide><input className="input" value={f.crewMembers} onChange={(e) => set('crewMembers', e.target.value)} /></Field>
          <Field label="Work completed *" error={errs.completed} wide><textarea className="textarea" rows={3} value={f.completed} onChange={(e) => set('completed', e.target.value)} /></Field>
        </div>
      </Card>
      <Card title="Production quantities" subtitle="Enter 0 or leave blank for items not worked today">
        <div className="form__grid">{PRODUCTION_FIELDS.map((p) => (
          <Field key={p.key} label={`${p.label} (${p.unit})`}><input className="input" inputMode="decimal" value={f.production[p.key] || ''} onChange={(e) => set('production', { ...f.production, [p.key]: num(e.target.value) } as Production)} /></Field>
        ))}</div>
      </Card>
      <Card title="Conditions and observations">
        <div className="form__grid">
          <Field label="Materials used" wide><textarea className="textarea" rows={2} value={f.materials} onChange={(e) => set('materials', e.target.value)} /></Field>
          <Field label="Delays"><textarea className="textarea" rows={2} value={f.delays} onChange={(e) => set('delays', e.target.value)} /></Field>
          <Field label="Obstacles"><textarea className="textarea" rows={2} value={f.obstacles} onChange={(e) => set('obstacles', e.target.value)} /></Field>
          <Field label="Safety observations"><textarea className="textarea" rows={2} value={f.safety} onChange={(e) => set('safety', e.target.value)} /></Field>
          <Field label="Notes"><textarea className="textarea" rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
        </div>
        <div className="toolbar"><PhotoPicker folder="reports" onPick={(u) => set('photos', [...f.photos, ...u])} /><span className="sub">{f.photos.length} photo(s). Photos upload when you add them and need a connection.</span></div>
        {f.photos.length > 0 && <div className="fb-photos">{f.photos.map((u) => <StoredImage key={u} src={u} alt="Report photo" />)}</div>}
      </Card>
      <div className="toolbar toolbar--sticky">
        <Button onClick={() => save(false)}>Save draft</Button>
        <Button variant="primary" onClick={() => save(true)}>{existing?.status === 'returned' ? 'Resubmit for review' : 'Submit for review'}</Button>
        <Button variant="ghost" onClick={() => nav(-1)}>Cancel</Button>
      </div>
    </div>
  );
}
