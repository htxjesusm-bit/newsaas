import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '@/core/company/SessionProvider';
import { capacity } from '@/core/fiber/logic';
import { Card } from '@/components/ui/Card';

type Cap = ReturnType<typeof capacity>;
const SEG = [['used', 'Used'], ['reserved', 'Reserved'], ['damaged', 'Damaged'], ['available', 'Available'], ['unrecorded', 'Not recorded']] as const;

export function CapacityBar({ cap }: { cap: Cap }) {
  return (
    <>
      <div className="fb-capbar" role="img" aria-label={SEG.map(([k, l]) => `${cap[k]} ${l.toLowerCase()}`).join(', ')}>
        {SEG.map(([k]) => cap[k] > 0 && <span key={k} className={`fb-capbar__${k}`} style={{ width: `${(cap[k] / cap.total) * 100}%` }} />)}
      </div>
      <p className="fb-caplegend">{SEG.map(([k, l]) => <span key={k}><i className={`fb-capdot fb-capbar__${k}`} />{cap[k]} {l}</span>)}</p>
    </>
  );
}

export function CapacityTab() {
  const { data } = useSession();
  const [project, setProject] = useState('all');
  const cables = data.fiber.cables.filter((c) => project === 'all' || c.projectId === project);
  const caps = cables.map((c) => ({ c, cap: capacity(data.fiber, c) }));
  const sum = (k: keyof Cap) => caps.reduce((a, x) => a + x.cap[k], 0);
  return (
    <div className="stack">
      <Card title="Fiber capacity" subtitle="Built only from strand records and splice records. A strand with no record is never counted as available."
        action={<select className="select select--sm" aria-label="Project" value={project} onChange={(e) => setProject(e.target.value)}><option value="all">All projects</option>{data.projects.filter((p) => data.fiber.cables.some((c) => c.projectId === p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}>
        <div className="fb-stats">
          {SEG.map(([k, l]) => <div key={k}><strong>{sum(k).toLocaleString()}</strong><span>{l}</span></div>)}
        </div>
        <p className="sub">Formula: total fibers = used + reserved + damaged + available + not recorded, per cable.</p>
      </Card>
      <Card title="By cable" flush>
        {caps.length === 0 ? <p className="empty">No cables for this project.</p> : (
          <div className="table-wrap"><table className="table"><thead><tr><th>Cable</th><th>Total</th><th style={{ minWidth: 220 }}>Breakdown</th><th>Free of recorded</th></tr></thead><tbody>
            {caps.map(({ c, cap }) => (
              <tr key={c.id}><td><Link className="link" to={`/fiber/cables/${c.id}?tab=strands`}>{c.name}</Link></td><td>{cap.total}</td><td><CapacityBar cap={cap} /></td><td>{cap.available} of {cap.total - cap.unrecorded} recorded</td></tr>
            ))}
          </tbody></table></div>
        )}
      </Card>
    </div>
  );
}
