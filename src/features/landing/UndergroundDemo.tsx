import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Minus, Plus, RotateCcw } from 'lucide-react';
import { useAuth } from '@/core/auth/AuthProvider';
import { DEMO_ITEMS, type DemoKind, type DemoView } from './demoItems';
import type { DemoScene } from './undergroundScene';

const VIEWS: { id: DemoView; label: string }[] = [{ id: 'surface', label: 'Street' }, { id: 'both', label: 'See through' }, { id: 'underground', label: 'Underground' }];

/**
 * The opening screen of the landing page: the 3D street section fills the first view, with a short introduction under
 * it. A picture of the same model shows at once, while the 3D code loads, and stays if the browser has no WebGL.
 */
export function UndergroundDemo() {
  const signedIn = useAuth().status === 'signed_in';
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef(new Map<DemoKind, HTMLElement>());
  const demo = useRef<DemoScene | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  const [view, setView] = useState<DemoView>('both');
  const [picked, setPicked] = useState<DemoKind | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let live = true;
    const load = () => {
      setState('loading');
      void import('./undergroundScene').then((m) => {
        if (!live || !canvas.current) return;
        demo.current = m.createDemo(canvas.current, labels.current, { still: matchMedia('(prefers-reduced-motion: reduce)').matches, onPick: (k) => pickRef.current(k), onLost: () => { demo.current?.dispose(); demo.current = null; setState('failed'); } });
        setState('ready');
      }).catch(() => { if (live) setState('failed'); }); // no WebGL, or the download failed
    };
    if (!('IntersectionObserver' in window)) { load(); return () => { live = false; demo.current?.dispose(); }; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); load(); } }, { rootMargin: '300px' });
    io.observe(el);
    return () => { live = false; io.disconnect(); demo.current?.dispose(); demo.current = null; };
  }, []);

  const choose = (v: DemoView) => { setView(v); demo.current?.setView(v); };
  const pick = (k: DemoKind) => { const next = picked === k ? null : k; setPicked(next); demo.current?.focus(next); if (next && view === 'surface') choose('both'); };
  const pickRef = useRef(pick); pickRef.current = pick;
  const reset = () => { setPicked(null); demo.current?.focus(null); choose('both'); demo.current?.reset(); };
  const key = (e: KeyboardEvent) => {
    const d = demo.current; if (!d) return;
    const act: Record<string, () => void> = { ArrowLeft: () => d.turn(-0.15, 0), ArrowRight: () => d.turn(0.15, 0), ArrowUp: () => d.turn(0, -0.1), ArrowDown: () => d.turn(0, 0.1), '+': () => d.zoom(1), '=': () => d.zoom(1), '-': () => d.zoom(-1) };
    if (act[e.key]) { e.preventDefault(); act[e.key](); }
  };

  const item = DEMO_ITEMS.find((i) => i.id === picked);

  return (
    <section id="underground" className="lp-stage lp-red" aria-labelledby="underground-title">
      <div className="lp-wrap lp-stage__bar">
        <div>
          <span className="lp-stage__brand">Ractify | Artificial Maps</span>
          <h1 id="underground-title">AI-powered underground infrastructure intelligence.</h1>
          <p>Zoom to any home or street in the United States. View available utilities in 2D or 3D and check position confidence and recorded depths. Coverage varies by location.</p>
        </div>
        <div className="lp-stage__cta">
          <Link to={signedIn ? '/mapping' : '/pricing'} className="lp-btn lp-btn--red">{signedIn ? 'Launch map' : 'View plans'} <ArrowRight size={18} aria-hidden /></Link>
          <Link to="/features" className="lp-stage__explore">Explore features</Link>
          {!signedIn && <Link to="/signin" className="lp-signin lp-stage__signin">Sign in</Link>}
        </div>
      </div>
      <div className="lp-ug" ref={box} data-state={state}>
        <img className="lp-ug__still" src="/underground-street.webp" alt={state === 'failed' ? 'A street cut open to show a storm sewer, a water main, a gas line and fiber conduit at different depths.' : ''} width={1600} height={900} fetchPriority="high" />
        {state !== 'failed' && <canvas ref={canvas} className="lp-ug__c" tabIndex={0} role="img" onKeyDown={key}
          aria-label="Interactive 3D model of a street with a storm sewer, a water main, a gas line, fiber conduit, a vault and a manhole beneath it. Arrow keys turn it; plus and minus zoom." />}
        <div className="lp-ug__labels" aria-hidden data-on={state === 'ready' && view !== 'surface'}>
          {DEMO_ITEMS.map((i) => <span key={i.id} ref={(el) => { if (el) labels.current.set(i.id, el); else labels.current.delete(i.id); }} style={{ ['--k' as string]: i.color }}><b>{i.label}</b><i>{i.depth}</i></span>)}
        </div>
        <div className="lp-ug__top">
          <span className="lp-model-label">Sample site · 3D model</span>
          <div role="status">
            {state === 'loading' && <p className="lp-ug__note">Loading 3D model…</p>}
            {state === 'failed' && <p className="lp-ug__note">3D is not available in this browser. Showing a static preview.</p>}
            {item && <p className="lp-ug__info" style={{ ['--k' as string]: item.color }}><b>{item.label}</b> <i>{item.depth}</i><span>{item.about}</span></p>}
          </div>
        </div>
        {state === 'ready' && (
          <div className="lp-ug__zoom">
            <button type="button" onClick={() => demo.current?.zoom(1)} aria-label="Zoom in"><Plus size={18} /></button>
            <button type="button" onClick={() => demo.current?.zoom(-1)} aria-label="Zoom out"><Minus size={18} /></button>
            <button type="button" onClick={reset} aria-label="Reset view"><RotateCcw size={16} /></button>
          </div>
        )}
        {state !== 'failed' && <div className="lp-ug__views" role="group" aria-label="What to show">
          {VIEWS.map((v) => <button key={v.id} type="button" aria-pressed={view === v.id} disabled={state !== 'ready'} onClick={() => choose(v.id)}>{v.label}</button>)}
        </div>}
      </div>
      <div className="lp-ug__legend" role="group" aria-label="Inspect a utility">
        {DEMO_ITEMS.map((i) => <button key={i.id} type="button" aria-pressed={picked === i.id} onClick={() => pick(i.id)} style={{ ['--k' as string]: i.color }}><i aria-hidden />{i.label}</button>)}
      </div>
    </section>
  );
}
