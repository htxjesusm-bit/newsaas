/**
 * Data operations center (Ractify platform administrators only; the server checks platform_admins on every call).
 * Sources discovered nationwide, their review and licensing, collection jobs, record matches between sources and
 * coverage gaps. Nothing here makes a record verified: approval only allows a public source to be collected and shown.
 */
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/features/billing/client';
import { Badge, type Tone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { TabBar } from '@/components/ui/TabBar';
import { formatNumber, timeAgo } from '@/core/format';
import { Connections, Land } from './LandCoverage';
import { Neighborhoods } from './Neighborhoods';
import { WaterSystems } from './WaterSystems';

type Dict = Record<string, number>;
interface Summary {
  summary: {
    sources: Dict; byState: Dict; byCategory: Dict; features: { total: number | null; removed: number | null; changedLast7d: number | null }; featuresByCategory: Dict; featuresByEvidence: Dict;
    jobs: { queued: number | null; running: number | null; failed24h: number | null; done24h: number | null; lastFinished: string | null }; matches: Dict | null;
  };
  gaps: { state: string; name: string; missing: string[] }[];
  recent: Job[]; failed: Job[]; statesSearched: number; statesTotal: number;
  worker: { scheduled: boolean; lastScheduleRun: string | null; termsPerState: number };
}
interface Job { id: number; kind: string; status: string; dedupe_key?: string; attempts?: number; error?: string | null; result?: Record<string, unknown> | null; payload?: Record<string, unknown>; created_by?: string | null; created_at?: string; finished_at?: string | null; run_after?: string }
interface Source {
  layer_id: string; kind: string; title: string | null; provider: string | null; url: string | null; category: string | null; geometry_type: string | null; data_format: string | null;
  review_status: string; license_status: string; status: string; states: string[]; record_count: number | null; harvested_records: number | null; last_harvest_at: string | null;
  last_edit: string | null; last_checked: string | null; completeness: string | null; discovered_via: string | null; crs: string | null; updated_at: string;
}
interface SourceDetail { source: Source & Record<string, unknown>; stored: number; removed: number; versions: number; jobs: Job[]; harvestBlockedBy: string | null }
interface Match { id: number; a_layer: string; a_id: string; b_layer: string; b_id: string; category: string; relation: string; distance_m: number | null; hausdorff_m: number | null; overlap_ratio: number | null; attr_agree: Dict; attr_conflict: Record<string, string[]>; newer_side: string | null; score: number | null; method: string; status: string; ai_note: string | null }

const ops = <T,>(body: Record<string, unknown>) => api<T>('/api/gis/public', { method: 'POST', body });
const REVIEW_TONE: Record<string, Tone> = { approved: 'success', pending: 'warning', rejected: 'neutral', disabled: 'danger' };
const HEALTH_TONE: Record<string, Tone> = { ok: 'success', degraded: 'warning', down: 'danger', unknown: 'neutral' };
const LICENSE: Record<string, string> = { unreviewed: 'Not reviewed', public_domain: 'Public domain', open_license: 'Open license', terms_of_use: 'Terms of use apply', restricted: 'Restricted' };
const RELATION: Record<string, string> = { same_asset_probable: 'Probably the same asset', partial_overlap: 'Partial overlap', parallel_nearby: 'Parallel, close', attribute_conflict: 'Same place, attributes disagree' };
const CATEGORIES = ['water', 'sewer', 'storm', 'gas', 'pipeline', 'electric', 'telecom', 'pole', 'handhole', 'utility'];
const n = (v: unknown) => formatNumber(Number(v ?? 0));
/** A count the database did not finish is unknown, not zero. */
const counted = (v: number | null) => (v === null ? 'unknown' : n(v));

export default function DataOps() {
  const [me, setMe] = useState<{ admin: boolean; setupNeeded?: string } | null>(null);
  const [tab, setTab] = useState('overview');
  useEffect(() => { ops<{ admin: boolean; setupNeeded?: string }>({ action: 'ops_me' }).then(setMe).catch((e) => setMe({ admin: false, setupNeeded: (e as Error).message })); }, []);
  if (!me) return <p className="empty" role="status">Checking access…</p>;
  if (!me.admin) return <Card title="Data operations"><p>Only Ractify platform administrators can open data operations.</p>{me.setupNeeded && <p className="notice">{me.setupNeeded}</p>}</Card>;
  return (
    <div className="stack">
      <header><h1>Data operations</h1><p className="sub">Nationwide public infrastructure sources: discovery, review, collection, matching and coverage. Published records are reference data, never field verification.</p></header>
      <TabBar label="Data operations" active={tab} onSelect={setTab} items={[{ id: 'overview', label: 'Overview' }, { id: 'sources', label: 'Sources' }, { id: 'jobs', label: 'Processing' }, { id: 'matches', label: 'Matches' }, { id: 'coverage', label: 'Coverage gaps' }, { id: 'systems', label: 'Water systems' }, { id: 'land', label: 'Land' }, { id: 'neighborhoods', label: 'Neighborhoods' }, { id: 'connections', label: 'Connections' }]} />
      {tab === 'overview' && <Overview />}
      {tab === 'sources' && <Sources />}
      {tab === 'jobs' && <Jobs />}
      {tab === 'matches' && <Matches />}
      {tab === 'coverage' && <Coverage />}
      {tab === 'systems' && <WaterSystems />}
      {tab === 'land' && <Land />}
      {tab === 'neighborhoods' && <Neighborhoods />}
      {tab === 'connections' && <Connections />}
    </div>
  );
}

function useSummary() {
  const [s, setS] = useState<Summary | null>(null); const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => { ops<Summary>({ action: 'ops_summary' }).then((x) => { setS(x); setErr(null); }).catch((e) => setErr((e as Error).message)); }, []);
  useEffect(load, [load]);
  return { s, err, load };
}

