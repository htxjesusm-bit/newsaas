import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';

/**
 * Small anchored menu. Opens with its trigger; closes on outside click, Escape (focus returns to the trigger) or
 * when an item calls close(). Arrow keys move between its items, Home/End jump to the first/last. The panel is
 * nudged to stay inside the window on small screens.
 */
export function Popover({ trigger, children, align = 'right', label, className = '' }: {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: 'left' | 'right';
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [shift, setShift] = useState(0);

  const close = (refocus = false) => {
    setOpen(false);
    if (refocus) opener.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(true); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  // Keep the panel on screen, then put focus on its first item (keyboard users land inside the menu).
  useLayoutEffect(() => {
    if (!open) { setShift(0); return; }
    const el = panel.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const w = window.innerWidth;
    setShift(r.right > w - 8 ? w - 8 - r.right : r.left < 8 ? 8 - r.left : 0);
    el.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true });
  }, [open]);

  const onPanelKey = (e: ReactKeyboardEvent) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const items = [...(panel.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((x) => x.tagName !== 'INPUT' && x.tagName !== 'SELECT');
    if (!items.length) return;
    e.preventDefault();
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[next].focus();
  };

  return (
    <div className="popover" ref={ref}>
      {trigger({ open, toggle: () => { opener.current = document.activeElement as HTMLElement; setOpen((o) => !o); } })}
      {open && (
        <div ref={panel} className={`popover__panel popover__panel--${align} ${className}`} role="dialog" aria-label={label} onKeyDown={onPanelKey} style={shift ? { transform: `translateX(${shift}px)` } : undefined}>
          {children(() => close())}
        </div>
      )}
    </div>
  );
}
