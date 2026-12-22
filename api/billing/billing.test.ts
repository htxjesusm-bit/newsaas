import { Readable } from 'node:stream';
import Stripe from 'stripe';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The real route handlers against an in-memory database and a fake Stripe account. */
type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  failWrites: new Set<string>(),
  stripe: {} as Record<string, unknown>,
}));
const PK: Record<string, string> = { subscriptions: 'company_id', billing_customers: 'company_id', payment_events: 'id', stripe_events: 'id' };

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { getUser: async (t: string) => (t === 'bad' ? { data: {}, error: {} } : { data: { user: { id: t, email: `${t}@example.com` } }, error: null }) },
    from: (name: string) => {
      const rows = () => (h.tables[name] ??= []);
      const tests: ((r: Row) => boolean)[] = [];
      let write: null | (() => { error: unknown }) = null;
      const hit = () => rows().filter((r) => tests.every((t) => t(r)));
      const fail = () => (h.failWrites.delete(name) ? { error: { message: 'write failed' } } : null);
      const q: Record<string, unknown> = {
        select: () => q,
        order: () => q,
        limit: () => q,
        eq: (c: string, v: unknown) => { tests.push((r) => r[c] === v); return q; },
        neq: (c: string, v: unknown) => { tests.push((r) => r[c] !== v); return q; },
        is: (c: string, v: unknown) => { tests.push((r) => (r[c] ?? null) === v); return q; },
        gt: (c: string, v: string) => { tests.push((r) => String(r[c]) > v); return q; },
        in: (c: string, v: unknown[]) => { tests.push((r) => v.includes(r[c])); return q; },
        maybeSingle: async () => ({ data: hit()[0] ?? null, error: null }),
        insert: async (row: Row) => {
          const f = fail(); if (f) return f;
          if (rows().some((r) => r[PK[name]] === row[PK[name]])) return { error: { code: '23505' } };
          rows().push(row); return { error: null };
        },
        upsert: async (row: Row) => {
          const f = fail(); if (f) return f;
          const old = rows().find((r) => r[PK[name]] === row[PK[name]]);
          if (old) Object.assign(old, row); else rows().push({ ...row });
          return { error: null };
        },
        update: (v: Row) => { write = () => { hit().forEach((r) => Object.assign(r, v)); return { error: null }; }; return q; },
        then: (ok: (v: unknown) => unknown) => Promise.resolve(write ? write() : { data: hit(), count: hit().length, error: null }).then(ok),
      };
      return q;
    },
  }),
}));
vi.mock('../_lib/stripe.js', async (orig) => ({ ...(await orig<object>()), getStripe: () => h.stripe }));

const SECRET = 'whsec_unit';
Object.assign(process.env, {
  SUPABASE_URL: 'http://localhost', SUPABASE_SERVICE_ROLE_KEY: 'x', APP_URL: 'https://app.test', STRIPE_WEBHOOK_SECRET: SECRET,
  STRIPE_PRICE_STARTER_MONTHLY: 'price_s', STRIPE_PRICE_PROFESSIONAL_MONTHLY: 'price_p', STRIPE_PRICE_BUSINESS_ANNUAL: 'price_by',
});
const { default: webhook } = await import('../stripe/webhook');
const { default: checkout } = await import('./checkout');
const { default: change } = await import('./change');
const { default: cancel } = await import('./cancel');
const { default: portal } = await import('./portal');
const { default: status } = await import('./status');

const sdk = new Stripe('sk_test_unit');
const missing = (param = 'id') => Object.assign(new Error('No such object'), { code: 'resource_missing', statusCode: 404, param });
let subs: Record<string, Row>, invoices: Record<string, Row>, charge: Row, disputes: Row[], openSessions: string[];
const fn = { update: vi.fn(), create: vi.fn(), expire: vi.fn(), newCustomer: vi.fn(), portal: vi.fn(), product: vi.fn() };