function Kpi({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: 'danger' | 'warning' | 'success' }) {
  return <div className={`kpi${tone ? ` kpi--${tone}` : ''}`}><span className="kpi__label">{label}</span><span className="kpi__value">{value}</span>{note && <span className="kpi__note">{note}</span>}</div>;
}

function Overview() {
  const { s, err, load } = useSummary();
  const [busy, setBusy] = useState<string | null>(null); const [msg, setMsg] = useState<string | null>(null);
  const run = async (what: string, extra: Record<string, unknown> = {}) => {
    setBusy(what); setMsg(null);
    try { const r = await ops<{ queued?: number; ran?: Record<string, unknown> }>({ action: 'ops_enqueue', what, ...extra }); setMsg(r.ran ? `Worker ran: ${JSON.stringify(r.ran)}` : `${r.queued ?? 0} job(s) queued.`); load(); }
    catch (e) { setMsg((e as Error).message); } finally { setBusy(null); }
  };
  if (err) return <p className="notice notice--warn" role="alert">{err}</p>;
  if (!s) return <p className="empty" role="status">Loading…</p>;
  const x = s.summary;
  const top = (d: Dict, k = 12) => Object.entries(d ?? {}).sort((a, b) => b[1] - a[1]).slice(0, k);
  return (
    <div className="stack">
      <section className="kpis" aria-label="Totals">
        <Kpi label="Discovered sources" value={n(x.sources.total)} note={`${n(x.sources.pending)} awaiting review · ${n(x.sources.rejected)} rejected`} />
        <Kpi label="Active sources" value={n(x.sources.active)} note={`${n(x.sources.approved)} approved · ${n(x.sources.down)} down`} tone={x.sources.down ? 'warning' : undefined} />
        <Kpi label="Stored records" value={x.features.total === null ? 'unknown' : `about ${n(x.features.total)}`} note={`${counted(x.features.changedLast7d)} changed in 7 days · ${counted(x.features.removed)} removed by publishers`} />
        <Kpi label="Failed jobs (24 h)" value={counted(x.jobs.failed24h)} note={`${counted(x.jobs.queued)} queued · ${counted(x.jobs.running)} running · ${counted(x.jobs.done24h)} done`} tone={x.jobs.failed24h ? 'danger' : 'success'} />
        <Kpi label="States searched" value={`${s.statesSearched} / ${s.statesTotal}`} note={`${s.worker.termsPerState} search terms per state`} />
        <Kpi label="Licenses to review" value={n(x.sources.licenseUnreviewed)} note={`${n(x.sources.licenseRestricted)} restricted`} tone={x.sources.licenseUnreviewed ? 'warning' : undefined} />
      </section>
      <Card title="Background worker" action={s.worker.lastScheduleRun ? <Badge tone="success" dot>Last run {timeAgo(s.worker.lastScheduleRun)}</Badge> : <Badge tone="warning" dot>Not run yet</Badge>}>
        <p className="sub">Runs every 10 minutes from the database scheduler and once a day from the hosting cron, without anyone signed in. Each run schedules due collections, sweeps two more states, checks source health daily and works the queue.</p>
        <div className="row-actions">
          <Button size="sm" disabled={!!busy} onClick={() => run('run_worker')}>{busy === 'run_worker' ? 'Running…' : 'Run worker now (50 s)'}</Button>
          <Button size="sm" disabled={!!busy} onClick={() => { if (window.confirm('Queue a discovery search in every state and territory, plus data.gov? This creates about 900 search jobs that run over the next hours.')) void run('discover_all'); }}>Discover nationwide</Button>
          <Button size="sm" disabled={!!busy} onClick={() => run('datagov')}>Search data.gov</Button>
          <Button size="sm" disabled={!!busy} onClick={() => run('probe')}>Check source health</Button>
        </div>
        {msg && <p className="notice" role="status">{msg}</p>}
      </Card>
      <div className="grid grid--two">
        <Card title="Sources by state">{top(x.byState, 20).length ? <BarList rows={top(x.byState, 20)} /> : <p className="empty">No states yet.</p>}</Card>
        <Card title="Sources by utility type">{top(x.byCategory).length ? <BarList rows={top(x.byCategory)} /> : <p className="empty">None yet.</p>}</Card>
        <Card title="Stored records by utility type (approximate)">{top(x.featuresByCategory).length ? <BarList rows={top(x.featuresByCategory)} /> : <p className="empty">Nothing collected yet.</p>}</Card>
        <Card title="Stored records by evidence (approximate)">{top(x.featuresByEvidence).length ? <BarList rows={top(x.featuresByEvidence).map(([k, v]) => [k.replace(/_/g, ' '), v])} /> : <p className="empty">Nothing collected yet.</p>}</Card>
      </div>
      <Card title="Failed jobs" flush>{s.failed.length ? <JobTable jobs={s.failed} onChanged={load} /> : <p className="empty">No failed jobs.</p>}</Card>
      <Card title="Recent activity" flush>{s.recent.length ? <JobTable jobs={s.recent} onChanged={load} /> : <p className="empty">No jobs have run yet.</p>}</Card>
    </div>
  );
}

