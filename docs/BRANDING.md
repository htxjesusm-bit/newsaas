# Branding

The product is branded **Ractify**: the standalone solid red "R" on a transparent background (`public/logo.svg`), on a white theme whose only color is the logo's red. The original artwork (an earlier version with fiber strands) is `docs/brand/original-artwork.jpeg`.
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
- `public/screenshots/<name>.png`: website product images (dashboard, projects, mapping, fiber, field, resources, finance, quality, ai). Capture them from your own workspace once it holds real (or your own test) data — never use invented figures. Missing images are simply not shown.
- `src/features/site/content.ts`: website copy (features, FAQ, audiences).
- `src/config/plans.ts`: plan names and feature lists. Prices always come from Stripe.
- `src/features/site/Legal.tsx`: **draft outlines only**. Replace them with attorney-approved text before launch.

## Theme

Every color is a CSS variable in `src/styles/tokens.css`. Change `--brand` there (or set `VITE_BRAND_COLOR`) and the shades follow.

| Color | Variable | Used for |
|---|---|---|
| `#E5111C` | `--brand` | The wordmark's red: main buttons, links, icons, current page, final call to action |
| `#C30E18` | `--brand-hover` | Pointed at; red text on the tint |
| `#9E0C13` | `--brand-press`, `--accent` | Pressed; focus outline; warnings and destructive buttons |
| `#FEF3F4` | `--tint` | Every second section, selected rows |
| `#FFFFFF` | `--white` | Pages, navigation, cards, fields |
| `#17171A` | `--ink` | Text |
| `#6B6B73` | `--gray` | Field borders, small captions |
| `#E4E4E7` | `--line` | Thin borders, disabled buttons |

- Solid colors only: no gradients, glows, blur or see-through panels.
- Headings, navigation and buttons use Nunito (rounded, like the logo; `public/fonts/nunito`, SIL OFL 1.1); text uses Inter.
- Buttons are 48px tall with one radius (`--radius-btn`); inside map panels and tables they are 40px. One solid button per section. `<Button loading>` shows a spinner at the same width.
- Utility types, conflict severity and basemap swatches on the map keep their own colors: they are data, not decoration.

Company customers can upload **their own** company logo in Account settings. That is separate from your product brand.
