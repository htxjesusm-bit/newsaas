import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { AiMark } from '@/components/ui/AiMark';
import { sendToMap, type AgentAction, type ResearchResult } from '@/core/ai/research';
import { ResearchChat } from '@/features/research/ResearchChat';

/**
 * Ask Ractify, from any page: the same research agent and conversation as the Research page and the map, so an
 * address is looked up and public records are searched. (On the map the button opens the map's own Research panel.)
 */
export function AssistantPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;

  const go = (to: string) => { onClose(); navigate(to); };
  const toMap = (all: ResearchResult[], focusId?: string, actions?: AgentAction[]) => { sendToMap(all, focusId, actions); go('/mapping?research=1'); };
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label="Ractify AI">
        <header className="drawer__head">
          <h2><AiMark size={18} aria-hidden /> Ractify AI</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close Ractify AI"><X size={18} /></button>
        </header>
        <div className="drawer__body drawer__body--chat">
          <ResearchChat variant="drawer"
            onShow={(r, all) => toMap(all, r.id)}
            onAction={(a, t) => (a.type === 'navigate' ? go(a.to) : toMap(t.results, undefined, [a]))}
            onOpen={(r) => (r.open?.kind === 'project' ? go(`/projects/${r.open.id}`) : toMap([r], r.id))} />
        </div>
      </aside>
    </>
  );
}
