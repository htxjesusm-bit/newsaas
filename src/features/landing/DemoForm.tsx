import { useState, type FormEvent } from 'react';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/core/auth/supabase';
import { companyCase, personCase } from '@/core/text/case';

export const INDUSTRIES = ['Fiber optic', 'Telecommunications', 'Underground construction', 'Utility', 'Engineering', 'Other'] as const;
export const CREW_SIZES = ['1–5 people', '6–15 people', '16–50 people', '51–200 people', 'More than 200'] as const;

type Form = { name: string; company: string; email: string; industry: string; crew: string; message: string; website: string };
const EMPTY: Form = { name: '', company: '', email: '', industry: '', crew: '', message: '', website: '' };

/**
 * Demo request form. Requests are saved to the Supabase table `demo_requests` (insert-only for visitors; nobody
 * can read them from the browser). The team sees them in Supabase → Table editor → demo_requests.
 * TODO: also notify sales by email once an email service is configured.
 */
export function DemoForm() {
  const [f, setF] = useState<Form>(EMPTY);
  const [err, setErr] = useState<Partial<Record<keyof Form, string>>>({});
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: typeof err = {};
    if (f.name.trim().length < 2) er.name = 'Enter your name.';
    if (f.company.trim().length < 2) er.company = 'Enter your company.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) er.email = 'Enter a valid work email.';
    if (!f.industry) er.industry = 'Choose your industry.';
    if (!f.crew) er.crew = 'Choose your crew size.';
    if (f.message.length > 2000) er.message = 'Keep the message under 2,000 characters.';
    setErr(er);
    if (Object.keys(er).length) { document.getElementById(`demo-${Object.keys(er)[0]}`)?.focus(); return; }
    if (f.website) { setState('sent'); return; } // hidden field filled in: a bot
    if (!supabase) { setState('error'); return; }
    setState('sending');
    const { error } = await supabase.from('demo_requests').insert({
      name: personCase(f.name.trim()), company: companyCase(f.company.trim()), email: f.email.trim(), industry: f.industry,
      crew_size: f.crew, message: f.message.trim() || null, source: 'landing',
    });
    setState(error ? 'error' : 'sent');
  }

  if (state === 'sent') {
    return (
      <div className="lp-success" role="status">
        <CheckCircle2 size={44} color="#4fd07a" aria-hidden />
        <h3>Thanks, request received.</h3>
        <p>We'll reach out at <strong style={{ color: '#fff' }}>{f.email.trim()}</strong> to set up a walkthrough for {companyCase(f.company.trim()) || 'your team'}.</p>
        <button type="button" className="lp-btn lp-btn--ghost lp-btn--sm" onClick={() => { setF(EMPTY); setState('idle'); }}>Send another request</button>
      </div>
    );
  }

  const field = (k: keyof Form) => ({ id: `demo-${k}`, 'aria-invalid': err[k] ? true : undefined, 'aria-describedby': err[k] ? `demo-${k}-err` : undefined });
  const error = (k: keyof Form) => err[k] && <span className="lp-err" id={`demo-${k}-err`}>{err[k]}</span>;

  return (
    <form className="lp-form" onSubmit={submit} noValidate aria-label="Request a demo">
      <label>Name<input {...field('name')} autoComplete="name" value={f.name} onChange={set('name')} />{error('name')}</label>
      <label>Company<input {...field('company')} autoComplete="organization" value={f.company} onChange={set('company')} />{error('company')}</label>
      <label className="lp-wide">Work email<input {...field('email')} type="email" autoComplete="email" inputMode="email" value={f.email} onChange={set('email')} />{error('email')}</label>
      <label>Industry
        <select {...field('industry')} value={f.industry} onChange={set('industry')}><option value="">Choose…</option>{INDUSTRIES.map((x) => <option key={x}>{x}</option>)}</select>{error('industry')}
      </label>
      <label>Crew size
        <select {...field('crew')} value={f.crew} onChange={set('crew')}><option value="">Choose…</option>{CREW_SIZES.map((x) => <option key={x}>{x}</option>)}</select>{error('crew')}
      </label>
      <label className="lp-wide"><span>Message <span className="lp-form__opt">(optional)</span></span>
        <textarea {...field('message')} value={f.message} onChange={set('message')} placeholder="Tell us about your projects and what you'd like to see." />{error('message')}
      </label>
      <label className="lp-hp" aria-hidden>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} /></label>
      {state === 'error' && <p className="lp-form__msg lp-err" role="alert">Your request couldn't be sent. Please try again in a moment.</p>}
      <button type="submit" className="lp-btn lp-btn--red lp-wide" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : <>Request a Demo <ArrowRight size={18} aria-hidden /></>}</button>
    </form>
  );
}