const sub = (id: string, over: Row = {}, price: Row = { id: 'price_s', recurring: { interval: 'month' }, product: 'prod_s' }) =>
  ({ id, customer: 'cus_1', status: 'active', latest_invoice: { status: 'paid', amount_paid: 15000 }, metadata: {}, cancel_at_period_end: false, items: { data: [{ id: 'si_1', price, current_period_end: 1_900_000_000 }] }, ...over });
const invoice = (id: string, over: Row = {}) => ({ id, customer: 'cus_1', status: 'paid', amount_paid: 15000, amount_due: 15000, currency: 'usd', created: 1_800_000_000, lines: { data: [] }, ...over });
const row = (t: string, i = 0) => h.tables[t]?.[i] as Row;

async function call(route: unknown, body: Row, token = 'ann') {
  const out = { status: 200, body: {} as Row };
  const res = { writableEnded: false, setHeader: () => res, status: (s: number) => { out.status = s; return res; }, json: (b: Row) => { out.body = b; res.writableEnded = true; return res; }, end: () => res };
  const method = route === status ? 'GET' : 'POST';
  await (route as (a: unknown, b: unknown) => Promise<unknown>)({ method, headers: { authorization: `Bearer ${token}` }, body, query: body }, res);
  return out;
}
let n = 0;
async function send(type: string, object: Row, opts: { id?: string; created?: number; secret?: string } = {}) {
  const payload = JSON.stringify({ id: opts.id ?? `evt_${++n}`, object: 'event', type, created: opts.created ?? 1000 + n, data: { object } });
  const sig = sdk.webhooks.generateTestHeaderString({ payload, secret: opts.secret ?? SECRET });
  const out = { status: 0, body: {} as Row };
  const res = { status: (s: number) => { out.status = s; return res; }, json: (b: Row) => { out.body = b; return res; }, setHeader: () => res, end: () => res };
  await webhook(Object.assign(Readable.from([Buffer.from(payload)]), { method: 'POST', headers: { 'stripe-signature': sig } }) as never, res as never);
  return out;
}

beforeEach(() => {
  vi.restoreAllMocks(); Object.values(fn).forEach((f) => f.mockReset());
  vi.spyOn(console, 'info').mockImplementation(() => undefined); vi.spyOn(console, 'error').mockImplementation(() => undefined);
  h.failWrites.clear();
  h.tables = {
    companies: [{ id: 'co_1', name: 'Acme Fiber' }, { id: 'co_2', name: 'Other' }],
    company_members: [{ company_id: 'co_1', user_id: 'ann', role: 'owner' }, { company_id: 'co_2', user_id: 'bob', role: 'owner' }, { company_id: 'co_1', user_id: 'vic', role: 'viewer' }],
    billing_customers: [{ company_id: 'co_1', stripe_customer_id: 'cus_1' }],
  };
  subs = {}; invoices = {}; charge = {}; disputes = []; openSessions = [];
  fn.expire.mockResolvedValue({});
  fn.create.mockResolvedValue({ url: 'https://checkout.test/new' });
  fn.newCustomer.mockResolvedValue({ id: 'cus_new' });
  fn.update.mockImplementation(async (id: string, p: Row) => { if (!subs[id]) throw missing(); if ('cancel_at_period_end' in p) subs[id].cancel_at_period_end = p.cancel_at_period_end; const it = (p.items as Row[])?.[0]; if (it) (subs[id].items as { data: Row[] }).data[0].price = { id: it.price, recurring: { interval: 'month' } }; return subs[id]; });
  fn.portal.mockResolvedValue({ url: 'https://portal.test' });
  h.stripe = {
    webhooks: sdk.webhooks,
    subscriptions: { retrieve: async (id: string) => { if (!subs[id]) throw missing(); return subs[id]; }, update: fn.update, list: async ({ customer }: Row) => ({ data: Object.values(subs).filter((s) => s.customer === customer) }) },
    invoices: { retrieve: async (id: string) => invoices[id] },
    charges: { retrieve: async () => charge }, disputes: { list: async () => ({ data: disputes }) },
    invoicePayments: { list: async () => ({ data: [{ invoice: 'in_1' }] }) },
    customers: { retrieve: async (id: string) => { if (id !== 'cus_1') throw missing('customer'); return { id }; }, create: fn.newCustomer },
    checkout: { sessions: { create: fn.create, expire: fn.expire, list: async () => ({ data: openSessions.map((id) => ({ id })) }) } },
    billingPortal: { sessions: { create: fn.portal } },
    prices: { retrieve: async (id: string) => ({ id, product: { id: `prod_${id}`, tax_code: id === 'price_s' ? null : 'txcd_10103001' } }) },
    products: { update: fn.product },
  };
});

