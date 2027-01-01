import { Link } from 'react-router-dom';
import { BRAND } from '@/config/brand';
import { LandingLayout, Pill, useMeta } from '@/features/landing/LandingLayout';

export type LegalKind = 'terms' | 'privacy' | 'refund' | 'cookies' | 'acceptable-use';

/**
 * Ractify's published policies (2026-12-22). They describe how the service actually works: Supabase (accounts and
 * data), Vercel (hosting), Stripe (payments), OpenAI (Ractify AI), Esri, Mapbox and OpenStreetMap (map
 * tiles and search), and browser storage only (no analytics or advertising cookies). Keep them true when the service
 * changes, and have them reviewed by a qualified attorney.
 */
export const LEGAL_UPDATED = 'December 27, 2026';
/** The Terms changed on their own. Their "Changes" section promises earlier accounts a notice before a new version applies to them. */
export const TERMS_UPDATED = 'January 1, 2027';
const NAME = BRAND.name;
const OPERATOR = BRAND.legalEntity;
const contact = <>through our <Link className="link" to="/contact">contact form</Link>{BRAND.supportEmail ? <> or at <a className="link" href={`mailto:${BRAND.supportEmail}`}>{BRAND.supportEmail}</a></> : null}</>;

type Section = [string, React.ReactNode];
/** `contents` lists the sections at the top of the page as links. */
interface Doc { title: string; intro: string; sections: Section[]; updated?: string; contents?: boolean }
/** "7. Your data" -> "your-data". The number is left out so that links keep working when sections move. */
const anchor = (heading: string) => heading.replace(/^\d+\.\s*/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** A link to another section of the Terms (src/features/site/legal.test.ts checks that number and section agree). */
const see = (n: number, id: string) => <a className="link" href={`#${id}`}>Section {n}</a>;
const DOCS: Record<LegalKind, Doc> = {
  terms: {
    title: 'Terms of Service',
    updated: TERMS_UPDATED,
    contents: true,
    intro: `These Terms of Service ("Terms") are an agreement between you and ${OPERATOR} ("${NAME}", "we", "us") for the use of the ${NAME} website, map and Ractify AI (the "Service").`,
    sections: [
      ['1. Accepting these Terms', `By creating an account or using the Service you accept these Terms and our Privacy Policy. If you use the Service for a company, you confirm that you may accept these Terms for that company, and "you" includes the company. You must be at least 18 years old.`],
      ['2. Accounts and workspaces', 'Each company has its own workspace. The owner is responsible for the people they invite, the roles they give them and everything done under the workspace. Keep your password secure and tell us promptly about any unauthorized use.'],
      ['3. Workspace access', 'New customers must select a paid plan. Access to the map, Ractify AI and workspace records begins after payment and subscription status are verified. Creating an account alone does not activate a plan.'],
      ['4. Subscriptions and payment', <>
        <p>Paid plans are billed in advance, monthly or annually, and <strong>renew automatically until cancelled</strong>. Payments are processed by Stripe, which may act as the reseller of your purchase and collect applicable sales tax.</p>
        <p>Prices are shown on the <Link className="link" to="/pricing">Pricing page</Link>; we will give at least 30 days’ notice of a price change, which applies from your next renewal. Upgrades are charged at once for the rest of the period. If a payment fails, access may be suspended until it is paid.</p>
      </>],
      ['5. Cancellation and refunds', <>
        <p>You can cancel at any time from the Billing page. A cancellation takes effect at the end of the period already paid for, and you keep access until then.</p>
        <p>Monthly payments are not refunded for partial months. If you cancel within 14 days of your first annual payment, you may ask for a full refund. Billing errors are refunded in full. Our <Link className="link" to="/refund-policy">Refund Policy</Link> has the complete terms and is part of this agreement.</p>
      </>],
      ['6. Your data', <>
        <p>You own the data you put into the Service, and we claim no ownership of it. You give us permission to host, process and display it only to provide, secure and support the Service. We do not use your workspace data to train AI models.</p>
        <p>You confirm that you have the right to upload the data you add. You can export your map records at any time, and you are responsible for keeping the copies your projects, contracts or regulators require. After a workspace is closed we delete its data as described in the <Link className="link" to="/privacy">Privacy Policy</Link>.</p>
      </>],
      ['7. Utility Data, Accuracy & Responsible Use', <>
        <p>Ractify brings together available utility records, infrastructure data and AI-powered analysis to help contractors make informed planning decisions. Our platform provides visibility into data sources, recorded depths and position confidence to support responsible project planning and field verification.</p>
        <p><strong>The Service does not locate underground utilities and is not a substitute for 811 or any legally required locate, survey, potholing or field verification.</strong> Ractify does not designate any area as safe to excavate.</p>

        <h3>Accuracy, completeness and availability</h3>
        <p>Utility records are created by many organizations, at different times and for different purposes. They may be incomplete, out of date or inaccurate, and positions and depths are approximate. Coverage varies by location and by utility type, and records can change or become unavailable. Where the Service shows no record, utilities may still be present, including private lines.</p>

        <h3>Recorded, estimated and field-verified information</h3>
        <p>The Service labels information by what it rests on:</p>
        <dl>
          <div><dt>Recorded</dt><dd>Comes from an identifiable source, such as a public agency, a utility owner or your own team’s files. It shows what the source states and has not necessarily been checked in the field.</dd></div>
          <div><dt>Estimated or possible</dt><dd>Inferred where no record is available. It is not a utility record. “Possible” marks the least certain estimates, where the line may well not exist.</dd></div>
          <div><dt>Field-verified</dt><dd>Supported by documented field evidence, such as observation, survey, locating equipment or physical exposure. It reflects the place and date of that work. Ractify does not perform or certify field verification.</dd></div>
        </dl>
        <p>Position confidence describes the evidence behind a record. It is not a measured tolerance or a guarantee of position.</p>

        <h3>Estimated positions, connections and depths</h3>
        <p>Where no record is published, the Service can show estimated pipes and building connections, drawn dotted and labeled as estimates. They are laid out from the street map and building locations, and may be in the wrong place or not exist.</p>
        <p>Where no depth is on file, the Service can show a typical depth for that type of utility, labeled as estimated. A recorded pipe can therefore appear with an estimated depth. Actual depth can differ at any point, including where the ground has been graded, filled or eroded since installation. Use estimates for early planning only, never to set excavation limits, clearances or bore depths.</p>

        <h3>Third-party data sources and licensing</h3>
        <p>The Service includes data from public agencies, utilities, open-data publishers, community mapping projects and commercial map providers. That data remains subject to its publishers’ rights and licenses, which are shown with the records, and you agree to follow them. Publishers do not endorse {NAME}, and we do not control their data. We may correct, replace or remove a source when its content, license or availability changes.</p>

        <h3>Your responsibilities</h3>
        <p>You are solely responsible for decisions about excavation, design and construction, including work by the people and subcontractors you direct. You agree to:</p>
        <ul>
          <li>follow the damage-prevention, excavation and workplace-safety laws that apply to your work, such as Chapter 251 of the Texas Utilities Code for excavation in Texas;</li>
          <li>have qualified people review Service information before relying on it;</li>
          <li>obtain the permits, surveys, engineering and utility-owner approvals your work requires;</li>
          <li>keep source credits and “estimated” or “possible” labels with any Service information you share.</li>
        </ul>

        <h3>811 and independent field verification</h3>
        <p>Always contact 811 or your state’s notification center before you dig. Give the required notice, wait the required time, confirm the response of each utility owner, and respect the marks and the tolerance zone. Because 811 members generally do not mark privately owned lines, arrange private locating where such lines may be present.</p>
        <p>Confirm the horizontal position and depth of utilities in the field, by potholing, vacuum excavation or another method the law and site conditions call for, before excavation or boring that could affect them. State rules shown in the Service, including on our <Link className="link" to="/call-811">811 rules page</Link>, are general reference; your notification center has the current requirements.</p>

        <h3>Utility strikes, property damage, injuries and delays</h3>
        <p>The parties who plan, direct and perform excavation control the work and site safety. As between you and {NAME}, you are responsible for utility strikes, property damage, injuries, service outages, repair costs, fines and project delays to the extent they arise from your work, your site decisions or a failure to complete required notices and field verification. {see(13, 'limitation-of-liability')} explains the limits on our liability and the exceptions to them.</p>
        <p>If you damage or expose a utility, follow the law and the utility owner’s emergency instructions. If there is a release of gas or hazardous liquid, or any immediate danger, move people to safety and call 911 and the utility owner.</p>
      </>],
      ['8. Ractify AI', <>
        <p>Ractify AI is on for every workspace; an owner or admin can turn it off. It produces answers, summaries and analysis automatically from available records and the information you provide. AI answers can be wrong or incomplete, can misread a source, and can differ when the same question is asked again.</p>
        <p>They are suggestions to check against the cited records, not professional, engineering, surveying or legal advice, and must not be relied on to decide whether it is safe to dig. You are responsible for how you use them.</p>
      </>],
      ['9. Intellectual property', <>
        <p>{NAME} and its licensors own the Service, including its software, design, compiled data, documentation and brand. Your data ({see(6, 'your-data')}) and third-party data ({see(7, 'utility-data-accuracy-responsible-use')}) stay with their owners.</p>
        <p>While your plan is active, we give you a limited, non-exclusive, non-transferable right to use the Service for your company’s lawful work. You may use reports and exports from the Service in your own projects and share them with the people involved in those projects, subject to the publishers’ licenses. You may not copy, resell or reverse engineer the Service, except where the law allows it despite this limit.</p>
      </>],
      ['10. Acceptable use', <p>You must follow our <Link className="link" to="/acceptable-use">Acceptable Use Policy</Link>, which is part of these Terms.</p>],
      ['11. Availability and changes', <>
        <p>We work to keep the Service available but do not promise it will be uninterrupted or error-free. Maintenance, network conditions, security events and outages at hosting, map, AI or data providers can interrupt all or part of it. Keep the plans, locate tickets and records your crews need in the field available outside the Service.</p>
        <p>We may change or improve features. If we make a change that materially reduces the Service, we will tell you in advance where reasonably possible.</p>
      </>],
      ['12. Disclaimer of warranties', <>
        <p><strong>To the fullest extent permitted by law, the Service and all map, utility and AI information are provided “as is” and “as available”, without warranties of any kind, express or implied, including merchantability, fitness for a particular purpose, accuracy, completeness and non-infringement.</strong></p>
        <p>Some laws do not allow certain warranties to be excluded. Where they apply, those warranties remain to the extent the law requires.</p>
      </>],
      ['13. Limitation of liability', <>
        <p><strong>To the fullest extent permitted by law, {NAME} is not liable for indirect, incidental, special, consequential or punitive damages, or for lost profits, revenue or data, project delays, or damage to property or utilities, arising from use of the Service. Our total liability for any claim is limited to the amount you paid us in the 12 months before the claim. These limits apply to claims based on contract, tort (including the negligence of {NAME}), strict liability or any other legal theory.</strong></p>
        <p>These limits do not apply to liability that the law does not allow to be excluded or limited, which can include liability for fraud, gross negligence or willful misconduct. They do not waive consumer-protection rights that cannot be waived, and they do not reduce a refund due under our Refund Policy.</p>
      </>],
      ['14. Indemnity', <>
        <p><strong>You agree to defend and indemnify {NAME} against third-party claims, and the reasonable costs that result from them, to the extent they arise from your excavation or construction work, your data, or your breach of these Terms. This does not cover the part of a claim caused by the negligence, willful misconduct or breach of these Terms of {NAME}.</strong></p>
        <p>We will tell you promptly about a claim, cooperate reasonably at your expense and let you direct the defense. Neither of us may accept a settlement that admits fault or places obligations on the other without the other’s written consent.</p>
      </>],
      ['15. Suspension and termination', 'You may stop using the Service at any time. We may suspend or close an account that breaks these Terms, does not pay, or puts the Service or others at risk. Sections that by their nature should survive termination do so.'],
      ['16. Governing law and disputes', <>
        <p>These Terms are governed by the laws of the State of Texas, without regard to conflict-of-law rules.</p>
        <p>If there is a dispute, contact us first so we can try to resolve it together. Each of us agrees to allow 30 days for this after describing the issue in writing, unless urgent court relief or a filing deadline requires earlier action. Disputes that remain will be heard in the state or federal courts located in Texas, and both parties consent to that jurisdiction.</p>
      </>],
      ['17. Changes to these Terms', <>
        <p>We may update these Terms. We will post the new version here with a new date and, for material changes, notify account owners by email or in the app before they take effect.</p>
        <p>This version applies to accounts created after it was posted. For earlier accounts it takes effect once we have notified the account owner; until then, the previous version continues to apply and is available on request.</p>
      </>],
      ['18. General', 'These Terms, the policies they link to and any written agreement you sign with us are the entire agreement about the Service. If a court finds part of these Terms unenforceable, the rest stays in effect. If we do not enforce a term right away, we can still enforce it later.'],
      ['19. Contact', <p>Questions about these Terms: contact us {contact}.</p>],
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
        <li>OpenAI: Ractify AI answers. A question and the records needed to answer it are sent to generate the answer; OpenAI does not use data sent through its API to train its models.</li>
        <li>Esri, Mapbox and OpenStreetMap: map imagery, tiles and address search. Your browser requests map tiles from them directly.</li>
      </ul><p>We may also disclose information when required by law, to protect rights and safety, or as part of a merger or sale of the business.</p></>],
      ['Cookies and browser storage', <>We use only storage that is essential to run the Service, and no advertising or analytics cookies. See our <Link className="link" to="/cookie-policy">Cookie Policy</Link>.</>],
      ['Retention', 'We keep account and workspace data while your account is active. When a workspace is closed or deletion is requested, we delete its data within 30 days, except billing records and information we must keep for legal, tax or security reasons. Backups are overwritten on their normal cycle.'],
      ['Your rights and choices', <>Depending on where you live (for example under the California Consumer Privacy Act or other US state laws), you may have the right to know, access, correct, delete or obtain a copy of your personal information, and not to be discriminated against for using these rights. To make a request, use our <Link className="link" to="/data-deletion">data deletion and privacy request form</Link>. We will verify your identity and answer within 45 days. Company owners can also correct information and export map records in the app.</>],
      ['Security', <>Data is encrypted in transit and at rest, access is role-based, and each company’s workspace is separated at the database level. No system is perfectly secure.</>],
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
          <Pill>Legal</Pill>
          <h1>{doc.title}</h1>
          <p>Last updated: {doc.updated ?? LEGAL_UPDATED}</p>
          <p>{doc.intro}</p>
          {doc.contents && (
            <nav className="lp-legal__contents" aria-labelledby="contents">
              <h2 id="contents">Contents</h2>
              <ul>{doc.sections.map(([h]) => <li key={h}><a href={`#${anchor(h)}`}>{h}</a></li>)}</ul>
            </nav>
          )}
          {doc.sections.map(([h, t]) => <section key={h} id={anchor(h)}><h2>{h}</h2>{typeof t === 'string' ? <p>{t}</p> : t}</section>)}
        </div>
      </section>
    </LandingLayout>
  );
}
