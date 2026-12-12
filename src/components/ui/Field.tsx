import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { caseForLabel, type TextCase } from '@/core/text/case';

/**
 * Labeled form field. `textCase` picks the smart capitalization applied when the user leaves the field
 * (see core/text/blur.ts); by default it is inferred from clear labels such as "Full name" or "City, State",
 * and `false` turns it off.
 */
export function Field({ label, hint, error, children, wide, textCase }: { label: string; hint?: string; error?: string; children: ReactNode; wide?: boolean; textCase?: TextCase | false }) {
  const kind = textCase === false ? undefined : textCase ?? caseForLabel(label) ?? undefined;
  // Phone keyboards start each word (or sentence) with a capital letter too.
  const input = isValidElement(children) && (children.type === 'input' || children.type === 'textarea') ? (children as ReactElement<{ autoCapitalize?: string }>) : null;
  const content = kind && input && input.props.autoCapitalize === undefined
    ? cloneElement(input, { autoCapitalize: kind === 'sentence' ? 'sentences' : 'words' })
    : children;
  return (
    <label className={`field${wide ? ' field--wide' : ''}`} data-case={kind}>
      <span className="field__label">{label}</span>
      {content}
      {hint && !error && <span className="field__hint">{hint}</span>}
      {error && <span className="field__error" role="alert">{error}</span>}
    </label>
  );
}