describe('webhook', () => {
  it('rejects a signature made with another account\'s secret', async () => {
    expect((await send('customer.subscription.created', sub('sub_1'), { secret: 'whsec_old' })).status).toBe(400);
    expect(h.tables.subscriptions).toBeUndefined();
  });
  it('checkout, renewal and cancellation keep the row and access in step', async () => {
    subs.sub_1 = sub('sub_1');
    expect((await send('checkout.session.completed', { mode: 'subscription', subscription: 'sub_1' })).status).toBe(200);
    expect(row('subscriptions')).toMatchObject({ company_id: 'co_1', stripe_customer_id: 'cus_1', price_id: 'price_s', plan: 'starter', billing_interval: 'month', status: 'active' });
    expect((await call(status, { companyId: 'co_1' })).body).toMatchObject({ hasAccess: true, access: 'subscription' });
    (subs.sub_1.items as { data: Row[] }).data[0].current_period_end = 1_950_000_000; // renewed
    await send('customer.subscription.updated', subs.sub_1);
    expect(row('subscriptions').current_period_end).toBe(new Date(1_950_000_000_000).toISOString());
    subs.sub_1.status = 'canceled';
    await send('customer.subscription.deleted', subs.sub_1);
    expect((await call(status, { companyId: 'co_1' })).body).toMatchObject({ hasAccess: false });
  });
  it('processes a repeated event once, and retries one whose work failed', async () => {
    subs.sub_1 = sub('sub_1');
    h.failWrites.add('subscriptions');
    expect((await send('customer.subscription.created', subs.sub_1, { id: 'evt_a' })).status).toBe(500);
    expect((await send('customer.subscription.created', subs.sub_1, { id: 'evt_a' })).body).toEqual({ received: true });
    expect(row('subscriptions').status).toBe('active');
    expect((await send('customer.subscription.created', subs.sub_1, { id: 'evt_a' })).body).toMatchObject({ duplicate: true });
  });
  it('a late event carrying old data does not bring it back', async () => {
    subs.sub_1 = sub('sub_1', { status: 'canceled' });
    await send('customer.subscription.deleted', subs.sub_1, { created: 5000 });
    await send('customer.subscription.updated', sub('sub_1'), { created: 5000 }); // same second, stale payload
    expect(row('subscriptions').status).toBe('canceled');
  });
  it('a different, inactive subscription does not replace the active one', async () => {
    subs.sub_1 = sub('sub_1'); subs.sub_2 = sub('sub_2', { status: 'incomplete_expired' });
    await send('customer.subscription.created', subs.sub_1);
    await send('customer.subscription.updated', subs.sub_2);
    expect(row('subscriptions').stripe_subscription_id).toBe('sub_1');
  });
  it('a negotiated price gets its plan from the product, with no code change', async () => {
    subs.sub_1 = sub('sub_1', {}, { id: 'price_custom', metadata: {}, recurring: { interval: 'year' }, product: { id: 'prod_p', metadata: { plan: 'professional' } } });
    await send('customer.subscription.created', subs.sub_1);
    expect(row('subscriptions')).toMatchObject({ plan: 'professional', billing_interval: 'year', price_id: 'price_custom' });
  });
  it('failed, then paid, then a late failed event: stays paid', async () => {
    invoices.in_1 = invoice('in_1', { status: 'open' });
    await send('invoice.payment_failed', invoices.in_1);
    expect(row('payment_events')).toMatchObject({ company_id: 'co_1', status: 'failed' });
    await send('invoice.finalized', invoices.in_1);
    expect(row('payment_events').status).toBe('failed');
    invoices.in_1 = invoice('in_1');
    await send('invoice.paid', invoices.in_1);
    await send('invoice.payment_failed', invoice('in_1', { status: 'open' }));
    expect(row('payment_events').status).toBe('paid');
  });
  it('shows refunds and disputes on the invoice, and a late paid event keeps them', async () => {
    invoices.in_1 = invoice('in_1');
    charge = { id: 'ch_1', payment_intent: 'pi_1', amount_refunded: 500, refunded: false };
    await send('charge.refunded', charge);
    expect(row('payment_events').status).toBe('partially_refunded');
    charge = { id: 'ch_1', payment_intent: 'pi_1', amount_refunded: 0, refunded: false, disputed: true };
    disputes = [{ status: 'needs_response' }];
    await send('charge.dispute.created', { charge: 'ch_1' });
    await send('invoice.paid', invoices.in_1);
    expect(row('payment_events').status).toBe('disputed');
    disputes = [{ status: 'won' }];
    await send('charge.dispute.closed', { charge: 'ch_1' });
    expect(row('payment_events').status).toBe('paid');
  });
});

