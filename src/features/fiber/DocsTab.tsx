import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '@/core/company/SessionProvider';
import type { Entry } from '@/core/fiber/types';
import { formatDate } from '@/core/format';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { Timeline } from './RecordParts';

export function DocsTab() {
  const { data } = useSession();
  const [q, setQ] = useState(''); const [kind, setKind] = useState('all'); const [photos, setPhotos] = useState(false);
  const all = useMemo(() => [
    ...data.fiber.cables.flatMap((c) => c.installRecords.map((e) => ({ e, name: c.name, to: `/fiber/cables/${c.id}?tab=history`, type: 'Cable' }))),
    ...data.fiber.nodes.flatMap((n) => n.history.map((e) => ({ e, name: n.name, to: `/fiber/closures/${n.id}?tab=history`, type: 'Closure / node' }))),
  ].sort((a, b) => b.e.at.localeCompare(a.e.at)), [data.fiber]);
  const rows = all.filter((x) => (kind === 'all' || x.e.kind === kind) && (!photos || (x.e.photos?.length ?? 0) > 0) && (!q.trim() || `${x.name} ${x.e.text} ${x.e.by}`.toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <Card title="Cable & splice documentation history" subtitle={`${rows.length} of ${all.length} entries. To add a note, photo or revision, open the cable or closure.`}>
      <div className="toolbar">
        <input className="input toolbar__search" aria-label="Search documentation" placeholder="Search notes, revisions, people, assets" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="select select--sm" aria-label="Entry type" value={kind} onChange={(e) => setKind(e.target.value)}><option value="all">All types</option><option value="note">Field notes</option><option value="install">Installation</option><option value="maintenance">Maintenance</option><option value="revision">Revisions</option></select>
        <label className="check-row"><input type="checkbox" className="check" checked={photos} onChange={(e) => setPhotos(e.target.checked)} /> With photos</label>
      </div>
      {rows.length === 0 ? <p className="empty">No documentation matches.</p> : (
        <ul className="list">{rows.map((x) => (
          <li key={x.e.id} className="list__item list__item--stack">
            <div><Link className="link" to={x.to}><strong>{x.name}</strong></Link> <Badge tone="neutral">{x.type}</Badge> <span className="sub">{formatDate(x.e.at.slice(0, 10))}</span></div>
            <Timeline entries={[x.e as Entry]} />
          </li>
        ))}</ul>
      )}
    </Card>
  );
}
