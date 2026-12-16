# Branding

The product is branded **Ractify**: the standalone solid red "R" on a transparent background (`public/logo.svg`), and a black, white and logo-red theme. The original artwork (an earlier version with fiber strands) is `docs/brand/original-artwork.jpeg`.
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
| `VITE_BRAND_COLOR` | `#d9232a` | Primary buttons and accents (hex). Defaults to the logo red `#d9232a` |
| `VITE_SUPPORT_EMAIL` | `support@example.com` | Contact and security pages |
| `VITE_SALES_EMAIL` | `sales@example.com` | Contact page |
| `VITE_LEGAL_ENTITY` | `Acme Software LLC` | Footer copyright and legal pages |

## Files to replace

- Logo files (all generated from the logo): `public/logo.svg` (square), `public/logo-mark.svg` (the R alone), `public/logo-symbol.svg` (the same R cropped tight, used by the loading screen in `index.html` and the sign-in pages), `public/favicon.svg`, `public/apple-touch-icon.png`, `public/icon-192.png`, `public/icon-512.png`, `public/og-image.png` (link previews), `public/site.webmanifest`.
- `public/screenshots/<name>.png`: website product images (dashboard, projects, mapping, fiber, field, resources, finance, quality, ai). Capture them from your own workspace once it holds real (or your own test) data — never use invented figures. Missing images are simply not shown.
- `src/features/site/content.ts`: website copy (features, FAQ, audiences).
- `src/config/plans.ts`: plan names and feature lists. Prices always come from Stripe.
- `src/features/site/Legal.tsx`: **draft outlines only**. Replace them with attorney-approved text before launch.

## Theme

The colors are CSS variables in `src/styles/tokens.css`.
Zinc grays for light surfaces (`--bg`, `--border`, `--text*`), the logo's black for dark surfaces (`--navy`, `--navy-2`, used by the sidebar), the logo red as `--brand`, and the exact logo colors as `--brand-red`, `--brand-blue` and `--brand-green`. Info badges use the logo blue and success uses a darker logo green.
`VITE_BRAND_COLOR` overrides `--brand` at runtime, and the hover and tint shades are derived from it with `color-mix`.
Status colors (success, warning, danger) are semantic and should stay as they are.

Company customers can upload **their own** company logo in Account settings. That is separate from your product brand.