describe('checkout', () => {
  const buy = (token?: string) => call(checkout, { companyId: 'co_1', plan: 'starter', interval: 'month' }, token);
  it('gives a product without a tax code the SaaS code before checkout (Managed Payments needs one)', async () => {
    fn.product.mockClear();
    await buy();
    expect(fn.product).toHaveBeenCalledWith('prod_price_s', { tax_code: 'txcd_10103001' });
    expect(fn.product.mock.invocationCallOrder[0]).toBeLessThan(fn.create.mock.invocationCallOrder.at(-1)!);
  });
  it('sends the plan price for the caller\'s own company and grants nothing yet', async () => {
    expect(await buy()).toMatchObject({ status: 200, body: { url: 'https://checkout.test/new' } });
    expect(fn.create.mock.calls[0][0].subscription_data).toEqual({ metadata: { company_id: 'co_1' } });
    expect(fn.create.mock.calls[0][0]).toMatchObject({ payment_method_collection: 'always', customer: 'cus_1', line_items: [{ price: 'price_s', quantity: 1 }], client_reference_id: 'co_1' });
    expect((await call(status, { companyId: 'co_1' })).body).toMatchObject({ hasAccess: false });
  });
  it('is refused to other companies, to non-billing roles and without sign-in', async () => {
    expect((await buy('bob')).status).toBe(403);
    expect((await buy('vic')).status).toBe(403);
    expect((await buy('bad')).status).toBe(401);
    expect((await call(status, { companyId: 'co_1' }, 'bob')).status).toBe(403);
    expect((await call(portal, { companyId: 'co_1' }, 'bob')).status).toBe(403);
    expect(fn.create).not.toHaveBeenCalled();
  });
  it('refuses a second subscription even when the webhook has not arrived, and saves the first', async () => {
    subs.sub_1 = sub('sub_1');
    expect((await buy()).status).toBe(409);
    expect(row('subscriptions').stripe_subscription_id).toBe('sub_1');
    expect(fn.create).not.toHaveBeenCalled();
  });
  it('closes older open checkout pages', async () => {
    openSessions = ['cs_old'];
    expect((await buy()).status).toBe(200);
    expect(fn.expire).toHaveBeenCalledWith('cs_old');
  });
  it('after a Stripe account switch, makes a new customer and ignores the old subscription without deleting it', async () => {
    h.tables.billing_customers = [{ company_id: 'co_1', stripe_customer_id: 'cus_oldacct' }];
    h.tables.subscriptions = [{ company_id: 'co_1', stripe_subscription_id: 'sub_oldacct', stripe_customer_id: 'cus_oldacct', status: 'active', plan: 'starter' }];
    expect((await buy()).status).toBe(200);
    expect(fn.newCustomer.mock.calls[0][0]).toMatchObject({ name: 'Acme Fiber', metadata: { company_id: 'co_1' } });
    expect(fn.create.mock.calls[0][0]).toMatchObject({ customer: 'cus_new' });
    expect(row('subscriptions').stripe_subscription_id).toBe('sub_oldacct');
  });
});

