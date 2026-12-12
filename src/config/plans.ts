/**
 * SUBSCRIPTION PLANS — display copy only. Edit freely.
 * Prices are never hard-coded: they are read live from Stripe using the price IDs in the server
 * environment variables STRIPE_PRICE_<PLAN>_MONTHLY / STRIPE_PRICE_<PLAN>_ANNUAL (see docs/DEPLOYMENT.md).
 * Plan keys must match api/_lib/plans.ts. Usage limits are not enforced by the software; do not
 * advertise limits here unless you add enforcement.
 */
export type PlanKey = 'starter' | 'professional' | 'enterprise';

export const PLANS: { key: PlanKey; name: string; blurb: string; features: string[]; highlight?: boolean }[] = [
  { key: 'starter', name: 'Starter', blurb: 'For small contractors getting organized.',
    features: ['Company dashboard', 'Projects, planning & readiness', 'Mapping & GIS', 'Fiber records & splicing', 'Field operations & daily reports'] },
  { key: 'professional', name: 'Professional', blurb: 'For growing contractors running several crews.', highlight: true,
    features: ['Everything in Starter', 'Crews, equipment & materials', 'Estimating & job costing', 'Quality, safety & closeout packages', 'Smart checks'] },
  { key: 'enterprise', name: 'Enterprise', blurb: 'For multi-division operations.',
    features: ['Everything in Professional', 'Optional AI assistant', 'Priority onboarding and support'] },
];
