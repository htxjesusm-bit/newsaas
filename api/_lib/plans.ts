import { HttpError } from './stripe.js';

export const PLAN_KEYS = ['starter', 'professional', 'business'] as const;

/** Team members (accepted + pending invitations) allowed per plan. Keep in sync with src/config/plans.ts.
 *  A subscription whose price is not one of the configured plans (e.g. a custom contract) is not capped here. */
export const PLAN_SEATS: Record<string, number> = { starter: 3, professional: 10, business: 25 };
export type PlanKey = (typeof PLAN_KEYS)[number];
export type Interval = 'month' | 'year';

/** Price IDs come only from env vars created from the owner's Stripe dashboard; nothing is hard-coded. */
export function envNameFor(plan: PlanKey, interval: Interval) {
  return `STRIPE_PRICE_${plan.toUpperCase()}_${interval === 'month' ? 'MONTHLY' : 'ANNUAL'}`;
}

export function priceIdFor(plan: PlanKey, interval: Interval): string | undefined {
  return process.env[envNameFor(plan, interval)] || undefined;
}

export function parsePlan(plan: unknown, interval: unknown): { plan: PlanKey; interval: Interval } {
  if (!PLAN_KEYS.includes(plan as PlanKey)) throw new HttpError(400, 'Unknown plan.');
  if (interval !== 'month' && interval !== 'year') throw new HttpError(400, 'Interval must be month or year.');
  return { plan: plan as PlanKey, interval };
}

export function requirePriceId(plan: PlanKey, interval: Interval): string {
  const id = priceIdFor(plan, interval);
  if (!id) throw new HttpError(503, `This billing period is unavailable. Select another option or contact support.`);
  return id;
}

/** Reverse lookup: which plan/interval does a Stripe price id belong to. */
export function planForPrice(priceId: string): { plan: PlanKey; interval: Interval } | null {
  for (const plan of PLAN_KEYS) for (const interval of ['month', 'year'] as const) {
    if (priceIdFor(plan, interval) === priceId) return { plan, interval };
  }
  return null;
}

// Keep the original end date of existing Stripe agreements. Checkout never defers payment.
export const ACTIVE_STATUSES = ['active', 'trialing'] as const;
