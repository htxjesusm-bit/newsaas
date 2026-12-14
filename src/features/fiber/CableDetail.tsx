import { useCrumbTitle } from '@/layout/Crumbs';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useSession } from '@/core/company/SessionProvider';
import { useFiberActions } from '@/core/fiber/actions';
import { COLOR_NOTE, STRAND_STATE, capacity, nodeById, strandLabel, strandViews } from '@/core/fiber/logic';
import type { Cable, StrandState } from '@/core/fiber/types';
import { formatDate } from '@/core/format';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { TabBar } from '@/components/ui/TabBar';
import { CABLE_STATUS, CableStatusBadge, ColorKey, MapLink, RecordBadge, Swatch, TubeSwatch } from './shared';
import { AddEntryModal, Timeline, VerifyModal } from './RecordParts';
import { CapacityBar } from './CapacityTab';

const TABS = ['overview', 'strands', 'splices', 'tests', 'history'] as const;
type Tab = (typeof TABS)[number];
const LABEL: Record<Tab, string> = { overview: 'Overview', strands: 'Strands', splices: 'Splices', tests: 'Tests', history: 'Records & notes' };

export function CableDetail() {
  const { id = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const { data, can } = useSession();
  const act = useFiberActions();
  const [verify, setVerify] = useState(false); const [note, setNote] = useState(false);
  const f = data.fiber;
  const cable = f.cables.find((c) => c.id === id);
  useCrumbTitle(cable?.name);
  if (!cable) return <Card title="Cable not found">This cable isn’t in the current company’s records. <Link className="link" to="/fiber">Back to inventory</Link></Card>;
  const tab = (TABS as readonly string[]).includes(sp.get('tab') ?? '') ? (sp.get('tab') as Tab) : 'overview';
  const manage = can('projects.manage');
  const project = data.projects.find((p) => p.id === cable.projectId);
  const origin = nodeById(f, cable.originNodeId); const dest = nodeById(f, cable.destNodeId);
  const splices = f.splices.filter((s) => s.a.cableId === cable.id || ('cableId' in s.b && s.b.cableId === cable.id));
  const tests = f.tests.filter((t) => t.cableId === cable.id);
  const cap = capacity(f, cable);
  const items = TABS.map((t) => ({ id: t, label: LABEL[t], count: t === 'splices' ? splices.length : t === 'tests' ? tests.length : undefined }));
  const names = [cable.gisName, origin?.gisName, dest?.gisName].filter((x): x is string => !!x);

  return (
    <div className="stack">
      <header className="page-head">
        <p className="eyebrow"><Link className="link" to="/fiber">Fiber inventory</Link> / {cable.fiberCount}-fiber</p>
        <div className="project-head__row"><h1>{cable.name}</h1><div className="project-head__status"><CableStatusBadge s={cable.status} /><RecordBadge r={cable.record} />
          {manage && <select className="select" aria-label="Change cable status" value={cable.status} onChange={(e) => act.setCableStatus(cable.id, e.target.value as Cable['status'])}>{Object.entries(CABLE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>}</div></div>
        <p className="project-meta"><span>{cable.manufacturer} {cable.model}</span><span>{cable.placement}</span>{project && <span><Link className="link" to={`/projects/${project.id}`}>{project.name}</Link></span>}</p>
      </header>
      <TabBar items={items} active={tab} label="Cable sections" onSelect={(t) => setSp(t === 'overview' ? {} : { tab: t })} />

      {tab === 'overview' && (
        <div className="fb-two">
          <Card title="Route & connections" action={<MapLink project={cable.projectId} names={names}>Show on map</MapLink>}>
            <dl className="facts">
              <div><dt>Origin</dt><dd>{origin ? <Link className="link" to={`/fiber/closures/${origin.id}`}>{origin.name}</Link> : cable.originNote ?? 'Not documented'}</dd></div>
              <div><dt>Destination</dt><dd>{dest ? <Link className="link" to={`/fiber/closures/${dest.id}`}>{dest.name}</Link> : cable.destNote ?? 'Not documented'}</dd></div>
              <div><dt>Length</dt><dd>{cable.lengthFt ? `${cable.lengthFt.toLocaleString()} ft` : 'Not recorded'}</dd></div>
              <div><dt>Mapped route</dt><dd>{cable.gisName ? <>{cable.gisName} <span className="sub">(Mapping section)</span></> : 'Not on the map yet'}</dd></div>
              <div><dt>Owner</dt><dd>{cable.owner}</dd></div>
              <div><dt>Project</dt><dd>{project ? <Link className="link" to={`/projects/${project.id}`}>{project.name}</Link> : 'None'}</dd></div>
            </dl>
            <div className="fb-recordnote"><RecordBadge r={cable.record} /> <span>{cable.recordNote}</span>{manage && <Button size="sm" onClick={() => setVerify(true)}>Update record status</Button>}</div>
          </Card>
          <Card title="Specifications" subtitle="From the datasheet or reel tag">
            <dl className="facts">{[['Fiber count', String(cable.fiberCount)], ['Cable type', cable.cableType], ...Object.entries(cable.specs)].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          </Card>
          <Card title="Capacity (recorded data only)"><CapacityBar cap={cap} /><p className="sub">Strands with no record are shown as “Not recorded”, never assumed available.</p></Card>
          <Card title="Installation records" action={manage && <Button size="sm" onClick={() => setNote(true)}>Add record</Button>}><Timeline entries={cable.installRecords.slice(0, 4)} /></Card>
        </div>
      )}
      {tab === 'strands' && <Strands cable={cable} focus={Number(sp.get('strand')) || undefined} manage={manage} />}
      {tab === 'splices' && (
        <Card title="Splice records involving this cable" flush>
          {splices.length === 0 ? <p className="empty">No splices are recorded for this cable.</p> : (
            <div className="table-wrap"><table className="table"><thead><tr><th>Location</th><th>This cable</th><th>Connected to</th><th>Loss (reported)</th><th>Record</th><th>Date</th></tr></thead><tbody>
              {splices.map((s) => {
                const mine = s.a.cableId === cable.id ? s.a : (s.b as { cableId: string; strand: number });
                const other = s.a.cableId === cable.id ? s.b : s.a;
                const oc = 'cableId' in other ? f.cables.find((c) => c.id === other.cableId) : undefined;
                return <tr key={s.id}><td><Link className="link" to={`/fiber/closures/${s.nodeId}?tab=splices`}>{nodeById(f, s.nodeId)?.name}</Link></td><td><Swatch n={mine.strand} /> Strand {mine.strand}</td>
                  <td>{'cableId' in other ? <>{oc?.name} strand {other.strand}</> : other.termination}</td><td>{s.lossDb !== undefined ? `${s.lossDb.toFixed(2)} dB` : '—'}</td><td><RecordBadge r={s.record} /></td><td>{formatDate(s.date)}</td></tr>;
              })}
            </tbody></table></div>
          )}
        </Card>
      )}
      {tab === 'tests' && (
        <Card title="Test records" action={<Button size="sm" onClick={() => nav('/fiber/testing')}>Open testing</Button>}>
          {tests.length === 0 ? <p className="empty">No tests recorded for this cable.</p> : <ul className="list">{tests.map((t) => <li key={t.id} className="list__item"><div className="list__grow"><strong>{t.type}</strong> · strands {t.strands}<span className="sub">{formatDate(t.date)} · {t.technician}</span></div><Badge tone={t.review === 'reviewed' ? 'success' : 'warning'}>{t.review === 'reviewed' ? 'Reviewed' : 'Not reviewed'}</Badge></li>)}</ul>}
        </Card>
      )}
      {tab === 'history' && <Card title="Records, revisions & field notes" action={manage && <Button size="sm" variant="primary" onClick={() => setNote(true)}>Add entry</Button>}><Timeline entries={cable.installRecords} /></Card>}
      {verify && <VerifyModal target="cable" id={cable.id} name={cable.name} current={cable.record} onClose={() => setVerify(false)} />}
      {note && <AddEntryModal target="cable" id={cable.id} onClose={() => setNote(false)} />}
    </div>
  );
}

function Strands({ cable, focus, manage }: { cable: Cable; focus?: number; manage: boolean }) {
  const { data } = useSession();
  const act = useFiberActions();
  const [filter, setFilter] = useState<'all' | StrandState | 'unrecorded'>('all');
  const [edit, setEdit] = useState<number | null>(null);
  const views = strandViews(data.fiber, cable);
  const rows = views.filter((v) => filter === 'all' || v.state === filter);
  const cur = edit ? views.find((v) => v.strand === edit) : undefined;
  const [state, setState] = useState<StrandState>('available'); const [assign, setAssign] = useState(''); const [snote, setSnote] = useState('');
  const open = (n: number) => { const v = views[n - 1]; setState(v.state === 'unrecorded' ? 'available' : v.state); setAssign(v.assignment ?? ''); setSnote(''); setEdit(n); };
  const tubes = Math.ceil(cable.fiberCount / 12);
  return (
    <Card title="Fiber strands" subtitle={`${cable.fiberCount} fibers in ${tubes} tube${tubes > 1 ? 's' : ''}. ${COLOR_NOTE}`}
      action={<select className="select select--sm" aria-label="Filter strands" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}><option value="all">All strands</option>{Object.entries(STRAND_STATE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>}>
      <ColorKey />
      <div className="table-wrap fb-strands"><table className="table"><thead><tr><th>#</th><th>Tube / fiber color</th><th>State</th><th>Assignment</th><th>Source</th><th>Connection</th><th /></tr></thead><tbody>
        {rows.map((v) => (
          <tr key={v.strand} className={v.strand === focus ? 'is-focus' : ''}>
            <td><strong>{v.strand}</strong></td><td><TubeSwatch n={v.strand} /> <Swatch n={v.strand} /> {strandLabel(v.strand).split('· ')[1]}</td>
            <td><Badge tone={STRAND_STATE[v.state].tone}>{STRAND_STATE[v.state].label}</Badge></td>
            <td>{v.assignment ?? <span className="sub">—</span>}</td><td className="sub">{v.source}</td>
            <td>{v.spliced ? <Link className="link" to={`/fiber/trace?cable=${cable.id}&strand=${v.strand}`}>Trace</Link> : <span className="sub">No splice recorded</span>}</td>
            <td>{manage && <Button size="sm" variant="ghost" onClick={() => open(v.strand)} aria-label={`Edit strand ${v.strand}`}>Edit</Button>}</td>
          </tr>
        ))}
      </tbody></table></div>
      {rows.length === 0 && <p className="empty">No strands in this state.</p>}
      {edit && cur && (
        <Modal title={`${cable.name} strand ${edit}`} onClose={() => setEdit(null)} footer={<>
          {cur.state !== 'unrecorded' && <Button variant="ghost" onClick={() => { act.clearStrand(cable.id, edit); setEdit(null); }}>Clear record</Button>}
          <Button onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" onClick={() => { act.setStrand(cable.id, edit, state, assign.trim(), snote.trim()); setEdit(null); }}>Save</Button></>}>
          <div className="form__grid form__grid--one">
            <p className="note">{strandLabel(edit)}</p>
            <Field label="State"><select className="select" value={state} onChange={(e) => setState(e.target.value as StrandState)}>{(['available', 'used', 'reserved', 'damaged'] as const).map((s) => <option key={s} value={s}>{STRAND_STATE[s].label}</option>)}</select></Field>
            <Field label="Assignment (customer, circuit or purpose)"><input className="input" value={assign} onChange={(e) => setAssign(e.target.value)} /></Field>
            <Field label="Note"><textarea className="textarea" rows={2} value={snote} onChange={(e) => setSnote(e.target.value)} /></Field>
          </div>
        </Modal>
      )}
    </Card>
  );
}
