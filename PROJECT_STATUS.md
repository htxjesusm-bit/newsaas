# PROJECT_STATUS (updated 2026-12-13)

## 1. Completed work
- **Demo removed.** No demo mode, sample companies, fake people, fake projects or fake figures in the app or on the website. Sample datasets now live only in `src/test/fixtures/` for unit tests and are not in the production bundle (bundle scanned and confirmed clean). Without Supabase configuration the app shows "Not configured". The only exception is an empty, dev-only test workspace (`VITE_LOCAL_TEST=1`), which production builds strip out.
- **Empty states.** A new company sees a "Get started" checklist (employees → crews → first project → invite team). Every module shows a proper empty state. New companies can assign themselves as project manager right away; this was broken before.
- **Public website** (`src/features/site/`):
  - Pages: home, features, who it's for, pricing (live Stripe prices), FAQ, contact, security, with sign up / sign in navigation and a footer.
  - Draft Terms, Privacy and Acceptable Use pages, clearly marked "not in effect".
  - Branding is neutral and configurable through `VITE_BRAND_*` (see `docs/BRANDING.md`).
- **Accounts** (Supabase): sign-up, email verification (PKCE plus cross-device token-hash links), sign-in, forgot/reset password, sign-out, protected routes, company onboarding, owner role, consent-based employee invitations, 7 roles.
- **Billing** (Stripe):
  - Pricing → signup → company → checkout carries the chosen plan through.
  - Subscription status, cancel, customer portal.
  - The webhook ignores out-of-order events. One trial per person.
  - Access is enforced server-side and in database row-level security.
- **Multi-company:**
  - Every record is scoped to its company by Postgres row-level security (membership, role, subscription), with a private file bucket per company and an audit log.
  - Company name and logo can be set per company.
- **App modules now real and routed:**
  - Finance: overview, budgets, job costs, change orders, billing & retainage, cost library, CSV export.
  - Quality & Safety: inspections (failed items create deficiencies), deficiency correct/verify flow, safety incidents, closeout checklist with customer acceptance and print/PDF.
  - Projects can be archived/restored, and deleted with typed confirmation (only when they have no linked records).
  - Dashboard money figures (backlog, receivables, monthly performance) are calculated from records.
- **AI assistant** (`api/ai/assistant.ts`):
  - Uses the official Anthropic SDK with model `claude-opus-5-5`, with refusal fallbacks set to "default".
  - Off until a company owner or admin turns it on.
  - Sends only records the user's role may read (finance is manager-only), cites its sources, is read-only, and keeps its key on the server only.
- **Map provider is configurable:** set `VITE_MAPBOX_TOKEN` for Mapbox tiles and geocoding.
- Removed remaining "not built" roadmap lists, "Soon" labels and stale "session only" wording.

