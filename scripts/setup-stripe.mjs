#!/usr/bin/env node
/**
 * One-time Stripe TEST-MODE setup for Ractify. Run from the repo root in your own terminal:
 *
 *   node scripts/setup-stripe.mjs
 *
 * It reads your Stripe key (restricted rk_ or secret sk_; test, or live with --live) from the file .stripe-key (git-ignored, deleted once the key is accepted)
 * or asks for it (input hidden), then:
 *   1. creates (or reuses) the Starter / Professional / Enterprise products with monthly and annual prices,
 *   2. creates (or reuses) the webhook at https://ractify.com/api/stripe/webhook,
 *   3. creates a Customer Portal configuration (cancel at period end, invoices, payment methods),
 *   4. saves STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, the six STRIPE_PRICE_* ids and STRIPE_PORTAL_CONFIGURATION
 *      to the Vercel project linked in .vercel/ using the Vercel CLI: --live writes production only; test mode writes preview,
 *      plus production only while the site is confirmed not live yet.
 * Secrets are never printed. Safe to re-run: existing prices are found by lookup key and reused.
 * Prices default to the official list prices in src/config/plans.ts (USD per month; annual = 10 x monthly):
 *   --starter 150 --professional 300 --business 600
 * LIVE mode (real charges): add --live and use an rk_live_ or sk_live_ key; you are asked to type "yes" before anything is created.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import readline from 'node:readline';
import Stripe from 'stripe';

const APP_URL = 'https://ractify.com';
const EVENTS = ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated',
  'customer.subscription.deleted', 'customer.subscription.paused', 'customer.subscription.resumed',
  'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'invoice.paid', 'invoice.payment_failed', 'invoice.finalized', 'invoice.voided',
  'invoice.marked_uncollectible', 'charge.refunded', 'charge.dispute.created', 'charge.dispute.closed', 'radar.early_fraud_warning.created'];

const args = process.argv.slice(2);
const LIVE = args.includes('--live');
const arg = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return def;
  const n = Number(args[i + 1]);
  if (!Number.isFinite(n) || n <= 0) { console.error(`--${name} must be a positive number of US dollars per month.`); process.exit(1); }
  return n;
};
const PLANS = [
  ['starter', 'Starter', arg('starter', 150)],
  ['professional', 'Professional', arg('professional', 300)],
  ['business', 'Enterprise', arg('business', 600)],
];

const project = JSON.parse(readFileSync('.vercel/project.json', 'utf8'));
if (project.projectName !== 'ractify') { console.error(`This folder is linked to Vercel project "${project.projectName}", not "ractify". Stopping.`); process.exit(1); }

function askHidden(q) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.startsWith(q)) rl.output.write(q); };
    rl.question(q, (a) => { rl.close(); process.stdout.write('\n'); resolve(a.trim()); });
  });
}

// Key source, in order: env var, the file .stripe-key in the repo root (deleted once the key is accepted), or a hidden prompt.
let key = process.env.STRIPE_SECRET_KEY || '';
// Tolerates quotes, spaces, line breaks and a leading "NAME=" around the pasted key.
const clean = (s) => s.replace(/[\s"'`\uFEFF\u200B]/g, '').replace(/^[A-Za-z_]+=/, '');
key = clean(key);
let fromFile = false;
if (!key && existsSync('.stripe-key')) {
  key = clean(readFileSync('.stripe-key', 'utf8'));
  fromFile = !!key;
  console.log(key ? 'Read the key from .stripe-key.' : 'The file .stripe-key is EMPTY on disk. Paste the key into it, save it (Ctrl+S / Cmd+S) and run this again, or paste the key below.');
}
if (!key) key = clean(await askHidden(LIVE
  ? 'Paste your Stripe LIVE key (rk_live_... or sk_live_..., it stays hidden while you paste), then press Enter: '
  : 'Paste your Stripe TEST key (rk_test_... or sk_test_..., it stays hidden while you paste), then press Enter: '));
const RESTRICTED = key.startsWith('rk_');
if (!new RegExp(`^(sk|rk)_${LIVE ? 'live' : 'test'}_`).test(key)) {
  const kind = key.match(/^(sk|rk|pk)_(live|test|org)_/)?.[0];
  console.error(!key ? 'Received: nothing (the paste did not arrive).'
    : kind ? `Received: a key starting with ${kind} (${{ sk: 'secret', rk: 'restricted', pk: 'publishable' }[kind.slice(0, 2)]} key).`
    : `Received: ${key.length} characters that do not start like a Stripe key.`);
  if (fromFile) console.error('The file .stripe-key was kept so you can correct it.');
  console.error(LIVE ? 'Live mode needs a live key (rk_live_... or sk_live_...). Nothing was changed.'
    : /^(sk|rk)_live_/.test(key) ? 'That is a LIVE key. To charge real money, re-run with --live and your prices. Nothing was changed.'
    : 'That is not a usable key (it must start with rk_test_ or sk_test_ or, with --live, rk_live_ or sk_live_). Nothing was changed.');
  process.exit(1);
}

async function stripe(path, params, method) {
  const body = params ? new URLSearchParams(params.flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, String(x)]) : [[k, String(v)]]))) : undefined;
  const res = await fetch(`https://api.stripe.com/v1/${path}`, { method: method ?? (body ? 'POST' : 'GET'), body, headers: { Authorization: `Bearer ${key}` } });
  const json = await res.json();
  if (!res.ok) throw new Error(`Stripe ${path}: ${json.error?.message ?? res.status}`);
  return json;
}

const ask = (q) => new Promise((resolve) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.question(q, (a) => { rl.close(); resolve(a.trim().toLowerCase()); });
});

// Restricted keys: check every permission the setup and the website need before creating anything. The write checks
// address objects that do not exist, so they can never change anything: 403 means the permission is missing.
if (RESTRICTED) {
  const none = 'ractify_permission_check';
  const checks = [
    ['Products: Write', 'GET', 'products?limit=1'], ['Products: Write', 'POST', `products/${none}`, 'name=x'],
    ['Prices: Write', 'GET', 'prices?limit=1'], ['Prices: Write', 'POST', `prices/${none}`, 'nickname=x'],
    ['Webhook Endpoints: Write', 'GET', 'webhook_endpoints?limit=1'], ['Webhook Endpoints: Write', 'POST', `webhook_endpoints/${none}`, 'description=x'],
    ['Customer portal: Write', 'GET', 'billing_portal/configurations?limit=1'], ['Customer portal: Write', 'POST', `billing_portal/configurations/${none}`, 'metadata[x]=x'],
    ['Customer portal: Write', 'POST', 'billing_portal/sessions', `customer=${none}`],
    ['Customers: Write', 'GET', 'customers?limit=1'], ['Customers: Write', 'POST', `customers/${none}`, 'description=x'],
    ['Checkout Sessions: Write', 'GET', 'checkout/sessions?limit=1'], ['Checkout Sessions: Write', 'POST', `checkout/sessions/${none}/expire`, ''],
    ['Subscriptions: Write', 'GET', 'subscriptions?limit=1'], ['Subscriptions: Write', 'POST', `subscriptions/${none}`, 'metadata[x]=x'],
    ['Invoices: Read', 'GET', 'invoices?limit=1'], ['Invoice payments: Read (may be part of Invoices)', 'GET', 'invoice_payments?limit=1'],
    ['Charges: Read', 'GET', 'charges?limit=1'], ['Disputes: Read', 'GET', 'disputes?limit=1'],
  ];
  const missing = new Set();
  for (const [label, method, path, body] of checks) {
    const res = await fetch(`https://api.stripe.com/v1/${path}`, { method, body: body === undefined ? undefined : new URLSearchParams(body), headers: { Authorization: `Bearer ${key}` } });
    if (res.status === 401) { console.error(`Stripe does not accept this key: ${(await res.json()).error?.message ?? 'invalid or expired'}. Nothing was changed.`); process.exit(1); }
    if (res.status === 429 || res.status >= 500) { console.error('Stripe is not answering properly right now. Nothing was changed; try again in a minute.'); process.exit(1); }
    if (res.status === 403) missing.add(label);
  }
  if (missing.size) {
    console.error(`\nThe key works, but it is missing these permissions:\n${[...missing].map((m) => `  - ${m}`).join('\n')}`);
    console.error('In Stripe: Developers > API keys > the "..." next to this key > Edit key. Add them, save, and run this again. Nothing was changed.');
    if (fromFile) console.error('The file .stripe-key was kept, so you do not need to paste the key again.');
    process.exit(1);
  }
  console.log('The key has every permission that could be checked.');
}
if (fromFile) { unlinkSync('.stripe-key'); console.log('Deleted .stripe-key.'); }

// Show which account the key belongs to and ask, so a key from a previous account cannot be saved by mistake.
// A restricted key may not be allowed to read the account; its ID is then taken from the key itself.
const acct = await stripe('account').catch((e) => {
  if (!RESTRICTED) throw e;
  const id = key.match(/^rk_(?:live|test)_5(1[A-Za-z0-9]{15})/)?.[1];
  return { id: id ? `acct_${id}` : '(ID unknown)', unreadable: true };
});
console.log(`\nStripe account: ${acct.settings?.dashboard?.display_name || '(no name)'}  ${acct.id}  (${LIVE ? 'LIVE: real charges' : 'test mode'})`);
if (await ask('Is this the Stripe account Ractify should use? Type "yes" to continue: ') !== 'yes') { console.log('Nothing was changed.'); process.exit(0); }
if (LIVE && acct.unreadable) {
  console.log('This key cannot read whether Stripe has approved live payments. Check the Stripe dashboard: Home must not ask you to verify or finish your account.');
  if (await ask('Does Stripe show that this account can accept live payments? Type "yes" to continue: ') !== 'yes') { console.log('Nothing was changed.'); process.exit(0); }
} else if (LIVE && !acct.charges_enabled) {
  console.error(`Stripe has not enabled live charges on this account yet, so nothing was changed. Still needed: ${(acct.requirements?.currently_due ?? []).join(', ') || 'see the Stripe dashboard'}.`);
  process.exit(1);
}
if (LIVE) {
  console.log('Live prices to create:');
  for (const [, name, monthly] of PLANS) console.log(`  ${name}: $${monthly}/month, $${monthly * 10}/year`);
  const ok = await ask('Type "yes" to create these LIVE prices and save them to Vercel: ') === 'yes';
  if (!ok) { console.log('Nothing was changed.'); process.exit(0); }
}

// Live values go to production only. Test values go to preview, and to production only while the site confirms it is
// still on test keys, so a later test run can never overwrite live payments.
const siteLive = LIVE ? null : await fetch(`${APP_URL}/api/billing/plans`).then((r) => r.json()).then((j) => j.livemode).catch(() => null);
const TARGETS = LIVE ? ['production'] : siteLive === false ? ['preview', 'production'] : ['preview'];
console.log(`Saving to Vercel: ${TARGETS.join(' + ')}`);

// 1. Products and prices, reused by lookup key.
const env = {};
const lookupKeys = PLANS.flatMap(([k]) => [`ractify_${k}_month`, `ractify_${k}_year`]);
const existing = await stripe(`prices?active=true&limit=100&${lookupKeys.map((l) => `lookup_keys[]=${l}`).join('&')}`);
const byLookup = Object.fromEntries(existing.data.map((p) => [p.lookup_key, p]));
const retired = [];
for (const [k, name, monthly] of PLANS) {
  let productId = byLookup[`ractify_${k}_month`]?.product ?? byLookup[`ractify_${k}_year`]?.product;
  if (!productId) productId = (await stripe('products', [['name', `Ractify ${name}`], ['metadata[plan]', k], ['tax_code', 'txcd_10103001']])).id;
  else await stripe(`products/${productId}`, [['name', `Ractify ${name}`], ['metadata[plan]', k], ['tax_code', 'txcd_10103001']]);
  for (const [interval, suffix, amount] of [['month', 'MONTHLY', Math.round(monthly * 100)], ['year', 'ANNUAL', Math.round(monthly * 1000)]]) {
    let price = byLookup[`ractify_${k}_${interval}`];
    if (!price || price.unit_amount !== amount) {
      const old = price;
      price = await stripe('prices', [['product', productId], ['currency', 'usd'], ['unit_amount', amount],
        ['recurring[interval]', interval], ['lookup_key', `ractify_${k}_${interval}`], ['transfer_lookup_key', 'true']]);
      if (old) retired.push(old.id);
    }
    env[`STRIPE_PRICE_${k.toUpperCase()}_${suffix}`] = price.id;
    console.log(`  ${name} ${interval}ly: $${amount / 100}  (${price.id})`);
  }
}

// The site can run on a key with fewer permissions than the one that did this setup.
if (!RESTRICTED) console.log(`\nRecommended: give the website its own limited key (rk_${LIVE ? 'live' : 'test'}_...). Write access: Customers, Checkout Sessions, Subscriptions,
Customer portal. Read access: Products, Prices, Invoices, Invoice payments, Charges, Disputes.`);
const siteKey = RESTRICTED ? key : await askHidden('Paste the limited key, or press Enter to use the same key as above: ') || key;
if (siteKey !== key) {
  const bad = !siteKey.startsWith(LIVE ? 'rk_live_' : 'rk_test_') ? 'it is not a limited key for this mode'
    : await fetch(`https://api.stripe.com/v1/prices/${env.STRIPE_PRICE_STARTER_MONTHLY}`, { headers: { Authorization: `Bearer ${siteKey}` } }).then((r) => (r.ok ? '' : 'it cannot read the prices just created (wrong account, or missing permission)'));
  if (bad) { console.error(`That key was not accepted: ${bad}. Nothing was saved to Vercel; run the script again.`); process.exit(1); }
}
env.STRIPE_SECRET_KEY = siteKey;

// 2. Webhook. Stripe only reveals a signing secret on creation, so an existing Ractify endpoint is replaced.
const url = `${APP_URL}/api/stripe/webhook`;
const hooks = await stripe('webhook_endpoints?limit=100');
for (const h of hooks.data.filter((h) => h.url === url || h.url === 'https://ractify.vercel.app/api/stripe/webhook')) await stripe(`webhook_endpoints/${h.id}`, undefined, 'DELETE');
const hook = await stripe('webhook_endpoints', [['url', url], ['description', 'Ractify'],
  // The version the server's Stripe library is built for, so events always have the shape the code expects.
  ['api_version', Stripe.API_VERSION], ...EVENTS.map((e) => ['enabled_events[]', e])]);
env.STRIPE_WEBHOOK_SECRET = hook.secret;
console.log(`Webhook: ${url}`);

// 3. Customer Portal configuration.
const portal = await stripe('billing_portal/configurations', [
  ['business_profile[headline]', 'Manage your Ractify subscription'],
  ['features[invoice_history][enabled]', 'true'],
  ['features[payment_method_update][enabled]', 'true'],
  ['features[customer_update][enabled]', 'true'],
  ['features[customer_update][allowed_updates][]', ['email', 'name', 'address']],
  ['features[subscription_cancel][enabled]', 'true'],
  ['features[subscription_cancel][mode]', 'at_period_end'],
  // Plans are changed on Ractify's own Billing page, which checks the team fits the new plan. The portal cannot.
  ['features[subscription_update][enabled]', 'false'],
]);
env.STRIPE_PORTAL_CONFIGURATION = portal.id;
console.log('Customer portal configured');

// 4. Save to Vercel. Secrets are typed "secret"; price ids are not secret.
const SECRET = new Set(['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET']);
for (const [name, value] of Object.entries(env)) {
  for (const target of TARGETS) {
    execFileSync('vercel', ['env', 'add', name, '--environment', target, '--type', SECRET.has(name) ? 'secret' : 'config',
      '--value', value, '--yes', '--force'], { stdio: 'ignore' });
  }
  console.log(`Saved ${name} to Vercel (${TARGETS.join(', ')})`);
}
// Old prices stop being sold once Vercel points at the new ones; existing subscriptions keep theirs.
for (const id of retired) await stripe(`prices/${id}`, [['active', 'false']]);
console.log('\nStripe configuration saved. Redeploy and verify checkout.');
