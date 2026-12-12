import { db } from './db.js';
import { getStripe } from './stripe.js';

export async function getOrCreateCustomer(companyId: string, email?: string, name?: string) {
  const { data } = await db().from('billing_customers').select('stripe_customer_id').eq('company_id', companyId).maybeSingle();
  if (data) return data.stripe_customer_id as string;
  const customer = await getStripe().customers.create({ email, name, metadata: { company_id: companyId } });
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
