import { handler } from '../_lib/db.js';
import { getStripe } from '../_lib/stripe.js';
import { PLAN_KEYS, envNameFor, priceIdFor } from '../_lib/plans.js';

/** Public: returns real prices read from Stripe for each configured plan/interval. Nothing is hard-coded. */
export default handler(['GET'], async () => {
  const configured = PLAN_KEYS.flatMap((plan) => (['month', 'year'] as const).map((interval) => ({ plan, interval, id: priceIdFor(plan, interval) })));
  const missing = configured.filter((c) => !c.id).map((c) => envNameFor(c.plan, c.interval));
  const prices: Record<string, { amount: number; currency: string }> = {};
  if (process.env.STRIPE_SECRET_KEY) {
    const stripe = getStripe();
    await Promise.all(configured.filter((c) => c.id).map(async (c) => {
      try {
        const p = await stripe.prices.retrieve(c.id as string);
        if (p.active && p.unit_amount != null) prices[`${c.plan}:${c.interval}`] = { amount: p.unit_amount, currency: p.currency };
      } catch { /* price id invalid: treated as unavailable */ }
    }));
  }
  return { prices, missing, stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY), livemode: /^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY ?? '') };
});
