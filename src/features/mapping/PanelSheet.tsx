import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';

/** 0 tucked away (only its title shows), 1 small, 2 standard, 3 large. */
export type SheetPos = 0 | 1 | 2 | 3;
const PHONE = '(max-width: 760px)';
const KEY = 'gis.sheet.v1';
const TAP_PX = 5;

const widths = () => { const w = window.innerWidth; return w < 1100 ? [44, 270, 330, Math.min(520, w * 0.6)] : [44, 300, 380, Math.min(640, w * 0.5)]; };
/** Sheet heights on a phone, from the height of the map area above the tool row. */
const heights = (room: number) => [54, room * 0.36, room * 0.6, room * 0.92];

function usePhone() {
  const [phone, setPhone] = useState(() => window.matchMedia?.(PHONE).matches ?? false);
  useEffect(() => { const q = window.matchMedia?.(PHONE); if (!q) return; const on = () => setPhone(q.matches); q.addEventListener('change', on); return () => q.removeEventListener('change', on); }, []);
  return phone;
}
const stored = (): SheetPos => { const n = Number(localStorage.getItem(KEY)); return n === 1 || n === 3 ? n : 2; };

/**
 * The map's tool panel: a side panel on desktop and tablet, a bottom sheet on phones. Its handle drags between four
 * sizes; tucked away, the map has the room and the panel keeps everything entered in it (the content stays mounted).
 * `aside` tucks it away while the user works on the map itself (selecting, drawing, picking), then brings it back.
 */
export function PanelSheet({ label, title, onClose, aside, children }: { label?: string; title: string; onClose: () => void; aside: boolean; children: ReactNode }) {
  const phone = usePhone();
  const box = useRef<HTMLElement>(null);
  const [pos, setPos] = useState<SheetPos>(() => { try { return stored(); } catch { return 2; } });
  const [live, setLive] = useState<number | null>(null);
  const [room, setRoom] = useState(560);
  const drag = useRef<{ start: number; size: number; moved: boolean; last: number; t: number; v: number } | null>(null);
  const tucked = aside && phone ? 0 : pos;

  const put = (p: SheetPos) => { setPos(p); try { if (p) localStorage.setItem(KEY, String(p)); } catch { /* blocked */ } };
  useEffect(() => {
    const parent = box.current?.parentElement;
    if (!parent || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setRoom(Math.max(200, parent.clientHeight - 62)));
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);
  // A different tool was opened while the panel was tucked away: show it.
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } setPos((p) => (p === 0 ? (() => { try { return stored(); } catch { return 2 as SheetPos; } })() : p)); }, [label]);

  const sizes = phone ? heights(room) : widths();
  const size = live ?? sizes[tucked];
  // Map overlays (selection bar, hints) sit above the sheet on a phone.
  useEffect(() => {
    const parent = box.current?.parentElement;
    parent?.style.setProperty('--sheet', phone ? `${Math.round(Math.min(size, room * 0.6))}px` : '0px');
    return () => { parent?.style.setProperty('--sheet', '0px'); };
  }, [size, phone, room]);

  const along = (e: PointerEvent) => (phone ? -e.clientY : e.clientX);
  const down = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { start: along(e), size, moved: false, last: along(e), t: e.timeStamp, v: 0 };
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const at = along(e);
    if (!d.moved && Math.abs(at - d.start) < TAP_PX) return;
    d.moved = true;
    if (e.timeStamp > d.t) d.v = (at - d.last) / (e.timeStamp - d.t);
    d.last = at; d.t = e.timeStamp;
    setLive(Math.max(sizes[0], Math.min(sizes[3], d.size + at - d.start)));
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.moved) { put(tucked === 0 ? stored() : 0); return; }
    // Where the drag was heading: a flick moves on to the next size.
    const aim = (live ?? size) + Math.max(-1.5, Math.min(1.5, d.v)) * 90;
    const near = sizes.reduce((b, s, i) => (Math.abs(s - aim) < Math.abs(sizes[b] - aim) ? i : b), 0) as SheetPos;
    setLive(null);
    put(near);
  };
  const key = (e: KeyboardEvent) => {
    const more = phone ? 'ArrowUp' : 'ArrowRight', less = phone ? 'ArrowDown' : 'ArrowLeft';
    if (e.key === more) { e.preventDefault(); put(Math.min(3, tucked + 1) as SheetPos); }
    else if (e.key === less) { e.preventDefault(); put(Math.max(0, tucked - 1) as SheetPos); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); put(tucked === 0 ? stored() : 0); }
  };
  const grip = { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: () => { drag.current = null; setLive(null); } };
  const shut = live === null && tucked === 0;

  return (
    <aside ref={box} className={`gisx__panel${shut ? ' is-tucked' : ''}${live !== null ? ' is-dragging' : ''}`} aria-label={label} data-pos={tucked} style={phone ? { height: size } : { width: size }}>
      <div className="gisx__grip" role="separator" aria-orientation={phone ? 'horizontal' : 'vertical'} aria-label="Resize panel" aria-valuemin={0} aria-valuemax={3} aria-valuenow={tucked} aria-valuetext={['Tucked away', 'Small', 'Standard', 'Large'][tucked]} tabIndex={0} title="Drag to resize. Click to tuck away or bring back." onKeyDown={key} {...grip}><span aria-hidden /></div>
      <div className="gisx__phead" {...(phone || shut ? grip : {})}>
        <h2>{title}</h2>
        <span className="gisx__pbtns">
          <button className="gicon" onClick={() => put(tucked === 0 ? stored() : 0)} aria-label={tucked === 0 ? 'Show panel' : 'Tuck panel away'} aria-expanded={tucked !== 0}>{tucked === 0 ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</button>
          <button className="gicon" onClick={onClose} aria-label="Close panel"><X size={16} /></button>
        </span>
      </div>
      <div className="gisx__pbody" inert={shut || undefined}>{children}</div>
    </aside>
  );
}
