/**
 * Build step (see vite.config.ts): writes every public page as its own HTML file, with its text, description and address
 * already in it, so search engines and AI assistants that do not run scripts can read the site. The running app then takes
 * over the page as before. Everything else (the signed-in app) gets app.html: the same start page without any text.
 * A page that cannot be written stops the build, and the site keeps its last version.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, type Plugin } from 'vite';
import type { StaticPage } from '../src/prerender';

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** The start page with one page's own title, description, address, facts and text. */
export function fill(template: string, p: StaticPage): string {
  const put = (html: string, find: RegExp, by: string) => { if (!find.test(html)) throw new Error(`index.html has no ${find}`); return html.replace(find, () => by); };
  let h = template;
  h = put(h, /<title>[^<]*<\/title>/, `<title>${attr(p.tab)}</title>\n    <link rel="canonical" href="${p.url}" />`);
  h = put(h, /<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${attr(p.description)}" />`);
  h = put(h, /<meta name="robots" content="[^"]*" \/>/, `<meta name="robots" content="${p.index ? 'index, follow, max-image-preview:large, max-snippet:-1' : 'noindex'}" />`);
  h = put(h, /<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${attr(p.title)}" />`);
  h = put(h, /<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${attr(p.description)}" />`);
  h = put(h, /<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${p.url}" />`);
  h = put(h, /<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${p.facts}</script>`);
  // Without scripts the loading screen would never leave, so the text shows instead.
  if (p.html) h = put(h, /<\/head>/, '  <noscript><style>#splash { display: none; }</style></noscript>\n  </head>');
  return put(h, /<div id="root"><\/div>/, `<div id="root">${p.html}</div>`);
}

export function staticPages(): Plugin {
  let out = '', root = '', mode = 'production';
  return {
    name: 'ractify-static-pages', apply: (config, env) => env.command === 'build' && !config.build?.ssr,
    configResolved(c) { root = c.root; out = join(c.root, c.build.outDir); if (c.build.outDir.startsWith('/')) out = c.build.outDir; mode = c.mode; },
    async closeBundle() {
      const template = await readFile(join(out, 'index.html'), 'utf8');
      const dir = await mkdtemp(join(root, 'node_modules', '.static-pages-'));
      try {
        // Drawn without a sign-in service: these pages are the same for every visitor.
        await build({ root, mode, logLevel: 'warn', define: { 'import.meta.env.VITE_SUPABASE_URL': '""', 'import.meta.env.VITE_SUPABASE_ANON_KEY': '""' }, build: { ssr: 'src/prerender.tsx', outDir: dir, emptyOutDir: false, copyPublicDir: false, rollupOptions: { output: { entryFileNames: 'prerender.mjs' } } } });
        const { PUBLIC_PAGES, FORM_PAGES, formPage, render } = await import(pathToFileURL(join(dir, 'prerender.mjs')).href) as typeof import('../src/prerender');
        await writeFile(join(out, 'app.html'), template.replace('<meta name="robots" content="index, follow" />', '<meta name="robots" content="noindex" />'));
        for (const path of [...PUBLIC_PAGES, ...Object.keys(FORM_PAGES), '/home']) {
          const file = join(out, path === '/' ? 'index.html' : `${path.slice(1)}/index.html`);
          await mkdir(dirname(file), { recursive: true });
          await writeFile(file, fill(template, path in FORM_PAGES ? formPage(path) : render(path === '/home' ? '/' : path)));
        }
        console.log(`Wrote ${PUBLIC_PAGES.length} public pages as plain HTML.`);
      } finally { await rm(dir, { recursive: true, force: true }); }
    },
  };
}
