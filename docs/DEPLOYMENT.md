# Deployment & launch setup

Everything below is manual setup that needs your accounts. Nothing here has been run against your production services.

## 1. Supabase (auth, database, files)
1. Create a project and copy the project URL, anon key and service-role key.
2. Run the migrations in order, using the SQL editor or `supabase db push`:
   `supabase/migrations/20261212000001_base.sql`, then `20261212000002_records_security.sql`.
   They are safe to re-run. They create the tenant tables, row-level security, invitations, audit log and the private `company-files` bucket.
3. In **Authentication → URL configuration**:
   - Site URL: `https://your-domain.com`
   - Redirect URLs: `https://your-domain.com/auth/callback`, `https://your-domain.com/auth/confirm`, `https://your-domain.com/reset-password`, and the same paths for your Vercel preview domain if you test there.
4. Email templates: **optional; the defaults work.** With Supabase's default templates, email links go to `/auth/callback` (sign-up, magic link) and `/reset-password` (password reset, team invites), and work when opened in the same browser. If the link is opened on another device, the email still gets verified and the person is asked to sign in.
   Later, for links that sign people in on any device, switch each template's link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=<email|invite|recovery|email_change>`. The `/auth/confirm` page already supports this.
5. In **Authentication → SMTP**, configure a real email sender. The built-in sender is heavily rate-limited.
6. Keep "Confirm email" enabled.

## 2. Stripe (subscriptions), test mode until you approve live
1. Run `node scripts/setup-stripe.mjs` (add `--live` for real charges). It creates the Starter ($150), Professional ($300) and Enterprise ($600; internal key `business`) monthly plans, annual prices at 10× monthly, the webhook and the customer portal, and saves every value to Vercel. `--live` writes Vercel Production only. Test mode writes Preview, and also Production while the site is not live yet.
2. **Switching to another Stripe account:** run the same script with the new account's key. It prints the account name and id and asks before changing anything. Then redeploy. Nothing in the old account is touched. Its customers are replaced at their next checkout; its subscriptions do not move, so paying customers there must keep being billed there until they subscribe again (or Stripe migrates them).
3. **Negotiated prices:** in Stripe, add a price to the matching Ractify product and create the customer's subscription with it (the customer exists once they have opened checkout), or give them a coupon or promotion code. The plan comes from the product's `plan` metadata (`starter`, `professional`, `business`), so no code changes. Set `plan` on the price to override it.
4. Plan switching stays off in the Stripe portal, because only the Billing page checks seat limits.
5. Test with card `4242 4242 4242 4242`. Check that access starts after checkout, and stops after a canceled subscription ends.
6. Go live only after explicit approval: swap in live keys, live price IDs and the live webhook secret.

## 3. Vercel
Set every variable from `.env.example` for Production (and Preview if used), then redeploy.
Current project findings: the Supabase variables, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_*` and `APP_URL` were missing as of 2026-12-12.
`NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` is unused by this app and can be removed.
Recommended: add a Vercel Firewall rate-limit rule on `/api/*`. The built-in limits are per-instance and best-effort.

## 4. Map provider
Set `VITE_MAPBOX_TOKEN` to a public token restricted to your domain. Without it, the map uses public OpenStreetMap and Esri tiles, which are not licensed for commercial products.

## 5. Before taking real customers
- Replace the draft Terms, Privacy and Acceptable Use pages (`src/features/site/Legal.tsx`) with attorney-approved text.
- Set the brand variables (see `docs/BRANDING.md`) and add real screenshots.
- Run `npm test` and `npm run test:e2e`, then do one full manual pass on a preview deployment: sign up, verify email, create a company, check out with the test card, invite a second user, create a project.