function BarList({ rows }: { rows: [string, number][] }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <ul className="dops-bars">
      {rows.map(([k, v]) => <li key={k}><span className="dops-bars__k">{k}</span><span className="dops-bars__bar"><span style={{ width: `${(v / max) * 100}%` }} /></span><span className="dops-bars__v">{n(v)}</span></li>)}
    </ul>
  );
}

function jobLabel(j: Job) {
  const p = j.payload ?? {};
  if (j.kind === 'admin_action') return String(p.summary ?? 'Administrator action');
  if (j.kind === 'discover_state') return `Search ${p.state} for “${p.term}”`;
  if (j.kind === 'discover_datagov') return `Search data.gov for “${p.term}”`;
  if (j.kind === 'inspect_layer') return `Inspect ${String(p.title || p.url || '').slice(0, 80)}`;
  if (j.kind === 'harvest_layer') return `Collect ${p.layerId}`;
  if (j.kind === 'conflate_area') return p.layerId ? `Match records of ${p.layerId}` : `Match records in ${(p.bbox as number[] | undefined)?.map((v) => v.toFixed(2)).join(', ')}`;
  return j.kind.replace(/_/g, ' ');
}

function JobTable({ jobs, onChanged }: { jobs: Job[]; onChanged?: () => void }) {
  const retry = async (id: number) => { try { await ops({ action: 'ops_job_retry', id }); onChanged?.(); } catch (e) { window.alert((e as Error).message); } };
  return (
    <div className="table-wrap"><table className="table">
      <thead><tr><th>Job</th><th>Status</th><th>When</th><th>Result</th><th /></tr></thead>
      <tbody>{jobs.map((j) => (
        <tr key={j.id}>
          <td>{jobLabel(j)}</td>
          <td><Badge tone={j.status === 'done' ? 'success' : j.status === 'failed' ? 'danger' : j.status === 'running' ? 'info' : 'neutral'}>{j.status}{j.attempts ? ` · try ${j.attempts}` : ''}</Badge></td>
          <td>{j.finished_at ? timeAgo(j.finished_at) : j.run_after ? `due ${timeAgo(j.run_after)}` : j.created_at ? timeAgo(j.created_at) : ''}</td>
          <td className="dops-result">{j.error ? <span className="text-danger">{j.error}</span> : j.result ? JSON.stringify(j.result).slice(0, 220) : ''}</td>
          <td>{j.status === 'failed' && <Button size="sm" onClick={() => retry(j.id)}>Retry</Button>}</td>
        </tr>))}
      </tbody>
    </table></div>
  );
}

