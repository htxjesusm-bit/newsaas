/**
 * SUBSCRIPTION PLANS — display copy. Edit freely, but keep every claim true.
 *
 * Prices charged always come from Stripe (STRIPE_PRICE_<PLAN>_MONTHLY / _ANNUAL, see docs/DEPLOYMENT.md).
 * `listMonthly` is the published list price, shown only while live prices load or when Stripe is not configured;
 * whenever Stripe returns a price, Stripe's price is shown. Keep it equal to what scripts/setup-stripe.mjs creates.
 *
 * Every product module is included in every plan. Plans differ by team size (enforced on the server,
 * api/_lib/plans.ts PLAN_SEATS), support and onboarding. Do not list a plan-only feature unless the software
 * actually restricts it. Plan keys must match api/_lib/plans.ts.
 */
export type PlanKey = 'starter' | 'professional' | 'business';

/** Annual billing charges this many months for twelve (10 = two months free). Keep in sync with the Stripe setup script. */
export const ANNUAL_MONTHS_CHARGED = 10;

export interface Plan {
  key: PlanKey;
  name: string;
  tagline: string;
  blurb: string;
  listMonthly: number;
  seats: number;
  highlight?: boolean;
  features: string[];
}

export const PLANS: Plan[] = [
  {
    key: 'starter', name: 'Starter', tagline: 'Know more. Plan smarter.', listMonthly: 160, seats: 3,
    blurb: 'For smaller contractors who need clear visibility into their infrastructure and projects.',
    features: [
      'Up to 3 team members',
      'Every module included, unlimited projects',
      'Underground utility records with confidence labels',
      'Design screening against recorded utilities',
      'Project mapping, documents and activity history',
      'Optional AI assistant that cites your records',
    ],
  },
  {
    key: 'professional', name: 'Professional', tagline: 'See deeper. Work smarter.', listMonthly: 299, seats: 10, highlight: true,
    blurb: 'For growing contractors running several crews and projects at the same time.',
    features: [
      'Up to 10 team members',
      'Everything in Starter',
      'Office, engineering and field leads in one workspace',
      'Role-based access for every person on the team',
    ],
  },
  {
    key: 'business', name: 'Business', tagline: 'Total visibility. Greater control.', listMonthly: 600, seats: 25,
    blurb: 'For established operations that need company-wide visibility and a faster response from us.',
    features: [
      'Up to 25 team members',
      'Everything in Professional',
      'Company-wide visibility across crews and divisions',
      'Priority support',
    ],
  },
];

export const ENTERPRISE = {
  name: 'Enterprise',
  tagline: 'Infrastructure intelligence without limits.',
  blurb: 'For multi-division and prime contractors with requirements beyond a standard plan.',
  features: ['Custom user limits', 'Custom deployment options', 'Dedicated onboarding', 'Integration planning with your existing systems', 'Dedicated support contact'],
};

type Cell = boolean | string;
/** Comparison table: `true` = included, `false` = not included, string = value. Only list what is really provided. */
export const COMPARISON: { group: string; rows: { label: string; values: [Cell, Cell, Cell, Cell] }[] }[] = [
  { group: 'Team & workspace', rows: [
    { label: 'Team members', values: ['3', '10', '25', 'Custom'] },
    { label: 'Projects', values: ['Unlimited', 'Unlimited', 'Unlimited', 'Unlimited'] },
    { label: 'Roles & permissions (7 roles)', values: [true, true, true, true] },
    { label: 'Separate, secured company workspace', values: [true, true, true, true] },
  ] },
  { group: 'Infrastructure intelligence', rows: [
    { label: 'Mapping & GIS: routes, structures, as-built progress', values: [true, true, true, true] },
    { label: 'Underground utility records with confidence labels', values: [true, true, true, true] },
    { label: 'Design screening against recorded utilities', values: [true, true, true, true] },
    { label: 'Fiber records, splicing & strand tracing', values: [true, true, true, true] },
    { label: 'Readiness checks: permits, rights-of-way, 811 locates', values: [true, true, true, true] },
  ] },
  { group: 'Operations', rows: [
    { label: 'Field work orders & daily reports, offline capable', values: [true, true, true, true] },
    { label: 'Crews, equipment & materials', values: [true, true, true, true] },
    { label: 'Estimating, job costing & change orders', values: [true, true, true, true] },
    { label: 'Inspections, safety & closeout packages', values: [true, true, true, true] },
  ] },
  { group: 'Insight & AI', rows: [
    { label: 'Smart checks that show the rule and numbers behind each alert', values: [true, true, true, true] },
    { label: 'Optional AI assistant with cited sources', values: [true, true, true, true] },
    { label: 'Audit trail of changes', values: [true, true, true, true] },
  ] },
  { group: 'Service', rows: [
    { label: 'Support', values: ['Email', 'Email', 'Priority', 'Dedicated contact'] },
    { label: 'Onboarding', values: ['Self-serve', 'Self-serve', 'Self-serve', 'Dedicated'] },
    { label: 'Custom deployment & integrations', values: [false, false, false, true] },
  ] },
];
