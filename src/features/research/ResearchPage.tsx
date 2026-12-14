import { useNavigate } from 'react-router-dom';
import { sendToMap, type ResearchResult } from '@/core/ai/research';
import { ResearchChat } from './ResearchChat';

/** The research agent's own page. Results open on the map (handed over for this browser tab only). */
export function ResearchPage() {
  const navigate = useNavigate();
  const toMap = (all: ResearchResult[], focus?: ResearchResult) => { sendToMap(all, focus?.id); navigate('/mapping?research=1'); };
  return (
    <div className="stack rsx-page">
      <header className="page-head">
        <p className="eyebrow">AI research agent</p>
        <h1>Research</h1>
        <p className="sub rsx-lede">Utility records, who publishes them, conflicts along a route, public construction projects and bid opportunities. The agent searches Ractify’s records, public GIS services, procurement sources and the web, and every result links to its source.</p>
      </header>
      <ResearchChat variant="page"
        onShow={(r, all) => toMap(all, r)}
        onOpen={(r) => { if (r.open?.kind === 'project') navigate(`/projects/${r.open.id}`); else toMap([r], r); }} />
    </div>
  );
}
