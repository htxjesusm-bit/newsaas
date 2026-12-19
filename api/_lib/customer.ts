import { createHash } from 'node:crypto';
import { db } from './db.js';
import { getStripe } from './stripe.js';

/** False only when Stripe says the customer is gone or belongs to another mode. Any other error is thrown. */
async function customerExists(id: string): Promise<boolean> {
  try {
    return !(await getStripe().customers.retrieve(id)).deleted;
  } catch (e) {
    if ((e as { code?: string }).code === 'resource_missing') return false;
    throw e;
  }
}

export async function getOrCreateCustomer(companyId: string, email?: string, name?: string) {
  const { data } = await db().from('billing_customers').select('stripe_customer_id').eq('company_id', companyId).maybeSingle();
  if (data) {
    const saved = data.stripe_customer_id as string;
    if (await customerExists(saved)) return saved;
    // Saved under another Stripe mode (test vs live) or deleted in Stripe: replace it below.
  }
  // Same key for a repeated or simultaneous request, so one company never gets two Stripe customers.
  const idempotencyKey = `customer:${createHash('sha256').update(JSON.stringify([companyId, data?.stripe_customer_id ?? null, email, name])).digest('hex')}`;
  const customer = await getStripe().customers.create({ email, name, metadata: { company_id: companyId } }, { idempotencyKey });
  const { error } = await db().from('billing_customers').upsert({ company_id: companyId, stripe_customer_id: customer.id });
  if (error) throw error;
  return customer.id;
}

export async function currentSubscription(companyId: string) {
  const { data, error } = await db().from('subscriptions').select('*').eq('company_id', companyId).maybeSingle();
  if (error) throw error;
  return data as null | {
    stripe_subscription_id: string; stripe_customer_id: string; status: string; plan: string | null;
    billing_interval: string | null; cancel_at_period_end: boolean; current_period_end: string | null;
  };
}

/** Seats in use: members plus open (unaccepted) invitations, optionally ignoring one invite address being replaced. */
export async function seatsUsed(companyId: string, replacingEmail?: string): Promise<number> {
  const { count: members } = await db().from('company_members').select('user_id', { count: 'exact', head: true }).eq('company_id', companyId);
  let q = db().from('company_invitations').select('id', { count: 'exact', head: true }).eq('company_id', companyId).is('accepted_at', null).gt('expires_at', new Date().toISOString());
  if (replacingEmail) q = q.neq('email', replacingEmail);
  const { count: invites } = await q;
  return (members ?? 0) + (invites ?? 0);
}
