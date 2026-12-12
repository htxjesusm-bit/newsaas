import { Link, useSearchParams } from 'react-router-dom';
import { useSession } from '@/core/company/SessionProvider';
import { searchFiber } from '@/core/fiber/logic';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';

export function SearchPage() {
  const { data } = useSession();
  const [sp] = useSearchParams();
  const q = sp.get('q') ?? '';
  const hits = searchFiber(data.fiber, q);
  const groups = [...new Set(hits.map((h) => h.kind))];
  return (
    <Card title={q ? `Results for “${q}”` : 'Technical search'} subtitle="Searches only this company’s fiber records. Tip: “144-01 #12” finds strand 12 of FC-KH-144-01.">
      {!q ? <p className="empty">Type a cable ID, strand, closure, cabinet or assignment in the search box above.</p>
        : hits.length === 0 ? <p className="empty">No fiber records match “{q}”. Check the spelling or try part of the ID.</p>
        : groups.map((g) => (
          <section key={g} className="fb-group"><h3>{g} <Badge tone="neutral">{hits.filter((h) => h.kind === g).length}</Badge></h3>
            <ul className="list">{hits.filter((h) => h.kind === g).slice(0, 30).map((h, i) => <li key={i} className="list__item"><div className="list__grow"><Link className="link" to={h.to}><strong>{h.title}</strong></Link><span className="sub">{h.sub}</span></div></li>)}</ul>
          </section>
        ))}
    </Card>
  );
}
