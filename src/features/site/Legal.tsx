import { BRAND } from '@/config/brand';
import { LandingLayout, Pill, useMeta } from '@/features/landing/LandingLayout';

type Kind = 'terms' | 'privacy' | 'acceptable-use';

/**
 * DRAFT OUTLINES ONLY. These are section skeletons with bracketed placeholders, not legal advice and not
 * ready to publish. Have a qualified attorney write the final text (and replace this file) before launch.
 */
const DOCS: Record<Kind, { title: string; sections: [string, string][] }> = {
  terms: {
    title: 'Terms of Service',
    sections: [
      ['Agreement', `These terms govern use of ${BRAND.name} provided by ${BRAND.legalEntity}. [Attorney: define parties, acceptance, and authority to bind a company.]`],
      ['Accounts and company workspaces', '[Attorney: account eligibility, owner responsibilities for users they invite, credential security.]'],
      ['Subscriptions, billing and cancellation', '[Attorney: plans, billing periods, automatic renewal, taxes, price changes, cancellation at period end, refunds policy, failed payments.]'],
      ['Customer data', '[Attorney: customer owns its data; license to host and process it to provide the service; export on request; deletion after termination.]'],
      ['Safety and mapping limitations', 'The service is a records and planning tool. It does not locate underground utilities, does not certify test results, and does not determine whether excavation is safe. Users must follow 811 and applicable damage-prevention laws and verify conditions in the field. [Attorney: review and finalize.]'],
      ['AI features', '[Attorney: optional AI features, accuracy limitations, human review requirement, provider processing.]'],
      ['Acceptable use', 'Use is subject to the Acceptable Use Policy.'],
      ['Warranties, liability and indemnity', '[Attorney: disclaimers, limitation of liability, indemnification. Do not publish without counsel.]'],
      ['Termination', '[Attorney.]'],
      ['Governing law and disputes', '[Attorney: state, venue, arbitration if any.]'],
      ['Changes and contact', '[Attorney: notice of changes.] Contact: [support email].'],
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    sections: [
      ['Who we are', `${BRAND.legalEntity} provides ${BRAND.name}. [Attorney: contact details, address.]`],
      ['Information we collect', 'Account information (name, work email, business name); company records your team enters (projects, maps, field reports, photos, financial records); billing records handled by Stripe; technical data needed to run the service. [Attorney: confirm and complete.]'],
      ['How we use information', '[Attorney: provide the service, support, security, billing, legal obligations.]'],
      ['Service providers', 'Hosting and database (Supabase), application hosting (Vercel), payments (Stripe), map tiles and geocoding provider, AI provider if the optional assistant is enabled, and email delivery. [Attorney: confirm list and data-processing terms.]'],
      ['Location and photos', 'GPS positions and photos are recorded only when a user chooses to capture them. [Attorney.]'],
      ['Data retention and deletion', '[Attorney: retention periods, deletion on account closure, backups.]'],
      ['Security', 'See the Security page for technical safeguards. [Attorney.]'],
      ['Your rights', '[Attorney: state privacy laws applicable to US business customers, e.g. CCPA/CPRA if applicable.]'],
      ['Changes and contact', '[Attorney.]'],
    ],
  },
  'acceptable-use': {
    title: 'Acceptable Use Policy',
    sections: [
      ['Permitted use', 'Managing your company’s construction, network documentation and business records.'],
      ['Prohibited use', 'Accessing other companies’ data, probing or bypassing security, uploading malware, unlawful content or data you have no right to use, and excessive automated requests. [Attorney: complete.]'],
      ['Enforcement', '[Attorney.]'],
    ],
  },
};

export function LegalPage({ kind }: { kind: Kind }) {
  const doc = DOCS[kind];
  useMeta(`${doc.title} | Ractify`, `${doc.title} for Ractify.`);
  return (
    <LandingLayout>
      <section className="lp-page">
        <div className="lp-wrap lp-page__in">
          <Pill color={kind === 'privacy' ? 'blue' : kind === 'terms' ? 'red' : 'green'}>Legal</Pill>
          <h1>{doc.title}</h1>
          <p className="lp-note" role="note"><strong>Draft for legal review. Not in effect.</strong> This page is an outline with placeholders. It must be written or approved by qualified counsel before the service is offered to customers.</p>
          <p style={{ color: '#8a8d99' }}>Last updated: [date]</p>
          {doc.sections.map(([h, t]) => <section key={h}><h2>{h}</h2><p>{t}</p></section>)}
        </div>
      </section>
    </LandingLayout>
  );
}
