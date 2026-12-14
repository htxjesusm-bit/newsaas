import { useCrumbTitle } from '@/layout/Crumbs';
import { FileLink, StoredImage } from '@/core/files/storage';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useSession } from '@/core/company/SessionProvider';
import { useFiberActions } from '@/core/fiber/actions';
import { cableById } from '@/core/fiber/logic';
import type { Cable, NetNode, Splice } from '@/core/fiber/types';
import { formatDate } from '@/core/format';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { TabBar } from '@/components/ui/TabBar';
import { Badge } from '@/components/ui/Badge';
import { MapLink, NODE_KIND, NODE_STATUS, RecordBadge, Swatch } from './shared';
import { AddEntryModal, Timeline, VerifyModal } from './RecordParts';
import { SpliceDiagram } from './SpliceDiagram';

const TABS = ['overview', 'diagram', 'splices', 'photos', 'history'] as const;
type Tab = (typeof TABS)[number];
const LABEL: Record<Tab, string> = { overview: 'Overview', diagram: 'Splice diagram', splices: 'Splice records', photos: 'Photos', history: 'Maintenance & history' };
const isStrand = (b: Splice['b']): b is { cableId: string; strand: number } => 'cableId' in b;

export function ClosureDetail() {
  const { id = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const { data, can } = useSession();
  const act = useFiberActions();
  const [verify, setVerify] = useState(false); const [note, setNote] = useState(false); const [adding, setAdding] = useState(false);
  const f = data.fiber;
  const node = f.nodes.find((n) => n.id === id);
  useCrumbTitle(node?.name);
  if (!node) return <Card title="Not found">This closure isn’t in the current company’s records. <Link className="link" to="/fiber/closures">Back</Link></Card>;
  const tab = (TABS as readonly string[]).includes(sp.get('tab') ?? '') ? (sp.get('tab') as Tab) : 'overview';
  const manage = can('projects.manage');
  const cables = f.cables.filter((c) => c.originNodeId === node.id || c.destNodeId === node.id);
  const splices = f.splices.filter((s) => s.nodeId === node.id);
  const project = data.projects.find((p) => p.id === node.projectId);
  const tests = f.tests.filter((t) => t.nodeId === node.id);
  const items = TABS.map((t) => ({ id: t, label: LABEL[t], count: t === 'splices' ? splices.length : t === 'photos' ? node.photos.length : undefined }));

  return (
    <div className="stack">
      <header className="page-head">
        <p className="eyebrow"><Link className="link" to="/fiber/closures">Closures &amp; nodes</Link> / {NODE_KIND[node.kind]}</p>
        <div className="project-head__row"><h1>{node.name}</h1><div className="project-head__status"><Badge tone="info">{NODE_STATUS[node.status]}</Badge><RecordBadge r={node.record} /></div></div>
        <p className="project-meta"><span>{node.location}</span><span>{node.model}</span>{project && <span><Link className="link" to={`/projects/${project.id}`}>{project.name}</Link></span>}</p>
      </header>
      <TabBar items={items} active={tab} label="Closure sections" onSelect={(t) => setSp(t === 'overview' ? {} : { tab: t })} />

      {tab === 'overview' && (
        <div className="fb-two">
          <Card title="Connected cables" subtitle={node.ports ? `${cables.length} of ${node.ports} cable entries used` : undefined} flush>
            {cables.length === 0 ? <p className="empty">No cables are documented as entering here.</p> : <ul className="list">{cables.map((c) => <li key={c.id} className="list__item"><div className="list__grow"><Link className="link" to={`/fiber/cables/${c.id}`}><strong>{c.name}</strong></Link><span className="sub">{c.fiberCount}F · {c.destNodeId === node.id ? 'ends here' : 'starts here'}</span></div></li>)}</ul>}
          </Card>
          <Card title="Location & record" action={<MapLink project={node.projectId} names={node.gisName ? [node.gisName] : []}>Show on map</MapLink>}>
            <dl className="facts"><div><dt>Mapped asset</dt><dd>{node.gisName ?? 'Not on the map yet'}</dd></div><div><dt>Splices recorded</dt><dd>{splices.length}</dd></div><div><dt>Tests linked</dt><dd>{tests.length}</dd></div><div><dt>Diagram revision</dt><dd>{node.diagramRevision}</dd></div></dl>
            <div className="fb-recordnote"><RecordBadge r={node.record} /> <span>{node.recordNote}</span>{manage && <Button size="sm" onClick={() => setVerify(true)}>Update record status</Button>}</div>
          </Card>
        </div>
      )}
      {tab === 'diagram' && <Card title="Splice diagram"><SpliceDiagram data={f} node={node} splices={splices} /></Card>}
      {tab === 'splices' && (
        <Card title="Splice records" action={manage && <Button size="sm" variant="primary" onClick={() => setAdding(true)} disabled={cables.length === 0}>Add splice</Button>} flush>
          {splices.length === 0 ? <p className="empty empty--pad">No splices recorded.</p> : (
            <div className="table-wrap"><table className="table"><thead><tr><th>Side A</th><th>Side B</th><th>Method</th><th>Loss (reported)</th><th>Tray</th><th>By / date</th><th>Record</th>{manage && <th />}</tr></thead><tbody>
              {splices.map((s) => (
                <tr key={s.id}><td><Swatch n={s.a.strand} /> {cableById(f, s.a.cableId)?.name} #{s.a.strand}</td>
                  <td>{isStrand(s.b) ? <><Swatch n={s.b.strand} /> {cableById(f, s.b.cableId)?.name} #{s.b.strand}</> : s.b.termination}</td>
                  <td>{s.method}</td><td>{s.lossDb !== undefined ? `${s.lossDb.toFixed(2)} dB` : '—'}</td><td>{s.tray ?? '—'}</td><td>{s.by}<span className="sub">{formatDate(s.date)}</span></td>
                  <td><RecordBadge r={s.record} />{s.note && <span className="sub">{s.note}</span>}</td>
                  {manage && <td className="btn-row"><Button size="sm" variant="ghost" onClick={() => act.setSpliceRecord(s.id, s.record === 'verified' ? 'unconfirmed' : 'verified')}>{s.record === 'verified' ? 'Unverify' : 'Mark verified'}</Button><Button size="sm" variant="ghost" onClick={() => act.removeSplice(s.id)} aria-label="Remove splice record">Remove</Button></td>}
                </tr>
              ))}
            </tbody></table></div>
          )}
        </Card>
      )}
      {tab === 'photos' && (
        <Card title="Photos" subtitle="Photos attached to notes on this closure." action={manage && <Button size="sm" variant="primary" onClick={() => setNote(true)}>Add note with photos</Button>}>
          {node.photos.length === 0 ? <p className="empty">No photos yet.</p> : <div className="fb-photos">{node.photos.map((u) => <FileLink key={u} src={u} className=""><StoredImage src={u} alt={node.name} /></FileLink>)}</div>}
        </Card>
      )}
      {tab === 'history' && <Card title="Maintenance & history" action={manage && <Button size="sm" variant="primary" onClick={() => setNote(true)}>Add entry</Button>}><Timeline entries={node.history} /></Card>}
      {verify && <VerifyModal target="node" id={node.id} name={node.name} current={node.record} onClose={() => setVerify(false)} />}
      {note && <AddEntryModal target="node" id={node.id} onClose={() => setNote(false)} />}
      {adding && <AddSplice node={node} cables={cables} onClose={() => setAdding(false)} />}
    </div>
  );
}

function AddSplice({ node, cables, onClose }: { node: NetNode; cables: Cable[]; onClose: () => void }) {
  const { data } = useSession();
  const act = useFiberActions();
  const [a, setA] = useState({ cable: cables[0].id, strand: '' });
  const [kind, setKind] = useState<'cable' | 'term'>('cable');
  const [b, setB] = useState({ cable: cables[1]?.id ?? cables[0].id, strand: '' }); const [term, setTerm] = useState('');
  const [method, setMethod] = useState<Splice['method']>('Fusion'); const [loss, setLoss] = useState(''); const [tray, setTray] = useState(''); const [err, setErr] = useState('');
  const save = () => {
    const sa = Number(a.strand); const sb = Number(b.strand);
    const ca = cableById(data.fiber, a.cable); const cb = cableById(data.fiber, b.cable);
    if (!Number.isInteger(sa) || sa < 1 || sa > (ca?.fiberCount ?? 0)) return setErr(`Side A strand must be 1 to ${ca?.fiberCount}.`);
    if (kind === 'cable' && (!Number.isInteger(sb) || sb < 1 || sb > (cb?.fiberCount ?? 0))) return setErr(`Side B strand must be 1 to ${cb?.fiberCount}.`);
    if (kind === 'term' && !term.trim()) return setErr('Describe the termination (for example “ODF port 4”).');
    if (kind === 'cable' && a.cable === b.cable && sa === sb) return setErr('A strand cannot be spliced to itself.');
    const used = (c: string, s: number) => data.fiber.splices.some((x) => x.nodeId === node.id && ((x.a.cableId === c && x.a.strand === s) || (isStrand(x.b) && x.b.cableId === c && x.b.strand === s)));
    if (used(a.cable, sa) || (kind === 'cable' && used(b.cable, sb))) return setErr('One of these strands already has a splice record at this location. Remove it first.');
    if (loss && (isNaN(Number(loss)) || Number(loss) < 0)) return setErr('Loss must be a positive number in dB.');
    act.addSplice({ nodeId: node.id, a: { cableId: a.cable, strand: sa }, b: kind === 'cable' ? { cableId: b.cable, strand: sb } : { termination: term.trim() }, method, lossDb: loss ? Number(loss) : undefined, tray: tray || undefined, date: new Date().toISOString().slice(0, 10) });
    onClose();
  };
  const cableSel = (v: { cable: string; strand: string }, set: (x: { cable: string; strand: string }) => void, label: string) => (
    <>
      <Field label={`${label} cable`}><select className="select" value={v.cable} onChange={(e) => set({ ...v, cable: e.target.value })}>{cables.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.fiberCount}F)</option>)}</select></Field>
      <Field label={`${label} strand`}><input className="input" inputMode="numeric" value={v.strand} onChange={(e) => set({ ...v, strand: e.target.value })} /></Field>
    </>
  );
  return (
    <Modal title={`Add splice at ${node.name}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Add splice</Button></>}>
      <p className="note">New splices are saved as <strong>Unconfirmed</strong> until someone verifies them. Enter only what was actually spliced.</p>
      <div className="form__grid">
        {cableSel(a, setA, 'Side A')}
        <Field label="Side B is"><select className="select" value={kind} onChange={(e) => setKind(e.target.value as 'cable' | 'term')}><option value="cable">Another cable strand</option><option value="term">A termination (ODF, splitter…)</option></select></Field>
        <div />
        {kind === 'cable' ? cableSel(b, setB, 'Side B') : <Field label="Termination" wide><input className="input" value={term} onChange={(e) => setTerm(e.target.value)} /></Field>}
        <Field label="Method"><select className="select" value={method} onChange={(e) => setMethod(e.target.value as Splice['method'])}><option>Fusion</option><option>Mechanical</option><option>Connector</option></select></Field>
        <Field label="Reported loss (dB)" error={err}><input className="input" inputMode="decimal" value={loss} onChange={(e) => setLoss(e.target.value)} /></Field>
        <Field label="Tray"><input className="input" value={tray} onChange={(e) => setTray(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
