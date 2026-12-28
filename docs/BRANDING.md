# Branding

The product is branded **Ractify**: the standalone solid red "R" on a transparent background (`public/logo.svg`), on a black theme whose only color is solid red. The original artwork (an earlier version with fiber strands) is `docs/brand/original-artwork.jpeg`.
All identity lives in one place, `src/config/brand.ts`, and is driven by environment variables.
No other file hard-codes a name, logo or brand color.

## Set your brand

Add these variables in Vercel (Project → Settings → Environment Variables), or in `.env.local` for development, then redeploy.
They are build-time (`VITE_`) values, so they are public. Never put secrets in them.

| Variable | Example | Where it appears |
|---|---|---|
| `VITE_BRAND_NAME` | `Acme Fiber Cloud` | Sidebar, auth pages, public site header and footer, browser tab titles |
| `VITE_BRAND_TAGLINE` | `Fiber construction, managed` | Public site footer, sign-in side panel |
| `VITE_BRAND_LOGO_URL` | `/logo.svg` | Defaults to `/logo.svg` (about 32px tall; SVG or PNG). Put the file in `public/` |
| `VITE_BRAND_COLOR` | `#d9232a` | Every colored part of the site (hex). Defaults to the logo red `#e5111c` |
| `VITE_SUPPORT_EMAIL` | `support@example.com` | Contact and security pages |
| `VITE_SALES_EMAIL` | `sales@example.com` | Contact page |
| `VITE_LEGAL_ENTITY` | `Acme Software LLC` | Footer copyright and legal pages |

## Files to replace

- Logo files (all generated from the logo): `public/logo.svg` (square), `public/logo-mark.svg` (the R alone), `public/logo-symbol.svg` (the same R cropped tight, used by the loading screen in `index.html` and the sign-in pages), `public/favicon.svg`, `public/apple-touch-icon.png`, `public/icon-192.png`, `public/icon-512.png`, `public/og-image.png` (link previews), `public/site.webmanifest`.
- Search icons (2026-12-28, owner's decision): `favicon.svg`, `favicon.ico`, `icon-48/96/192/512.png`, `apple-touch-icon.png` and `logo.png` are the red R on solid black `#0b0b0d`, with room for the round crop search engines use. After changing one, raise the `?v=` number in `index.html` and `site.webmanifest`.
- Browser tab icon (2026-12-28, owner’s decision): `tab-icon.svg` and `tab-icon.png`, the red R without a background. `index.html` must not name them: search engines take their picture from there and have to find the black one. `src/config/tabIcon.ts` swaps them in when the page opens.
- What Ractify says about itself in search: `PITCH` in `src/config/brand.ts` (the owner's exact words). It is also in `index.html`, `public/llms.txt`, `public/site.webmanifest` and the picture `public/og-image.png`.
- `src/features/site/content.ts`: website copy (features, FAQ, audiences).
- `src/config/plans.ts`: plan names and feature lists. Prices always come from Stripe.
- `src/features/site/Legal.tsx`: **draft outlines only**. Replace them with attorney-approved text before launch.

## Theme

Solid black and solid red (owner's decision, 2026-12-25; it replaced a white theme that was live for a few hours).
Every color is a CSS variable in `src/styles/tokens.css`. Change `--brand` there (or set `VITE_BRAND_COLOR`) and the shades of red follow.

| Color | Variable | Used for |
|---|---|---|
| `#D9232A` | `--brand` | Main buttons, solid blocks, the current page, the panel beside the sign-in form |
| `#EE4148` | `--brand-text` | Red text and icons on black (the solid red is too dark to read at small sizes) |
| `#F76D72` | `--brand-bright`, `--accent` | Red text pointed at, warnings, focus outline |
| dark red | `--tint` | Selected rows and notices |
| `#0B0B0D` | `--black`, `--bg` | Pages and navigation |
| `#111114` | `--band` | Every second section of the public pages |
| `#17171B` | `--card`, `--surface` | Cards, panels, fields, menus |
| `#222228` | `--raise` | Chips and tracks |
| `#F4F4F5` | `--ink` | Text |
| `#A7A7B1` | `--gray` | Small captions |
| `#2C2C34`, `#6A6A75` | `--line`, `--edge` | Thin borders; field borders |

## Wording

Pages name the product: "Launch Ractify", "Get Ractify", "Ask Ractify", "Create your Ractify account". Labels still say what happens, and claims stay true to what a customer can open.
The figures on the public pages are in `src/features/site/facts.ts` and are tested against the catalog.

## Screens

`public/screens/ractify-map-satellite.webp` (and its 1080-pixel copy for phones) is the real map on the default Satellite view in a browser with live public records (West Allis, Wisconsin, 43.00865, -88.0040, zoom 17.94; chosen because the city publishes mains and service lines for water, sewer and storm, so the service lines join a main; Seattle does not publish all its water mains) and Ractify's dotted estimates, taken with the local test workspace at 1440x954, 1.5x scale, and cropped to the lower 810 pixels; its test-only controls are hidden. No sample records. Keep the imagery credit under the picture; the Esri licence is still open (PROJECT_STATUS.md). There is no 3D picture yet: it needs a computer with a graphics card.

## Rules

- Solid colors only: no gradients, glows, blur or see-through panels.
- Headings, navigation and buttons use Nunito (rounded, like the logo; `public/fonts/nunito`, SIL OFL 1.1); text uses Inter.
- Buttons are 48px tall with one radius (`--radius-btn`); inside map panels and tables they are 40px. One solid button per section. `<Button loading>` shows a spinner at the same width.
- Utility types, conflict severity and basemap swatches on the map keep their own colors: they are data, not decoration.

Company customers can upload **their own** company logo in Account settings. That is separate from your product brand.

## How search engines and AI assistants read the site

`scripts/static-pages.ts` runs at the end of every build and writes each public page (`src/config/pages.ts`) as its own HTML file with its text, description, address and facts (schema.org). Most AI crawlers never run scripts, so without this they saw an empty page. The signed-in app gets `app.html`, which is not listed in search.

- Guides for contractors: `src/features/guides/content.ts`. Every number comes from the official source linked on the page. State 811 rules: `src/config/dig811.ts`, read from the Common Ground Alliance; check once a year.
- A new public page needs a route in `src/PublicRoutes.tsx`, a line in `src/config/pages.ts`, `public/sitemap.xml` and `public/llms.txt`. `src/config/pages.test.ts` fails until they match.
- After publishing changed pages, tell Bing and the engines that use its index: `node scripts/tell-search-engines.mjs`. Google has no such notice; it reads the sitemap from Search Console (needs the owner's Google account).
- The tab title is `Ractify | Artificial Maps` on every page (owner's decision, 2026-12-16). Only the guides have their own.
