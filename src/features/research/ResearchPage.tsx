import { useNavigate } from 'react-router-dom';
import { sendToMap, type AgentAction, type ResearchResult, type ResearchTurn } from '@/core/ai/research';
import { ResearchChat } from './ResearchChat';

/** The research agent's own page. Results open on the map (handed over for this browser tab only). */
export function ResearchPage() {
  const navigate = useNavigate();
  const toMap = (all: ResearchResult[], focus?: ResearchResult, actions?: AgentAction[]) => { sendToMap(all, focus?.id, actions); navigate('/mapping?research=1'); };
  // Map actions open the map with this turn's results and the action; pages open directly.
  const onAction = (a: AgentAction, t: ResearchTurn) => (a.type === 'navigate' ? navigate(a.to) : toMap(t.results, undefined, [a]));
  return (
    <div className="stack rsx-page">
      <header className="page-head">
        <p className="eyebrow">Research agent</p>
        <h1>Ask what lies beneath</h1>
        <p className="sub rsx-lede">Underground and aerial infrastructure anywhere in the US: fiber, telecom, water, sewer, stormwater, gas and electric records, who publishes them and how reliable they are. Ractify AI searches your Ractify records, connected and public GIS sources, and the web; every result links to its source.</p>
      </header>
      <ResearchChat variant="page"
        onShow={(r, all) => toMap(all, r)}
        onAction={onAction}
        onOpen={(r) => { if (r.open?.kind === 'project') navigate(`/projects/${r.open.id}`); else toMap([r], r); }} />
    </div>
  );
}