function Sources() {
  const [f, setF] = useState<Record<string, string>>({ review: 'pending' });
  const [page, setPage] = useState(0);
  const [res, setRes] = useState<{ sources: Source[]; total: number; pageSize: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(() => { ops<{ sources: Source[]; total: number; pageSize: number }>({ action: 'ops_sources', filter: f, page }).then((r) => { setRes(r); setErr(null); }).catch((e) => setErr((e as Error).message)); }, [f, page]);
  useEffect(load, [load]);
  const set = (k: string, v: string) => { setPage(0); setF((x) => ({ ...x, [k]: v })); };
  return (
    <div className="stack">
      <div className="toolbar">
        <input className="input toolbar__search" aria-label="Search sources" placeholder="Search title, publisher or address" value={f.q ?? ''} onChange={(e) => set('q', e.target.value)} />
        <select className="select select--sm" aria-label="Review" value={f.review ?? ''} onChange={(e) => set('review', e.target.value)}><option value="">All reviews</option><option value="pending">Awaiting review</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="disabled">Disabled</option></select>
        <select className="select select--sm" aria-label="Utility type" value={f.category ?? ''} onChange={(e) => set('category', e.target.value)}><option value="">All types</option>{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select>
        <input className="input" style={{ width: '5rem' }} aria-label="State" placeholder="State" maxLength={2} value={f.state ?? ''} onChange={(e) => set('state', e.target.value.toUpperCase())} />
        <select className="select select--sm" aria-label="License" value={f.license ?? ''} onChange={(e) => set('license', e.target.value)}><option value="">All licenses</option>{Object.entries(LICENSE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select className="select select--sm" aria-label="Health" value={f.health ?? ''} onChange={(e) => set('health', e.target.value)}><option value="">Any health</option><option value="ok">OK</option><option value="degraded">Degraded</option><option value="down">Down</option><option value="unknown">Not checked</option></select>
      </div>
      {err && <p className="notice notice--warn" role="alert">{err}</p>}
      {!res ? <p className="empty" role="status">Loading…</p> : !res.sources.length ? <p className="empty">No sources match. Discovery adds sources as it searches each state.</p> : (
        <Card flush title={`${n(res.total)} source${res.total === 1 ? '' : 's'}`}>
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Source</th><th>Type</th><th>States</th><th>Records</th><th>Review</th><th>License</th><th>Health</th><th>Collected</th></tr></thead>
            <tbody>{res.sources.map((s) => (
              <tr key={s.layer_id} className="row-link" onClick={() => setOpen(s.layer_id)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') setOpen(s.layer_id); }}>
                <td><strong>{s.title ?? s.layer_id}</strong><br /><span className="sub">{s.provider}{s.data_format ? ` · ${s.data_format}` : ''}{s.kind === 'registry' ? ' · curated' : ''}</span></td>
                <td>{s.category ?? 'unclassified'}{s.geometry_type ? ` (${s.geometry_type})` : ''}</td>
                <td>{(s.states ?? []).slice(0, 4).join(', ')}{(s.states ?? []).length > 4 ? ` +${s.states.length - 4}` : ''}</td>
                <td>{s.record_count != null ? n(s.record_count) : '—'}</td>
                <td><Badge tone={REVIEW_TONE[s.review_status] ?? 'neutral'}>{s.review_status}</Badge></td>
                <td>{LICENSE[s.license_status] ?? s.license_status}</td>
                <td><Badge tone={HEALTH_TONE[s.status] ?? 'neutral'} dot>{s.status}</Badge></td>
                <td>{s.last_harvest_at ? `${n(s.harvested_records)} · ${timeAgo(s.last_harvest_at)}` : '—'}</td>
              </tr>))}
            </tbody>
          </table></div>
          <div className="row-actions" style={{ padding: '0.75rem' }}>
            <Button size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
            <span className="sub">Page {page + 1} of {Math.max(1, Math.ceil(res.total / res.pageSize))}</span>
            <Button size="sm" disabled={(page + 1) * res.pageSize >= res.total} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        </Card>)}
      {open && <SourceDrawer id={open} onClose={() => setOpen(null)} onChanged={load} />}
    </div>
  );
}

function SourceDrawer({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const [d, setD] = useState<SourceDetail | null>(null); const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  const load = useCallback(() => { ops<SourceDetail>({ action: 'ops_source', layerId: id }).then(setD).catch((e) => setErr((e as Error).message)); }, [id]);
  useEffect(load, [load]);
  const update = async (patch: Record<string, unknown>) => {
    setBusy(true);
    try { await ops({ action: 'ops_source_update', layerId: id, ...patch, ...(note ? { note } : {}) }); setNote(''); load(); onChanged(); }
    catch (e) { window.alert((e as Error).message); } finally { setBusy(false); }
  };
  const queue = async (what: string) => { setBusy(true); try { const r = await ops<{ queued: number }>({ action: 'ops_enqueue', what, layerId: id }); window.alert(r.queued ? 'Queued.' : 'Already queued.'); load(); } catch (e) { window.alert((e as Error).message); } finally { setBusy(false); } };
  const s = d?.source;
  const insp = (s?.inspection ?? {}) as { reason?: string; fieldEvidence?: string[]; sample?: Dict | null; note?: string; suggested?: string; dataset?: string; inspected?: boolean };
  return (
    <div className="dops-drawer" role="dialog" aria-label="Source details">
      <div className="dops-drawer__head"><h2>{s?.title ?? id}</h2><Button size="sm" onClick={onClose}>Close</Button></div>
      {err && <p className="notice notice--warn">{err}</p>}
      {!s ? <p className="empty">Loading…</p> : (
        <div className="stack">
          <dl className="dops-dl">
            <dt>Publisher</dt><dd>{String(s.provider ?? '—')}</dd>
            <dt>Address</dt><dd>{s.url ? <a href={String(s.url)} target="_blank" rel="noreferrer noopener">{String(s.url)}</a> : '—'}</dd>
            <dt>Found through</dt><dd>{String(s.discovered_via ?? s.kind)}{insp.dataset ? <> · <a href={insp.dataset} target="_blank" rel="noreferrer noopener">dataset page</a></> : null}</dd>
            <dt>Utility type</dt><dd>{String(s.category ?? 'unclassified')} {s.geometry_type ? `(${String(s.geometry_type)})` : ''}</dd>
            <dt>Format</dt><dd>{String(s.data_format ?? '—')}</dd>
            <dt>Coordinate system</dt><dd>{String(s.crs ?? 'not stated')} (served and stored in WGS 84)</dd>
            <dt>Coverage</dt><dd>{(s.states ?? []).join(', ') || 'unknown'}{Array.isArray(s.extent) ? ` · ${(s.extent as number[]).map((v) => v.toFixed(3)).join(', ')}` : ''}</dd>
            <dt>Publisher's last edit</dt><dd>{s.last_edit ? String(s.last_edit).slice(0, 10) : 'not reported'}</dd>
            <dt>Records</dt><dd>{s.record_count != null ? n(s.record_count) : 'not reported'} at the publisher · {n(d.stored)} stored · {n(d.removed)} removed by publisher · {n(d.versions)} earlier versions kept</dd>
            <dt>Completeness</dt><dd>{String(s.completeness ?? '—')}</dd>
            <dt>Inspection</dt><dd>{insp.inspected === false ? insp.note : insp.reason ?? '—'}{insp.suggested ? ` Suggested: ${insp.suggested}.` : ''}{insp.fieldEvidence?.length ? ` Fields: ${insp.fieldEvidence.join(', ')}.` : ''}</dd>
            <dt>License / credit</dt><dd>{String(s.license ?? s.attribution ?? 'not stated by the publisher')}</dd>
            <dt>Authentication</dt><dd>{s.auth_required ? 'Required (not collected)' : 'Public'}</dd>
            <dt>Refresh</dt><dd>every {Number(s.refresh_hours ?? 168)} h{s.last_harvest_at ? `, last collected ${timeAgo(String(s.last_harvest_at))}` : ', not collected yet'}</dd>
            <dt>Review</dt><dd><Badge tone={REVIEW_TONE[String(s.review_status)] ?? 'neutral'}>{String(s.review_status)}</Badge> {s.review_note ? String(s.review_note) : ''}</dd>
          </dl>
          {d.harvestBlockedBy && s.review_status === 'approved' && <p className="notice">{d.harvestBlockedBy}</p>}
          <Card title="Review">
            <p className="sub">Approve only after checking that the layer really holds utility lines or structures (not service areas, availability or road lines), that its terms allow use, and who publishes it. Approval lets Ractify collect and show the records; it never makes them verified.</p>
            <div className="toolbar">
              <select className="select select--sm" aria-label="License status" value={String(s.license_status)} disabled={busy} onChange={(e) => update({ license_status: e.target.value })}>{Object.entries(LICENSE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              <select className="select select--sm" aria-label="Evidence class" value={String(s.evidence_class ?? '')} disabled={busy} onChange={(e) => e.target.value && update({ evidence_class: e.target.value })}>
                <option value="">Evidence: default</option><option value="official_record">Official documented record (published by the owner)</option><option value="unverified_observation">Unverified observation</option>
              </select>
              <select className="select select--sm" aria-label="Utility type" value={String(s.category ?? '')} disabled={busy} onChange={(e) => e.target.value && update({ category: e.target.value })}><option value="">Type…</option>{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select>
              <select className="select select--sm" aria-label="Refresh" value={String(s.refresh_hours ?? 168)} disabled={busy} onChange={(e) => update({ refresh_hours: Number(e.target.value) })}>{[24, 72, 168, 720, 2160].map((h) => <option key={h} value={h}>Refresh every {h < 168 ? `${h / 24} day(s)` : h === 168 ? 'week' : h === 720 ? 'month' : 'quarter'}</option>)}</select>
            </div>
            <textarea className="input" rows={2} placeholder="Review note (kept with the source)" value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="row-actions">
              <Button variant="primary" size="sm" disabled={busy || s.review_status === 'approved'} onClick={() => update({ review_status: 'approved' })}>Approve</Button>
              <Button size="sm" disabled={busy || s.review_status === 'rejected'} onClick={() => update({ review_status: 'rejected' })}>Reject</Button>
              <Button size="sm" disabled={busy || s.review_status === 'disabled'} onClick={() => update({ review_status: 'disabled' })}>Disable</Button>
              <Button size="sm" disabled={busy || s.review_status === 'pending'} onClick={() => update({ review_status: 'pending' })}>Back to pending</Button>
            </div>
            <div className="row-actions">
              {String(s.data_format ?? '').startsWith('arcgis') && <Button size="sm" disabled={busy} onClick={() => queue('inspect')}>Inspect again</Button>}
              <Button size="sm" disabled={busy || !!d.harvestBlockedBy} onClick={() => queue('harvest')}>Collect now</Button>
              <Button size="sm" disabled={busy || !d.stored} onClick={() => queue('conflate_layer')}>Match against other sources</Button>
            </div>
          </Card>
          <Card title="Processing history" flush>{d.jobs?.length ? <JobTable jobs={d.jobs} onChanged={load} /> : <p className="empty">No jobs for this source yet.</p>}</Card>
        </div>)}
    </div>
  );
}

function Jobs() {
  const [status, setStatus] = useState(''); const [page, setPage] = useState(0);
  const [res, setRes] = useState<{ jobs: Job[]; total: number; pageSize: number } | null>(null); const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => { ops<{ jobs: Job[]; total: number; pageSize: number }>({ action: 'ops_jobs', status, page }).then(setRes).catch((e) => setErr((e as Error).message)); }, [status, page]);
  useEffect(load, [load]);
  return (
    <div className="stack">
      <div className="toolbar">
        <select className="select select--sm" aria-label="Status" value={status} onChange={(e) => { setPage(0); setStatus(e.target.value); }}><option value="">All jobs</option><option value="queued">Queued</option><option value="running">Running</option><option value="done">Done</option><option value="failed">Failed</option></select>
        <Button size="sm" onClick={load}>Refresh</Button>
      </div>
      {err && <p className="notice notice--warn">{err}</p>}
      {!res ? <p className="empty">Loading…</p> : <Card flush title={`${n(res.total)} job${res.total === 1 ? '' : 's'}`}>
        {res.jobs.length ? <JobTable jobs={res.jobs} onChanged={load} /> : <p className="empty">No jobs.</p>}
        <div className="row-actions" style={{ padding: '0.75rem' }}>
          <Button size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
          <Button size="sm" disabled={(page + 1) * res.pageSize >= res.total} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      </Card>}
    </div>
  );
}

function Matches() {
  const [f, setF] = useState({ status: 'proposed', relation: '' }); const [page, setPage] = useState(0);
  const [res, setRes] = useState<{ matches: Match[]; total: number; pageSize: number } | null>(null); const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const load = useCallback(() => { ops<{ matches: Match[]; total: number; pageSize: number }>({ action: 'ops_matches', ...f, page }).then(setRes).catch((e) => setErr((e as Error).message)); }, [f, page]);
  useEffect(load, [load]);
  const act = async (id: number, body: Record<string, unknown>) => { setBusy(id); try { await ops({ ...body, id }); load(); } catch (e) { window.alert((e as Error).message); } finally { setBusy(null); } };
  const m1 = (v: number | null) => (v == null ? '—' : `${v.toFixed(1)} m`);
  return (
    <div className="stack">
      <p className="sub">Pairs of records from different sources that may be the same asset, found by position, shape and overlap, with size, material and owner compared. Source records are never changed or removed; confirming a match only links them. AI notes are advice and never confirm a match.</p>
      <div className="toolbar">
        <select className="select select--sm" aria-label="Status" value={f.status} onChange={(e) => { setPage(0); setF({ ...f, status: e.target.value }); }}><option value="">Any status</option><option value="proposed">Proposed</option><option value="confirmed">Confirmed</option><option value="rejected">Rejected</option></select>
        <select className="select select--sm" aria-label="Relation" value={f.relation} onChange={(e) => { setPage(0); setF({ ...f, relation: e.target.value }); }}><option value="">Any relation</option>{Object.entries(RELATION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      {err && <p className="notice notice--warn">{err}</p>}
      {!res ? <p className="empty">Loading…</p> : !res.matches.length ? <p className="empty">No matches. Matching runs after a source is collected.</p> : (
        <Card flush title={`${n(res.total)} match${res.total === 1 ? '' : 'es'}`}>
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Records</th><th>Relation</th><th>Distance / shape / overlap</th><th>Attributes</th><th>Status</th><th /></tr></thead>
            <tbody>{res.matches.map((m) => (
              <tr key={m.id}>
                <td><code>{m.a_layer}:{m.a_id}</code><br /><code>{m.b_layer}:{m.b_id}</code><br /><span className="sub">{m.category}{m.newer_side ? ` · ${m.newer_side === 'a' ? 'first' : 'second'} is newer` : ''}</span></td>
                <td>{RELATION[m.relation] ?? m.relation}</td>
                <td>{m1(m.distance_m)} · {m1(m.hausdorff_m)} · {m.overlap_ratio == null ? '—' : `${Math.round(m.overlap_ratio * 100)}%`}</td>
                <td>{Object.entries(m.attr_agree ?? {}).map(([k, v]) => <div key={k}>✓ {k}: {v}</div>)}{Object.entries(m.attr_conflict ?? {}).map(([k, v]) => <div key={k} className="text-danger">✗ {k}: {v.join(' vs ')}</div>)}{m.ai_note && <div className="sub">{m.ai_note}</div>}</td>
                <td><Badge tone={m.status === 'confirmed' ? 'success' : m.status === 'rejected' ? 'neutral' : 'warning'}>{m.status}{m.method === 'human' ? ' (person)' : ''}</Badge></td>
                <td><div className="row-actions">
                  <Button size="sm" disabled={busy === m.id || m.status === 'confirmed'} onClick={() => act(m.id, { action: 'ops_match_review', status: 'confirmed' })}>Confirm</Button>
                  <Button size="sm" disabled={busy === m.id || m.status === 'rejected'} onClick={() => act(m.id, { action: 'ops_match_review', status: 'rejected' })}>Reject</Button>
                  <Button size="sm" disabled={busy === m.id} onClick={() => act(m.id, { action: 'ops_match_ai' })}>{busy === m.id ? '…' : 'Ask AI'}</Button>
                </div></td>
              </tr>))}
            </tbody>
          </table></div>
          <div className="row-actions" style={{ padding: '0.75rem' }}>
            <Button size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
            <Button size="sm" disabled={(page + 1) * res.pageSize >= res.total} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        </Card>)}
    </div>
  );
}

interface Brief { total: number; all: number; some: number; none: number; allPop: number; nonePop: number; depth: number }
interface CoverArea { vsHouston: number | null; in2d: boolean; in3d: boolean; id: string; name: string; population: number; level: 'all' | 'some' | 'none'; records: number[]; missing: string[]; layers: number; depth: boolean; lastEdit: string | null; sources: string[] }
interface CoverReport {
  before?: { on: string; places: number[]; counties: number[]; kinds: number[] } | null; now?: { places: number[]; counties: number[]; kinds: number[] };
  countedOn: string; kinds: string[]; nation?: { counties: Brief; places: Brief }; states?: { state: string; name: string; vsHouston: number; records: number[]; in3d: number; counties: Brief; places: Brief; missing: string[] }[];
  benchmark: { name: string; population: number; records: number[]; standard: string[] }; vsHouston?: number;
  comparison?: { houston: CoverArea & { state: string }; largest: (CoverArea & { state: string })[]; below: [string, string, number, number, number, number][]; checked: number };
  state?: string; counties?: CoverArea[]; places?: CoverArea[];
}
/** Houston beside the 50 largest places, and every place of 25,000+ residents under half of Houston's standard. */
function HoustonComparison({ c, kinds }: { c: NonNullable<CoverReport['comparison']>; kinds: string[] }) {
  const [all, setAll] = useState(false);
  const rows = [c.houston, ...c.largest.filter((a) => a.id !== c.houston.id)];
  const below = all ? c.below : c.below.slice(0, 100);
  return <>
    <Card title="Why Houston showed more, and what changed">
      <p>Houston's water, sewer and storm networks were connected by hand, with the City's map service drawing each whole network as an image from metro scale (zoom 9), so the city looked full from far out. Elsewhere, the nationwide catalog's records appeared only from zoom 14 (a few blocks).</p>
      <p>Since 2026-12-18 every nationwide line layer whose publisher's map service can redraw it in Ractify's colors is drawn the same way from city scale (zoom 10), with the same outline and the same layer switches. Layers whose publisher limits drawing to street level, and hosted feature services (which cannot draw images), still appear from zoom 14. Records, details panels, filters, search and 3D are the same code for every place; only what each publisher has published differs.</p>
    </Card>
    <Card flush title={`Houston beside the ${c.largest.length} largest cities`}>
      <div className="table-wrap"><table className="table"><thead><tr><th>City</th><th>State</th><th>Residents</th><th>Compared with Houston</th><th>Kinds with records</th><th>Datasets</th><th>Records</th><th>2D</th><th>3D</th><th>Depth fields</th><th>Newest edit</th></tr></thead>
        <tbody>{rows.map((a) => <tr key={a.id}><td>{a.id === c.houston.id ? <strong>{a.name} (benchmark)</strong> : a.name}</td><td>{a.state}</td><td>{n(a.population)}</td><td>{pct(a.vsHouston)}</td><td>{a.records.filter((v) => v > 0).length} of {kinds.length}</td><td>{n(a.layers)}</td><td>{n(a.records.reduce((s, v) => s + v, 0))}</td><td>{a.in2d ? 'Yes' : 'No records'}</td><td>{a.in3d ? 'Yes' : a.in2d ? '2D only' : 'No records'}</td><td>{a.depth ? 'Yes' : 'No'}</td><td>{a.lastEdit ?? 'Not stated'}</td></tr>)}</tbody></table></div>
      <p className="sub">Records: the largest layer of each kind inside the city boundary. Compared with Houston: water, sewer and storm mains and structures per resident, against Houston's, capped at Houston's level. No record means none published or found, not that nothing is buried there.</p>
    </Card>
    <Card flush title={`Cities of 25,000+ residents under half of Houston's standard: ${n(c.below.length)} of ${n(c.checked)}`}>
      <div className="table-wrap"><table className="table"><thead><tr><th>City</th><th>State</th><th>Residents</th><th>Compared with Houston</th><th>Datasets</th><th>Standard kinds missing</th></tr></thead>
        <tbody>{below.map(([name, st, pop, vs, layers, miss]) => <tr key={`${st}:${name}`}><td>{name}</td><td>{st}</td><td>{n(pop)}</td><td>{pct(vs)}</td><td>{n(layers)}</td><td>{miss}</td></tr>)}</tbody></table></div>
      {c.below.length > 100 && <Button size="sm" onClick={() => setAll(!all)}>{all ? 'Show the 100 largest' : `Show all ${n(c.below.length)}`}</Button>}
    </Card>
  </>;
}
const LEVEL: Record<CoverArea['level'], [string, Tone]> = { all: ['Water, sewer and storm mains', 'success'], some: ['Some records', 'warning'], none: ['No public records found', 'neutral'] };
const AREAS_SHOWN = 100;
const pct = (x: number | null) => (x === null ? 'No residents' : `${Math.round(x * 100)}%`);

/** Public records found by state, county and city, counted inside the Census boundary of each. */
function Coverage() {
  const [state, setState] = useState('');
  const [by, setBy] = useState<'counties' | 'places'>('counties');
  const [only, setOnly] = useState('');
  const [q, setQ] = useState('');
  const [res, setRes] = useState<CoverReport | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { let on = true; setRes(null); setErr(''); ops<CoverReport>({ action: 'ops_coverage', state }).then((r) => on && setRes(r)).catch((e) => on && setErr((e as Error).message)); return () => { on = false; }; }, [state]);
  const hit = (name: string) => !q || name.toLowerCase().includes(q.toLowerCase());
  const areas = (res?.[by] ?? []).filter((a) => hit(a.name) && (!only || a.level === only));
  if (err) return <p className="notice notice--warn">{err}</p>;
  if (!res) return <p className="empty" role="status">Loading…</p>;
  return (
    <div className="stack">
      <p className="sub">Utility records that public agencies and utility companies publish, counted inside each Census boundary on {res.countedOn}. “No public records found” does not mean nothing is buried there: ask the city or utility for its GIS data under the state’s public records law, and always call 811. No source states how much of its network is mapped, so a count is not a percentage of completeness. Counts too small for the number of residents (a neighbor’s pipe crossing the city limit, for example) are listed as missing.</p>
      {res.nation && <p>{n(res.nation.places.all)} of {n(res.nation.places.total)} places ({res.nation.places.allPop}% of their residents) have water, sewer and storm mains. {n(res.nation.places.none)} places ({res.nation.places.nonePop}% of their residents) have no public record. Of {n(res.nation.counties.total)} counties, {n(res.nation.counties.none)} have none.</p>}
      <Card title={`Benchmark: ${res.benchmark.name}`}>
        <p>Houston publishes {res.benchmark.standard.join(', ').toLowerCase()} as full networks ({n(res.benchmark.records[0])} water main records for {n(res.benchmark.population)} residents). Its electric, gas, fiber and telecom companies publish no lines, so Houston itself has none of those on the map. Every area below is compared with Houston kind by kind, in its own records per resident (100% means as dense as Houston or denser); Houston's records are never copied anywhere.</p>
        {res.vsHouston !== undefined && <p>All cities, towns and CDPs together, weighted by residents: <strong>{pct(res.vsHouston)}</strong> of Houston's standard.</p>}
        <p className="sub">2D: the area has any record, which the map draws flat. 3D: it has underground water, sewer, storm, gas, fiber or conduit lines, which the 3D view draws as pipes at their recorded or estimated depth. Electric and telecom lines appear in 3D only where a record says underground.</p>
      </Card>
      {res.comparison && <HoustonComparison c={res.comparison} kinds={res.kinds} />}
      {res.now && <Card flush title={res.before ? `Cities and towns with each kind of record, and the change since ${res.before.on}` : 'Cities and towns with each kind of record'}>
        <div className="table-wrap"><table className="table"><thead><tr><th>Kind</th><th>Places</th>{res.before && <th>Change</th>}</tr></thead>
          <tbody>{[...res.kinds.map((k, i) => [k, res.now!.kinds[i], res.before?.kinds[i]] as const), ['Places with no public record', res.now.places[2], res.before?.places[2]] as const].map(([k, v, was]) => <tr key={k}>
            <td>{k}</td><td>{n(v)}</td>{res.before && <td>{was === undefined ? 'Not counted before' : v === was ? 'No change' : `${v > was ? '+' : '−'}${n(Math.abs(v - was))}`}</td>}</tr>)}</tbody></table></div>
      </Card>}
      <div className="toolbar">
        <input className="input toolbar__search" placeholder={state ? 'Filter by name' : 'Filter states'} aria-label={state ? 'Filter by name' : 'Filter states'} value={q} onChange={(e) => setQ(e.target.value)} />
        {state && <>
          <select className="input" aria-label="Areas" value={by} onChange={(e) => setBy(e.target.value as 'counties' | 'places')}><option value="counties">Counties</option><option value="places">Cities, towns, villages and CDPs</option></select>
          <select className="input" aria-label="Coverage" value={only} onChange={(e) => setOnly(e.target.value)}><option value="">All coverage</option>{Object.entries(LEVEL).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}</select>
          <Button size="sm" onClick={() => { setState(''); setQ(''); setOnly(''); }}>All states</Button>
        </>}
      </div>
      {res.states && <Card flush title="States, most city residents without records first">
        <div className="table-wrap"><table className="table">
          <thead><tr><th>State</th><th>Compared with Houston</th><th>Records (largest layer per kind, all counties)</th><th>Counties drawn in 3D</th><th>Cities with all mains</th><th>Cities with some</th><th>Cities with none</th><th>Counties with none</th><th>Counties with depth fields</th><th>Missing in the whole state</th></tr></thead>
          <tbody>{res.states.filter((s) => hit(`${s.state} ${s.name}`)).map((s) => <tr key={s.state}>
            <td><Button size="sm" onClick={() => { setState(s.state); setQ(''); }}>{s.name}</Button></td><td>{pct(s.vsHouston)}</td><td>{n(s.records.reduce((a, b) => a + b, 0))}</td><td>{n(s.in3d)} of {n(s.counties.total)}</td><td>{n(s.places.all)}</td><td>{n(s.places.some)}</td><td>{n(s.places.none)} ({s.places.nonePop}% of residents)</td>
            <td>{n(s.counties.none)} of {n(s.counties.total)}</td><td>{n(s.counties.depth)}</td><td>{s.missing.join(', ') || 'Nothing'}</td></tr>)}</tbody>
        </table></div>
      </Card>}
      {state && <Card flush title={`${n(areas.length)} ${by === 'counties' ? 'counties' : 'cities and towns'} in ${state}, largest first`}>
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Name</th><th>Residents</th><th>Coverage</th><th>Compared with Houston</th><th>2D</th><th>3D</th>{res.kinds.map((k) => <th key={k}>{k}</th>)}<th>Depth fields</th><th>Newest edit</th>{by === 'counties' && <th>Publishers</th>}</tr></thead>
          <tbody>{areas.slice(0, AREAS_SHOWN).map((a) => <tr key={a.id}>
            <td>{a.name}</td><td>{n(a.population)}</td><td><Badge tone={LEVEL[a.level][1]}>{LEVEL[a.level][0]}</Badge></td><td>{pct(a.vsHouston)}</td><td>{a.in2d ? 'Yes' : 'No records'}</td><td>{a.in3d ? 'Yes' : a.in2d ? '2D only' : 'No records'}</td>{a.records.map((r, i) => <td key={res.kinds[i]}>{r ? n(r) : 'None found'}</td>)}
            <td>{a.depth ? 'Yes' : 'No'}</td><td>{a.lastEdit ?? (a.layers ? 'Not stated' : '')}</td>{by === 'counties' && <td>{a.sources.join(', ')}</td>}</tr>)}</tbody>
        </table></div>
        {areas.length > AREAS_SHOWN && <p className="sub" style={{ padding: '0.75rem' }}>The {AREAS_SHOWN} largest are shown. Filter by name to find others.</p>}
      </Card>}
    </div>
  );
}
