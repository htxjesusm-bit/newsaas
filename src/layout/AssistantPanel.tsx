import { useEffect } from 'react';
import { Sparkles, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PlaceholderTag } from '@/components/ui/Badge';

/**
 * Reserved home for the universal AI assistant. No AI is connected: the input is
 * disabled and the panel says so plainly.
 */
export function AssistantPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label="AI assistant">
        <header className="drawer__head">
          <h2><Sparkles size={18} aria-hidden /> Assistant <PlaceholderTag>Not connected</PlaceholderTag></h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close assistant"><X size={18} /></button>
        </header>
        <div className="drawer__body">
          <p>The universal assistant will live here and be available from every screen.</p>
          <p>It is <strong>not available yet</strong>. No AI model or service is connected to this app.</p>
          <p className="muted">Planned: answer questions about your projects, summarize crew activity, and draft reports for your review. See “AI &amp; Automation” in the sidebar.</p>
          <p><Link className="link" to="/ai" onClick={onClose}>Open smart checks</Link> (rule-based, available now) or <Link className="link" to="/ai/setup" onClick={onClose}>see what AI setup requires</Link>.</p>
        </div>
        <footer className="drawer__foot">
          <input disabled placeholder="Assistant unavailable" aria-label="Message the assistant" />
        </footer>
      </aside>
    </>
  );
}
