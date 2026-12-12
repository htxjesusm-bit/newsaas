import { smartCase, type TextCase } from './case';

const KINDS = new Set<TextCase>(['person', 'company', 'place', 'title', 'sentence']);
const SKIP_AUTOCOMPLETE = /email|username|password|url|tel|one-time-code|cc-/;

/**
 * One listener for the whole app: when someone leaves a text field marked with data-case (Field sets it from the
 * label), the value is tidied with smartCase. Nothing changes while typing. Emails, passwords, URLs, phone numbers
 * and read-only fields are never touched. The change goes through React's normal onChange, so state stays in sync.
 */
export function installSmartCaseOnBlur(doc: Document = document) {
  /**
   * Names only: the first letter of each word is capitalized as it is typed ("j" → "J"), which never moves the
   * cursor or rewrites earlier text. It runs only for a single typed character at the end of the field, never
   * during IME composition, so editing in the middle of a name (for "van der Berg") is left alone. Everything
   * else waits for blur, so brands like "eBay" can still be typed.
   */
  doc.addEventListener('input', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || el.type !== 'text' || el.readOnly) return;
    const ie = e as InputEvent;
    if (ie.inputType !== 'insertText' || ie.isComposing || !ie.data || ie.data.length !== 1) return;
    if ((el.dataset.case ?? el.closest<HTMLElement>('[data-case]')?.dataset.case) !== 'person') return;
    const v = el.value;
    if (el.selectionStart !== v.length || !/[a-z]/.test(ie.data) || !/(^|[\s-])[a-z]$/.test(v)) return;
    // Prototype setter: React still sees the new value when it handles this same input event.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, v.slice(0, -1) + v.slice(-1).toUpperCase());
  }, true);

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
