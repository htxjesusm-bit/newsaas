import { smartCase, type TextCase } from './case';

const KINDS = new Set<TextCase>(['person', 'company', 'place', 'title', 'sentence']);
const SKIP_AUTOCOMPLETE = /email|username|password|url|tel|one-time-code|cc-/;

/**
 * One listener for the whole app: when someone leaves a text field marked with data-case (Field sets it from the
 * label), the value is tidied with smartCase. Nothing changes while typing. Emails, passwords, URLs, phone numbers
 * and read-only fields are never touched. The change goes through React's normal onChange, so state stays in sync.
 */
export function installSmartCaseOnBlur(doc: Document = document) {
  doc.addEventListener('focusout', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
    if (el instanceof HTMLInputElement && el.type !== 'text') return;
    if (el.readOnly || el.disabled || SKIP_AUTOCOMPLETE.test(el.autocomplete) || /email|url/.test(el.inputMode)) return;
    const kind = (el.dataset.case ?? el.closest<HTMLElement>('[data-case]')?.dataset.case) as TextCase | 'none' | undefined;
    if (!kind || !KINDS.has(kind as TextCase)) return;
    const next = smartCase(el.value, kind as TextCase);
    if (next === el.value) return;
    const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, next);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, true);
}
