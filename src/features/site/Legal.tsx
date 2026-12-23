import { Link } from 'react-router-dom';
import { BRAND } from '@/config/brand';
import { LandingLayout, Pill, useMeta } from '@/features/landing/LandingLayout';

export type LegalKind = 'terms' | 'privacy' | 'refund' | 'cookies' | 'acceptable-use';

/**
 * Ractify's published policies (2026-12-22). They describe how the service actually works: Supabase (accounts and
 * data), Vercel (hosting), Stripe (payments), OpenAI and Anthropic (Ractify AI), Esri, Mapbox and OpenStreetMap (map
 * tiles and search), and browser storage only (no analytics or advertising cookies). Keep them true when the service
 * changes, and have them reviewed by a qualified attorney.
 */
export const LEGAL_UPDATED = 'December 22, 2026';
const NAME = BRAND.name;
const OPERATOR = BRAND.legalEntity;
const contact = <>through our <Link className="link" to="/contact">contact form</Link>{BRAND.supportEmail ? <> or at <a className="link" href={`mailto:${BRAND.supportEmail}`}>{BRAND.supportEmail}</a></> : null}</>;

type Section = [string, React.ReactNode];
const DOCS: Record<LegalKind, { title: string; intro: string; sections: Section[] }> = {
  terms: {
    title: 'Terms of Service',
    intro: `These Terms of Service ("Terms") are an agreement between you and ${OPERATOR} ("${NAME}", "we", "us") for the use of the ${NAME} website, map and Ractify AI (the "Service").`,
    sections: [
      ['1. Accepting these Terms', `By creating an account or using the Service you accept these Terms and our Privacy Policy. If you use the Service for a company, you confirm that you may accept these Terms for that company, and "you" includes the company. You must be at least 18 years old.`],
      ['2. Accounts and workspaces', 'Each company has its own workspace. The owner is responsible for the people they invite, the roles they give them and everything done under the workspace. Keep your password secure and tell us promptly about any unauthorized use.'],
      ['3. Workspace access', 'New customers must select a paid plan. Access to the map, Ractify AI and workspace records begins after payment and subscription status are verified. Creating an account alone does not activate a plan.'],
      ['4. Subscriptions and payment', <>Paid plans are billed in advance, monthly or annually, and renew automatically until cancelled. Payments are processed by Stripe, which may act as the reseller of your purchase and collect applicable sales tax. Prices are shown on the <Link className="link" to="/pricing">Pricing page</Link>; we will give at least 30 days’ notice of a price change, which applies from your next renewal. Upgrades are charged at once for the rest of the period. If a payment fails, access may be suspended until it is paid.</>],
      ['5. Cancellation and refunds', <>You can cancel at any time from the Billing page. A cancellation takes effect at the end of the period already paid for, and you keep access until then. Refunds are described in our <Link className="link" to="/refund-policy">Refund Policy</Link>.</>],
      ['6. Your data', 'You own the data you put into the Service. You give us permission to host, process and display it only to provide, secure and support the Service. You can export your map records at any time. After a workspace is closed we delete its data as described in the Privacy Policy.'],
      ['7. Map and utility information: important safety limits', <>The Service shows records from public sources and from your team. Where no record is published, it can also show estimated pipes, drawn dotted and labeled as estimates. They are laid out from the street map, are not utility records, and may be in the wrong place or not exist. Records may be incomplete, out of date or inaccurate, and positions and depths are approximate. <strong>The Service does not locate underground utilities and is not a substitute for 811 or any legally required locate, survey, potholing or field verification.</strong> Always call 811 before you dig and follow your state’s damage-prevention law. You are solely responsible for decisions about excavation, design and construction.</>],
      ['8. Ractify AI', 'Ractify AI is on for every workspace; an owner or admin can turn it off. AI answers can be wrong or incomplete. They are suggestions to check, not professional, engineering or legal advice, and must not be relied on to decide whether it is safe to dig.'],
      ['9. Acceptable use', <>You must follow our <Link className="link" to="/acceptable-use">Acceptable Use Policy</Link>. Third-party map data is subject to its publishers’ licenses, which are shown with the records.</>],
      ['10. Availability and changes', 'We work to keep the Service available but do not promise it will be uninterrupted or error-free. We may change or improve features. If we make a change that materially reduces the Service, we will tell you in advance where reasonably possible.'],
      ['11. Disclaimer of warranties', 'To the fullest extent permitted by law, the Service and all map, utility and AI information are provided "as is" and "as available", without warranties of any kind, express or implied, including merchantability, fitness for a particular purpose, accuracy and non-infringement.'],
      ['12. Limitation of liability', `To the fullest extent permitted by law, ${NAME} is not liable for indirect, incidental, special, consequential or punitive damages, or for lost profits, revenue or data, or for damage to property or utilities, arising from use of the Service. Our total liability for any claim is limited to the amount you paid us in the 12 months before the claim.`],
      ['13. Indemnity', `You agree to defend and indemnify ${NAME} against claims arising from your excavation or construction work, your data, or your breach of these Terms.`],
      ['14. Suspension and termination', 'You may stop using the Service at any time. We may suspend or close an account that breaks these Terms, does not pay, or puts the Service or others at risk. Sections that by their nature should survive termination do so.'],
      ['15. Governing law', 'These Terms are governed by the laws of the State of Texas, without regard to conflict-of-law rules. Disputes will be heard in the state or federal courts located in Texas, and both parties consent to that jurisdiction.'],
      ['16. Changes to these Terms', 'We may update these Terms. We will post the new version here with a new date and, for material changes, notify account owners by email or in the app before they take effect.'],
      ['17. Contact', <>Questions about these Terms: contact us {contact}.</>],
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    intro: `This Privacy Policy explains what personal information ${OPERATOR} ("${NAME}", "we") collects through the ${NAME} website and Service, how we use it and the choices you have.`,
    sections: [
      ['Information we collect', <><ul>
        <li><strong>Account information:</strong> name, work email, business name, company type, password (stored only as a secure hash by our authentication provider) and the date you accepted our Terms.</li>
        <li><strong>Workspace data:</strong> what your team adds: map records, imports, drawings, photos, notes and, when you choose to capture them, GPS positions.</li>
        <li><strong>Billing information:</strong> plan, billing status and invoices. Card details are entered on Stripe’s page and are never stored by us.</li>
        <li><strong>Ractify AI questions:</strong> the questions you ask and the answers, kept in your workspace history.</li>
        <li><strong>Contact and request forms:</strong> name, company, email and your message.</li>
        <li><strong>Technical data:</strong> IP address, browser and device information and server logs needed to run and secure the Service.</li>
      </ul></>],
      ['How we use it', 'To provide and secure the Service; to create and manage accounts and workspaces; to process payments; to answer your questions and requests; to send service messages (such as password resets and billing notices); to prevent abuse; and to meet legal obligations. We do not sell personal information, share it for cross-context behavioral advertising, or use your workspace data to train AI models.'],
      ['Service providers', <><p>We share information only with providers that process it for us under contract:</p><ul>
        <li>Supabase: accounts, authentication and database.</li>
        <li>Vercel: website and application hosting.</li>
        <li>Stripe: payments, invoices and sales tax.</li>
        <li>OpenAI and Anthropic: Ractify AI answers. A question and the records needed to answer it are sent to generate the answer; these API providers do not use that data to train their models.</li>
        <li>Esri, Mapbox and OpenStreetMap: map imagery, tiles and address search. Your browser requests map tiles from them directly.</li>
      </ul><p>We may also disclose information when required by law, to protect rights and safety, or as part of a merger or sale of the business.</p></>],
      ['Cookies and browser storage', <>We use only storage that is essential to run the Service, and no advertising or analytics cookies. See our <Link className="link" to="/cookie-policy">Cookie Policy</Link>.</>],
      ['Retention', 'We keep account and workspace data while your account is active. When a workspace is closed or deletion is requested, we delete its data within 30 days, except billing records and information we must keep for legal, tax or security reasons. Backups are overwritten on their normal cycle.'],
      ['Your rights and choices', <>Depending on where you live (for example under the California Consumer Privacy Act or other US state laws), you may have the right to know, access, correct, delete or obtain a copy of your personal information, and not to be discriminated against for using these rights. To make a request, use our <Link className="link" to="/data-deletion">data deletion and privacy request form</Link>. We will verify your identity and answer within 45 days. Company owners can also correct information and export map records in the app.</>],
      ['Security', <>Data is encrypted in transit and at rest, access is role-based, and each company’s workspace is separated at the database level. See our <Link className="link" to="/security">Security page</Link>. No system is perfectly secure.</>],
      ['Children', 'The Service is for businesses and is not directed to children under 16. We do not knowingly collect their information.'],
      ['Where data is processed', 'We and our providers process data in the United States.'],
      ['Changes', 'We will post any update here with a new date, and notify account owners of material changes.'],
      ['Contact', <>Privacy questions: contact us {contact}.</>],
    ],
  },
  refund: {
    title: 'Refund Policy',
    intro: `This policy explains when ${NAME} subscription payments are refunded.`,
    sections: [
      ['Payment and activation', 'Review your plan, billing period and total in Stripe Checkout before paying. Your subscription begins after payment is confirmed.'],
      ['Cancelling', 'You can cancel at any time from the Billing page. Cancellation stops the next renewal. Access continues through the paid period.'],
      ['Monthly plans', 'Monthly payments are not refunded for partial months or unused time.'],
      ['Annual plans', 'If you cancel within 14 days of your first annual payment, you may ask for a full refund. After 14 days, annual payments are not refunded for the unused part of the year, and access continues until the year ends.'],
      ['Billing mistakes', 'Duplicate charges, charges after a confirmed cancellation and other billing errors are always refunded in full. Tell us within 60 days of the charge.'],
      ['Downgrades', 'Moving to a smaller plan takes effect as a credit toward your next invoices rather than a cash refund.'],
      ['How refunds are paid', 'Approved refunds go back to the original payment method through Stripe and usually appear within 5 to 10 business days.'],
      ['Your legal rights', 'Nothing in this policy limits any refund right you have under applicable law.'],
      ['Requesting a refund', <>Contact us {contact} with your company name and the date of the charge.</>],
    ],
  },
  cookies: {
    title: 'Cookie Policy',
    intro: `This policy explains the cookies and similar browser storage used by ${NAME}.`,
    sections: [
      ['What we use', <><p>We use only <strong>strictly necessary</strong> storage, which the Service cannot work without:</p><ul>
        <li><strong>Sign-in session</strong> (browser local storage, set by our authentication provider, Supabase): keeps you signed in.</li>
        <li><strong>Preferences</strong> (local storage): such as your coordinate format, your cookie choice and the page to return to after sign-in.</li>
        <li><strong>Offline changes</strong> (browser storage): edits waiting to be sent when the connection returns.</li>
      </ul></>],
      ['What we do not use', 'No advertising cookies, no cross-site tracking and no analytics or marketing cookies.'],
      ['Third parties', 'When you pay, Stripe’s checkout page sets its own cookies for payment security and fraud prevention under Stripe’s privacy policy. Map tiles are loaded from Esri, Mapbox and OpenStreetMap, which receive standard request information such as your IP address.'],
      ['Your choice', 'The cookie banner records your choice. Because we only use strictly necessary storage, the Service works the same either way. If we ever add optional cookies, they will stay off unless you accept them. You can also clear site data in your browser settings; you will then be signed out.'],
      ['Contact', <>Questions: contact us {contact}.</>],
    ],
  },
  'acceptable-use': {
    title: 'Acceptable Use Policy',
    intro: `This policy applies to everyone who uses ${NAME}.`,
    sections: [
      ['Permitted use', 'Researching, planning and documenting underground and aerial infrastructure for your company’s lawful work.'],
      ['You must not', <><ul>
        <li>access or try to access another company’s data, or probe, scan or bypass security;</li>
        <li>upload malware or content you have no right to use, or that is unlawful;</li>
        <li>scrape, bulk-download or resell map data, or make automated requests beyond normal use;</li>
        <li>use the Service or Ractify AI to plan harm to infrastructure or people;</li>
        <li>present Service information as a utility locate or as verified field conditions.</li>
      </ul></>],
      ['Enforcement', 'We may remove content, limit use or suspend accounts that break this policy, and report unlawful activity to the authorities.'],
      ['Reporting', <>Report misuse or security issues {contact}.</>],
    ],
  },
};

export function LegalPage({ kind }: { kind: LegalKind }) {
  const doc = DOCS[kind];
  useMeta(`${doc.title} | Ractify`, `${doc.title} for Ractify.`);
  return (
    <LandingLayout>
      <section className="lp-page">
        <div className="lp-wrap lp-page__in lp-legal">
          <Pill color={kind === 'privacy' || kind === 'cookies' ? 'blue' : kind === 'terms' ? 'red' : 'green'}>Legal</Pill>
          <h1>{doc.title}</h1>
          <p style={{ color: '#8a8d99' }}>Last updated: {LEGAL_UPDATED}</p>
          <p>{doc.intro}</p>
          {doc.sections.map(([h, t]) => <section key={h}><h2>{h}</h2>{typeof t === 'string' ? <p>{t}</p> : t}</section>)}
        </div>
      </section>
    </LandingLayout>
  );
}
