import type { ReactNode } from 'react';
import { headingCase } from '@/core/text/case';

export function Card({ id, title, subtitle, action, children, className = '', flush = false }: {
  id?: string;
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Remove body padding (for tables/lists that run edge to edge). */
  flush?: boolean;
}) {
  return (
    <section id={id} className={`card ${className}`}>
      {(title || action) && (
        <header className="card__header">
          <div>
            <h2 className="card__title">{headingCase(title)}</h2>
            {subtitle && <p className="card__subtitle">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={flush ? 'card__body card__body--flush' : 'card__body'}>{children}</div>
    </section>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}
