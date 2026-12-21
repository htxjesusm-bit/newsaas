import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Cookie } from 'lucide-react';

/** The visitor's cookie choice. Only strictly necessary storage is used today; 'all' would allow optional cookies if added later. */
export type CookieChoice = 'all' | 'essential';
const KEY = 'ractify.cookieConsent';

export function cookieChoice(): CookieChoice | null {
  try { const v = localStorage.getItem(KEY); return v === 'all' || v === 'essential' ? v : null; } catch { return null; }
}
/** True only after the visitor accepted optional cookies. Check this before adding any analytics or marketing script. */
export const optionalCookiesAllowed = () => cookieChoice() === 'all';

/** Cookie consent banner, shown until the visitor chooses. Shown on every page (public and signed-in). */
export function CookieBanner() {
  const [open, setOpen] = useState(() => cookieChoice() === null);
  if (!open) return null;
  const choose = (c: CookieChoice) => { try { localStorage.setItem(KEY, c); } catch { /* private mode: ask again next visit */ } setOpen(false); };
  return (
    <div className="cookie-banner" role="region" aria-label="Cookie consent">
      <Cookie size={22} aria-hidden className="cookie-banner__icon" />
      <p>We use only essential storage to keep you signed in and remember your settings. No advertising or tracking cookies. <Link to="/cookie-policy">Cookie Policy</Link></p>
      <div className="cookie-banner__actions">
        <button type="button" className="cookie-banner__btn" onClick={() => choose('essential')}>Essential only</button>
        <button type="button" className="cookie-banner__btn cookie-banner__btn--primary" onClick={() => choose('all')}>Accept</button>
      </div>
    </div>
  );
}