- **Pricing (2026-12-12):** premium `/pricing` page. Starter $160, Professional $299, Business $600 a month; annual = 10× monthly; Enterprise is contact-only. Seat limits (3/10/25) are enforced on invitations and downgrades. Every module is in every plan. Run `node scripts/setup-stripe.mjs --live` to create the matching Stripe prices.
- **Instant sign-up (2026-12-12):** email confirmation is OFF in Supabase (no email service configured). New users go straight to company setup. Password-reset emails still only reach Supabase team members until SMTP is set up (`node scripts/setup-email.mjs` with a Gmail App password in `.smtp-gmail`).
- **Keep me signed in (2026-12-12):** sessions survive browser restarts. Supabase session calls go through `/api/auth/session`, which keeps the refresh token in an HttpOnly, Secure, SameSite=Strict cookie (180 days, renewed on use; browser-session only if unticked). Browser storage holds only the 1-hour access token. Sign out revokes at Supabase and clears the cookie.
- **Smart capitalization (2026-12-12):** `src/core/text/case.ts` (rules) + `core/data/normalize.ts` (which fields, applied in SessionProvider `mutate` to new/edited records only) + `core/text/blur.ts` (one global on-blur listener; `Field` infers the kind from its label, `textCase` prop overrides). Only all-lowercase words change; acronyms, brands, digits, emails and URLs are untouched. Headings and tabs use title case via Card/Modal/TabBar/SectionLayout. Existing saved records were not rewritten.
- **Landing page (2026-12-12):** dark marketing page at `/` (visitors) and `/home`, in `src/features/landing/`. Every public page (features, solutions, pricing, FAQ, contact, security, legal, 404) uses the same dark layout; the old light `SiteLayout` was removed. The signed-in app now loads on demand (`src/ProtectedApp.tsx`), so the landing page downloads about half as much. Testimonials and partner logos stay hidden until real ones are added to `TESTIMONIALS` / `LOGOS` in `Landing.tsx`. Demo requests save to the Supabase table `demo_requests` (insert-only for visitors; read them in Supabase → Table editor). Table created (migration `20261212000004_demo_requests.sql`).
- **Developer access (2026-12-12, development only):** accounts listed in the Supabase table `developer_access` use the whole app without a subscription while `app_config.developer_access_enabled` is on. Database rules, API and app all read the same switch. Sign-in, roles and company isolation still apply. **Before launch:** `update app_config set developer_access_enabled = false;` (migration `20261212000003_developer_access.sql`).
- **Infrastructure map (2026-12-13), `/mapping`:** dark, full-screen MapLibre map (`src/features/mapping/`, logic in `src/core/gis/`).
  - Layers for fiber/aerial/conduit/duct banks, structures, construction (bores, trenches, excavation, boundaries) and third-party utilities (APWA colors); basemaps, opacity, 3D tilt and rotation, legend, saved views shared per company.
  - Line style shows data confidence; ASCE 38-22 quality levels are assigned by people and blocked when the evidence does not support them.
  - Potential-conflict screening for planned work (crossing, distance thresholds, overlap, low-confidence records), always labeled "potential" with reasons.
  - Field capture (GPS, photo, video, voice, depth, path, status), review queue (approval updates the map), imports (GeoJSON, KML/KMZ, CSV, Shapefile; State Plane/UTM reprojection; duplicates and bad rows listed, never dropped), depth profiles, search by asset/coordinates/address, AI answers about nearby records and photos.
  - `20261213000004_gis.sql` (applied): only managers approve field records; audio uploads allowed for voice notes.
  - Basemaps without `VITE_MAPBOX_TOKEN` come from Esri evaluation servers (CARTO now requires a key and was removed). The map opens on Streets; Satellite has road and place labels; Dark/Light have place labels.
  - Map rendering fix (2026-12-13): the old default (unlabeled dark-gray canvas) made the map look gray/black. Lines now scale with zoom, have a contrasting outline, show as dots when zoomed far out, and use the logo palette (blue network, red bores, green as-built; other owners' utilities keep APWA colors with a white center stripe). Records with unusable coordinates are listed in Layers instead of silently missing; empty layers say "No data". Multi-part imports now keep every part (part 2+ was wrongly flagged as duplicate).
  - Infrastructure data (2026-12-13): imports assign asset types per record from a file field (suggested from values like HH, MH, HDD, conduit; unknown values are never guessed), map depth and owner fields, and record source, collection method, data date and attribution on every record. Also GPX, and ZIPs holding several shapefiles. Each import is a `gis.imports` entry. **Data sources** panel: history, counts, problem rows, show on map, remove an import's records. Public reference data through `/api/gis/public` (map editors only, rate-limited): EIA gas transmission pipelines (U.S. DOT service), OpenStreetMap power lines/pipelines (ODbL), any public ArcGIS REST layer (https, no private hosts). These come in as Estimated, unverified, never quality-rated. Records can be moved or reshaped by dragging vertices; moving a verified or rated record clears that. Every empty layer says why (nothing imported, other projects, bad coordinates, hidden, not synced).
  - **Public reference data loads automatically** (2026-12-13) for the area on screen: no button; tiles are cached, de-duplicated and loaded per source, so one failing source never blocks the others. Registry in `api/_lib/gisRegistry.ts`, adapters and cache in `api/_lib/gisFetch.ts`, actions `catalog` / `tile` / `discover` on `/api/gis/public` (any member). Connected: City of Houston water, wastewater and storm (official records, street level); Texas RRC pipelines; EIA gas, crude and HGL pipelines; HIFLD transmission lines; OpenStreetMap poles, cabinets, manholes, hydrants and lines. Elsewhere, ArcGIS Hub is searched for local utility layers that have records in the area (marked “discovered, not reviewed”). Researched but not connected, with reasons, under Data sources (NPMS restricted, FCC broadband is availability not routes, private utilities need agreements). Records are read-only, show their source, accuracy and limits, can be filtered by origin, and are given to the AI with their source. **Optional:** run `supabase/migrations/20261213000005_public_gis_cache.sql` so cached tiles are shared across server instances (memory cache works without it).
  - **Public data store and health (2026-12-13):** PostGIS store `public_gis_features` (spatial index, owner, agency, source URL and record id, installation and update dates, confidence, license) with box, distance and coverage queries; catalog `public_gis_sources` (CRS, extent, license, publisher edit date, health); discovered areas saved. Daily Vercel Cron (`/api/gis/public?job=health`, `CRON_SECRET` set in Vercel) checks every source, retries busy services, logs failures, and cached data is refreshed when a publisher edits a layer. Also: GeoPackage import (read in the browser), WFS and GeoJSON URLs, utility colors (water blue, sewer brown, storm cyan, electric yellow, gas orange, telecom red, unknown gray), a notice where an area has no street-level records, OpenStreetMap points folded into matching official records, and origin filters (field verified, as-built, customer/owner, inferred, public classes). **Run `supabase/migrations/20261213000006_public_gis_store.sql`** (enables PostGIS); until then everything works from server memory.
  - **GIS tools (2026-12-13):** Analyze panel (buffer / within-distance, intersection, select by area around a selected record, drawn route, area or point; results highlighted with the buffer drawn to scale; GeoJSON/CSV export with source metadata), map service layers (WMS, WMTS/XYZ, ArcGIS MapServer images; reorder, opacity, hide, remove; URLs with keys refused; kept per company in the browser), layer-group draw order, export of records on the map, coordinate readout in WGS 84 / DMS / Texas State Plane / UTM. Measuring is now ellipsoidal. Checked against QGIS 3.44 (scripts/qgis).
  - **Map display and capture removal (2026-12-13):** map opens where the user last looked, else on the company's records, else street level in downtown Houston, so published city records draw at once; loading chip; thin zoom-scaled lines, light clusters, soft halos, legend lists only layers with data. Field records have a Remove button with confirmation; crew remove their own unapproved records, managers any (enforced in the database by `20261213000007_capture_delete_rules.sql`); managers' removals also delete the attachments.
  - **Multi-scale loading (2026-12-13):** lines stay on screen while zooming: full records at street level (≥15.5), simplified routes from zoom 14 for city layers (and 2 levels above every ArcGIS line layer's detail zoom), lines already loaded kept 1.5 levels further out. Routes are joined and simplified on the server (`api/_lib/generalize.ts`), display only: never written to PostGIS, never copied to company records. Loader requests only missing tiles, official sources first, nearest first, drops requests for areas left, batches redraws, keeps the source catalog for instant start. Duplicate-ID conflicts now check company records only. Fixed: when records arrived after the map opened on the default view, the map jumped back to that view even if the user had moved it; it now never pulls the user away.
  - **Verification statuses (2026-12-14):** every map record shows one of Verified / Records-based / Not field verified / Estimated / Conflicting / Unknown, derived from the record each time (never stored). Only documented field evidence (observed, surveyed, geophysical locate, exposed) makes a record Verified; a record merely flagged “field verified”, or present in any source however official, is not. Rules in `api/_lib/verificationRules.ts`, shared by the app and the AI assistant; comparisons and checks in `src/core/gis/verification.ts`. Record panels list validation checks (source record, record ID, geometry, coordinates incl. swapped lat/lng, source coverage, missing owner/size/material/install date/depth, age over 10 years, matching / conflicting / parallel records in other loaded sources). Filters have a Verification status group; map hover shows the status; the AI receives each record's status and must not call published records verified.
  - **GIS Cloud:** connected to Claude (`mcp.giscloud.com`) but its tools have not loaded in a session yet, so its account, maps and layers are not inspected and nothing is integrated. The live site cannot use Claude's connector: production sync needs a GIS Cloud API key for Ractify's server.
  - Development-only sample map data: "Load development sample" appears only in the local test workspace (dev server + `VITE_LOCAL_TEST=1`, in memory, never saved); it is not in production builds.

## 2. Remaining launch blockers
0. Turn developer access OFF (`update app_config set developer_access_enabled = false;`) before real customers.
1. Supabase is live (2026-12-12): project `newrivalry` (qphomcpqlmfzjquhsylz), full schema + RLS applied, keys and APP_URL in Vercel, auth URLs point at ractify.vercel.app. Sign-up works on the live site. Stripe variables are still missing in Vercel, so checkout (and app access after onboarding) does not work yet.
2. Supabase uses its built-in email sender: it only delivers to members of your Supabase organization and is rate-limited. Configure custom SMTP before real customers. Email templates still use the default links (`docs/DEPLOYMENT.md` §1).
3. The legal pages are outlines. They need attorney-written text before real customers.
4. Brand name (Ractify), logo and logo-colored theme are set. Contact emails are not set yet. There are no product screenshots yet; add real ones from your own workspace.
5. A Mapbox (or other licensed) map token is needed for commercial use.
6. An end-to-end manual pass on a preview deployment with Stripe **test** mode has not been done (no credentials available here).

## 3. Missing credentials / manual setup
- **Vercel (project `rivary`):** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_URL`, `STRIPE_WEBHOOK_SECRET`, six `STRIPE_PRICE_*` values, `VITE_MAPBOX_TOKEN`, the `VITE_BRAND_*` values, and optionally `ANTHROPIC_API_KEY`. Template: `.env.example`.
- **Stripe test mode:** create products/prices, the webhook endpoint and the Customer Portal (`docs/DEPLOYMENT.md` §2). Confirm that the `STRIPE_SECRET_KEY` already in Vercel is a test key (`sk_test_`).
- **Supabase:** all migrations applied 2026-12-13; the CLI is linked (`npx supabase login` once per codespace), so new migrations go out with `npx supabase db push --linked`. Still to do: redirect URLs, email templates and SMTP.
- **Vercel MCP:** finish OAuth via `/mcp` (optional).

## 4. Tests actually run (2026-12-14, local)
- 2026-12-14 (verification statuses): typecheck pass; `npm test` 200/200 (statuses, source comparison, validation checks, status filter, AI context status); `npm run test:e2e` 90/90; production build pass.
- 2026-12-13 (multi-scale loading): typecheck pass; `npm test` 188/188 (incl. route simplification and zoom tiers); `npm run test:e2e` 90/90; production build pass.
- 2026-12-13 (GIS store): PostGIS store tested on real Postgres + PostGIS (PGlite): storage, invalid-geometry rejection, box/distance/coverage queries, spatial index used, no access for users. Live health check: all 13 ArcGIS layers answering, publisher edit dates and CRS read; GeoPackage (written by Python sqlite3, State Plane ft) imports at the right place.
- 2026-12-13 (automatic public data): typecheck pass; unit tests pass (tile math, OSM and layer classification, normalization, per-layer failure isolation, AI public context); e2e automatic load on zoom, caching, failed-source isolation, details, catalog. Live: one Houston Heights view returned 672 records from 14 layers; Austin discovery found the city’s drainage pipes (1,061 in one tile) and manholes.
- 2026-12-13 (infrastructure data): typecheck pass; `npm test` 143/143 (incl. type mapping, depth, multi-shapefile, import permissions on real Postgres, public-data request rules); `npm run test:e2e` 85/85 incl. mixed-type import → map → select → details → project → move → data sources → remove, GPX, and the public-data review.
- 2026-12-13 (map rendering): `npm test` 130/130; `npm run test:e2e` 83/83 incl. rendered-line checks at zoom 9–19 on all five basemaps, layer toggle, click-select, GeoJSON LineString/MultiLineString and Texas State Plane import.
- 2026-12-13: typecheck pass; `npm test` 125/125 (incl. 21 GIS tests and the field-record review rule on real Postgres); `npm run test:e2e` 81/81 incl. the full map workflow on desktop and phone; production build pass.

### Earlier (2026-12-12)
- `npm run typecheck` (app + API): **pass**.
- `npm test`: **36/36 pass**.
  - 18 database RLS / tenant-isolation tests on real Postgres (PGlite).
  - 8 offline sync tests.
  - 4 dashboard metric tests.
  - 6 AI route tests: key required, company opt-in, company scoping, finance hidden from non-managers, citations validated, toggle restricted to admins.
- `npm run test:e2e` (Playwright, Chromium): **69/69 pass**.
  - All public pages on desktop and phone layouts.
  - All 38 app routes with an empty company, checking for no console errors, no sample text and no "Soon" items.
  - Get-started checklist on a phone layout.
  - Project create → archive → restore → delete.
  - Quality flow: inspection → deficiency → correct → verify → closeout and acceptance.
- `vite build` (production): **pass**. The bundle contains no sample or test-workspace data.
- **Not tested** (needs your credentials): real Supabase sign-up and email delivery, Stripe checkout and webhooks, a live AI call, file uploads to real storage.

## 5. Exact next action
Create the Supabase project and Stripe test-mode products. Set the variables from section 3 in Vercel for **Preview**. Deploy a preview (with approval) and run the manual pass in `docs/DEPLOYMENT.md` §5.

### Cleanup candidates (need approval to delete)
- `src/features/auth/Welcome.tsx`, `src/features/auth/Legal.tsx`, `src/features/fiber/AiTab.tsx`: unused, no longer routed.
