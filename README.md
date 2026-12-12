<p align="center">
  <img src="public/logo-512.png" alt="Ractify logo" width="200" />
</p>

<h1 align="center">Ractify</h1>

## Brand assets

All logo files live in [`public/`](public):

| File | Use |
| --- | --- |
| `public/logo.png` | Full-size logo, 1024×1024 |
| `public/logo-512.png` | Logo for headers, docs and social previews |
| `public/icon-192.png` | App icon (web manifest) |
| `public/apple-touch-icon.png` | iOS home-screen icon, 180×180 |
| `public/favicon.ico` | Browser tab icon (16 to 64 px) |
| `public/site.webmanifest` | Web app manifest that points at the icons |

To use them in a web page, add this to the `<head>`:

```html
<link rel="icon" href="/favicon.ico" sizes="any" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
<link rel="manifest" href="/site.webmanifest" />
<meta name="theme-color" content="#000000" />
```
