import { appUrl, BILLING_ROLES, handler, requireMember } from '../_lib/db.js';
import { getStripe, HttpError } from '../_lib/stripe.js';
import { currentSubscription } from '../_lib/customer.js';
import { db } from '../_lib/db.js';
import { isMissing } from '../_lib/billingSync.js';

export default handler(['POST'], async (req) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const m = await requireMember(req, body.companyId, BILLING_ROLES);
  const { data } = await db().from('billing_customers').select('stripe_customer_id').eq('company_id', m.companyId).maybeSingle();
  const sub = await currentSubscription(m.companyId);
  const customer = data?.stripe_customer_id ?? sub?.stripe_customer_id;
  if (!customer) throw new HttpError(404, 'No billing account yet. Subscribe to a plan first.');
  try {
    const s = await getStripe().billingPortal.sessions.create({
      customer,
      return_url: `${appUrl(req)}/billing`,
      // Created by scripts/setup-stripe.mjs; when unset, Stripe uses the dashboard's default portal configuration.
      ...(process.env.STRIPE_PORTAL_CONFIGURATION ? { configuration: process.env.STRIPE_PORTAL_CONFIGURATION } : {}),
    });
    return { url: s.url };
  } catch (e) {
    // A customer saved under an earlier Stripe account is replaced at the next checkout.
    if (isMissing(e) && (e as { param?: string }).param === 'customer') throw new HttpError(404, 'No billing account yet. Subscribe to a plan first.');
    console.error('portal failed', e);
    throw new HttpError(503, 'The Stripe Customer Portal is not configured. Save a portal configuration in the Stripe dashboard (Settings, Billing, Customer portal).');
  }
});
