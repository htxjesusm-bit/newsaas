import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { Pill } from './LandingLayout';
import { DEMO_ITEMS, type DemoKind, type DemoView } from './demoItems';
import type { DemoScene } from './undergroundScene';

const VIEWS: { id: DemoView; label: string }[] = [{ id: 'surface', label: 'Street' }, { id: 'both', label: 'See through' }, { id: 'underground', label: 'Underground' }];

export function UndergroundDemo() {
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
        demo.current = m.createDemo(canvas.current, labels.current, { still: matchMedia('(prefers-reduced-motion: reduce)').matches });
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
  const reset = () => { setPicked(null); demo.current?.focus(null); choose('both'); demo.current?.reset(); };
  const key = (e: KeyboardEvent) => {
    const d = demo.current; if (!d) return;
    const act: Record<string, () => void> = { ArrowLeft: () => d.turn(-0.15, 0), ArrowRight: () => d.turn(0.15, 0), ArrowUp: () => d.turn(0, -0.1), ArrowDown: () => d.turn(0, 0.1), '+': () => d.zoom(1), '=': () => d.zoom(1), '-': () => d.zoom(-1) };
    if (act[e.key]) { e.preventDefault(); act[e.key](); }
  };

  return (
    <section id="underground" className="lp-section lp-section--tight lp-red lp-glow-bg" aria-labelledby="underground-title">
      <div className="lp-wrap">
        <div className="lp-head" data-reveal style={{ marginBottom: 28 }}>
          <Pill color="red">See underground</Pill>
          <h2 id="underground-title">Look under the street before you open it.</h2>
          <p>Turn the model, zoom in, and see how pipes, conduit and structures sit at different depths.</p>
        </div>
        <div className="lp-ug" ref={box}>
          <canvas ref={canvas} className="lp-ug__c" tabIndex={0} role="img" onKeyDown={key}
            aria-label="Interactive 3D model of a street with a storm sewer, a water main, a gas line, fiber conduit, a vault and a manhole beneath it. Arrow keys turn it; plus and minus zoom." />
          <div className="lp-ug__labels" aria-hidden data-on={state === 'ready' && view !== 'surface'}>
            {DEMO_ITEMS.map((i) => <span key={i.id} ref={(el) => { if (el) labels.current.set(i.id, el); else labels.current.delete(i.id); }} style={{ ['--k' as string]: i.color }}><b>{i.label}</b><i>{i.depth}</i></span>)}
          </div>
          {state !== 'ready' && <p className="lp-ug__wait" role="status">{state === 'failed' ? 'This browser could not show the 3D model.' : 'Loading the 3D model…'}</p>}
          <p className="lp-ug__note">Illustration. Not real utility records.</p>
          {state === 'ready' && (
            <div className="lp-ug__zoom">
              <button type="button" onClick={() => demo.current?.zoom(1)} aria-label="Zoom in"><Plus size={18} /></button>
              <button type="button" onClick={() => demo.current?.zoom(-1)} aria-label="Zoom out"><Minus size={18} /></button>
              <button type="button" onClick={reset} aria-label="Reset view"><RotateCcw size={16} /></button>
            </div>
          )}
          <div className="lp-ug__views" role="group" aria-label="What to show">
            {VIEWS.map((v) => <button key={v.id} type="button" aria-pressed={view === v.id} disabled={state !== 'ready'} onClick={() => choose(v.id)}>{v.label}</button>)}
          </div>
        </div>
        <div className="lp-ug__legend" role="group" aria-label="Highlight a utility">
          {DEMO_ITEMS.map((i) => <button key={i.id} type="button" aria-pressed={picked === i.id} disabled={state !== 'ready'} onClick={() => pick(i.id)} style={{ ['--k' as string]: i.color }}><i aria-hidden />{i.label}</button>)}
        </div>
      </div>
    </section>
  );
}
