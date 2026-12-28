// Tells Bing, Yandex and the other IndexNow engines which public pages changed. Bing's index also feeds several AI assistants.
// Run after a deploy: node scripts/tell-search-engines.mjs [path ...]   (no paths = every page in the sitemap)
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../public/', import.meta.url);
const key = readdirSync(root).find((f) => /^[0-9a-f]{32}\.txt$/.test(f)).slice(0, 32);
const all = [...readFileSync(new URL('sitemap.xml', root), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const urlList = process.argv.length > 2 ? process.argv.slice(2).map((p) => `https://ractify.com${p}`) : all;
const live = await fetch(`https://ractify.com/${key}.txt`);
if ((await live.text()).trim() !== key) throw new Error('The key file is not live yet. Deploy first.');
const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host: 'ractify.com', key, keyLocation: `https://ractify.com/${key}.txt`, urlList }) });
console.log(`${urlList.length} pages sent, answer ${r.status} ${r.statusText}`);
if (!r.ok) process.exit(1);
