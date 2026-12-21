import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/core/auth/supabase';
import { companyCase, personCase } from '@/core/text/case';
import { LandingLayout, Pill, useMeta } from '@/features/landing/LandingLayout';

/** What a privacy request can ask for (US state privacy laws: know/access, correct, delete, copy). */
export const REQUEST_TYPES = ['Delete my account and data', 'Delete my whole company workspace', 'Get a copy of my data', 'Correct my data', 'Other privacy request'] as const;

type Form = { type: string; name: string; company: string; email: string; details: string; confirm: string; website: string };
const EMPTY: Form = { type: REQUEST_TYPES[0], name: '', company: '', email: '', details: '', confirm: '', website: '' };

/**
 * Data deletion and privacy requests. Saved to the insert-only `demo_requests` table with source 'privacy-request'
 * (visitors can write but never read it); the team reads them in Supabase → Table editor → demo_requests and answers
 * within 45 days after verifying the requester owns the email address.
 */
export function DataDeletionPage() {
  useMeta('Data deletion and privacy requests | Ractify', 'Ask Ractify to delete, copy or correct your personal data.');
  const [f, setF] = useState<Form>(EMPTY);
  const [err, setErr] = useState<Partial<Record<keyof Form, string>>>({});
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: typeof err = {};
    if (f.name.trim().length < 2) er.name = 'Enter your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) er.email = 'Enter the email address on your account.';
    if (f.details.length > 1500) er.details = 'Keep the details under 1,500 characters.';
    if (!f.confirm) er.confirm = 'Please confirm this request is about your own data.';
    setErr(er);
    if (Object.keys(er).length) { document.getElementById(`dd-${Object.keys(er)[0]}`)?.focus(); return; }
    if (f.website) { setState('sent'); return; } // hidden field filled in: a bot
    if (!supabase) { setState('error'); return; }
    setState('sending');
    const { error } = await supabase.from('demo_requests').insert({
      name: personCase(f.name.trim()), company: companyCase(f.company.trim()) || 'Not given', email: f.email.trim(),
      industry: 'Other', crew_size: '1–5 people', source: 'privacy-request',
      message: `PRIVACY REQUEST: ${f.type}.${f.details.trim() ? ` Details: ${f.details.trim()}` : ''}`.slice(0, 2000),
    });
    setState(error ? 'error' : 'sent');
  }

  const field = (k: keyof Form) => ({ id: `dd-${k}`, 'aria-invalid': err[k] ? true : undefined, 'aria-describedby': err[k] ? `dd-${k}-err` : undefined });
  const error = (k: keyof Form) => err[k] && <span className="lp-err" id={`dd-${k}-err`}>{err[k]}</span>;

  return (
    <LandingLayout>
      <section className="lp-page">
        <div className="lp-wrap lp-page__in lp-legal">
          <Pill color="blue">Privacy</Pill>
          <h1>Data deletion and privacy requests</h1>
          <p>Ask us to delete your account or your company’s workspace, send you a copy of your data, or correct it. We verify every request by email and complete it within 45 days. Deleted data is removed within 30 days, except billing records we must keep by law. See our <Link className="link" to="/privacy">Privacy Policy</Link>.</p>
          <p>Before deleting a paid workspace, cancel its subscription on the Billing page so it is not renewed.</p>
          {state === 'sent' ? (
            <div className="lp-success" role="status">
              <CheckCircle2 size={44} color="#4fd07a" aria-hidden />
              <h2>Request received.</h2>
              <p>We will email <strong style={{ color: '#fff' }}>{f.email.trim()}</strong> to confirm it is you before we act on it.</p>
            </div>
          ) : (
            <form className="lp-form" onSubmit={submit} noValidate aria-label="Data deletion and privacy request" style={{ marginTop: 24 }}>
              <label className="lp-wide">Request
                <select {...field('type')} value={f.type} onChange={set('type')}>{REQUEST_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
              </label>
              <label>Name<input {...field('name')} autoComplete="name" value={f.name} onChange={set('name')} />{error('name')}</label>
              <label><span>Company <span className="lp-form__opt">(optional)</span></span><input {...field('company')} autoComplete="organization" value={f.company} onChange={set('company')} /></label>
              <label className="lp-wide">Email on your account<input {...field('email')} type="email" autoComplete="email" inputMode="email" value={f.email} onChange={set('email')} />{error('email')}</label>
              <label className="lp-wide"><span>Details <span className="lp-form__opt">(optional)</span></span>
                <textarea {...field('details')} value={f.details} onChange={set('details')} placeholder="Anything that helps us find the right data" />{error('details')}
              </label>
              <label className="lp-wide lp-consent"><input {...field('confirm')} type="checkbox" checked={!!f.confirm} onChange={(e) => setF((s) => ({ ...s, confirm: e.target.checked ? 'yes' : '' }))} />
                <span>I confirm this request is about my own data (or my company’s, which I am authorized to act for), and that Ractify may contact me by email to verify it.</span>{error('confirm')}
              </label>
              <label className="lp-hp" aria-hidden>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} /></label>
              {state === 'error' && <p className="lp-form__msg lp-err" role="alert">Your request couldn't be sent. Please try again in a moment, or use the <Link className="link" to="/contact">contact form</Link>.</p>}
              <button type="submit" className="lp-btn lp-btn--red lp-wide" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : <>Send request <ArrowRight size={18} aria-hidden /></>}</button>
            </form>
          )}
        </div>
      </section>
    </LandingLayout>
  );
}
