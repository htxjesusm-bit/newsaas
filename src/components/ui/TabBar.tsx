import { headingCase } from '@/core/text/case';
export interface TabItem { id: string; label: string; count?: number }

export function TabBar({ items, active, onSelect, label }: { items: TabItem[]; active: string; onSelect: (id: string) => void; label: string }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {items.map((t) => (
        <button key={t.id} role="tab" aria-selected={t.id === active} className={`tabs__tab${t.id === active ? ' is-active' : ''}`} onClick={() => onSelect(t.id)}>
          {headingCase(t.label)}
          {t.count !== undefined && <span className="tabs__count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}
