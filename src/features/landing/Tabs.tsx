import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';

export interface Tab { id: string; label: string; body: ReactNode }

/** Tabs for the public pages: arrow keys move between them, one panel is shown at a time. */
export function Tabs({ label, tabs, className = '' }: { label: string; tabs: Tab[]; className?: string }) {
  const [on, setOn] = useState(tabs[0].id);
  const uid = useId();
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = tabs.findIndex((t) => t.id === on);
    const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = (to + tabs.length) % tabs.length;
    setOn(tabs[next].id);
    e.currentTarget.querySelectorAll('button')[next]?.focus();
  };
  return (
    <div className={`lp-tabs ${className}`}>
      <div className="lp-tabs__list" role="tablist" aria-label={label} onKeyDown={move}>
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" id={`${uid}-${t.id}`} aria-selected={on === t.id} aria-controls={`${uid}-${t.id}-p`} tabIndex={on === t.id ? 0 : -1} onClick={() => setOn(t.id)}>{t.label}</button>
        ))}
      </div>
      {tabs.map((t) => <div key={t.id} role="tabpanel" id={`${uid}-${t.id}-p`} aria-labelledby={`${uid}-${t.id}`} hidden={on !== t.id} className="lp-tabs__panel">{t.body}</div>)}
    </div>
  );
}