describe('payment confirmation', () => {
  it.each([null, { status: 'open', amount_paid: 0 }, { status: 'paid', amount_paid: 0 }])('denies access without a settled first payment (%j)', async (latest_invoice) => {
    subs.sub_1 = sub('sub_1', { latest_invoice });
    await send('checkout.session.completed', { mode: 'subscription', subscription: 'sub_1' });
    expect((await call(status, { companyId: 'co_1' })).body.hasAccess).toBe(false);
    invoices.in_1 = invoice('in_1', { parent: { subscription_details: { subscription: 'sub_1' } } });
    subs.sub_1.latest_invoice = invoices.in_1;
    await send('invoice.paid', invoices.in_1);
    expect((await call(status, { companyId: 'co_1' })).body.hasAccess).toBe(true);
  });
  it('rejects new subscriptions with deferred billing', async () => {
    subs.sub_1 = sub('sub_1', { status: 'trialing' });
    await send('customer.subscription.created', subs.sub_1);
    expect((await call(status, { companyId: 'co_1' })).body.hasAccess).toBe(false);
  });
});

describe('change, cancel and portal', () => {
  const to = (plan: string, interval = 'month') => call(change, { companyId: 'co_1', plan, interval });
  beforeEach(async () => { subs.sub_1 = sub('sub_1'); await send('customer.subscription.created', subs.sub_1); });
  it('an upgrade is invoiced now and shows at once', async () => {
    expect((await to('professional')).status).toBe(200);
    expect(fn.update.mock.calls[0][1]).toMatchObject({ proration_behavior: 'always_invoice', payment_behavior: 'error_if_incomplete' });
    expect(row('subscriptions').plan).toBe('professional');
  });
  it('a failed upgrade payment changes nothing', async () => {
    fn.update.mockRejectedValueOnce(Object.assign(new Error('declined'), { statusCode: 402 }));
    expect((await to('professional')).status).toBe(402);
    expect(row('subscriptions').plan).toBe('starter');
  });
  it('refuses a plan too small for the team', async () => {
    for (let i = 0; i < 4; i++) h.tables.company_members.push({ company_id: 'co_1', user_id: `u${i}`, role: 'viewer' });
    expect((await to('starter')).status).toBe(409);
    expect(fn.update).not.toHaveBeenCalled();
  });
  it('a subscription from an earlier Stripe account goes to a new checkout', async () => {
    delete subs.sub_1;
    expect((await to('professional')).body).toMatchObject({ url: 'https://checkout.test/new' });
  });
  it('cancels at period end, keeps access, and resumes', async () => {
    await call(cancel, { companyId: 'co_1' });
    expect(row('subscriptions')).toMatchObject({ cancel_at_period_end: true, status: 'active' });
    await call(cancel, { companyId: 'co_1', resume: true });
    expect(row('subscriptions').cancel_at_period_end).toBe(false);
  });
  it('opens the portal for the company\'s own customer', async () => {
    expect((await call(portal, { companyId: 'co_1' })).body).toEqual({ url: 'https://portal.test' });
    expect(fn.portal.mock.calls[0][0]).toMatchObject({ customer: 'cus_1' });
  });
});
