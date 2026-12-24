import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { expect, it } from 'vitest';

/** Vercel runs the server functions as plain Node modules: a relative import without its .js ending stops the whole function,
 * though the build, the tests and the dev server accept it (the map server was down for two minutes on 2026-12-24). */
it('every file a server function loads names its imports with an ending', () => {
  const root = resolve(__dirname, '..'), seen = new Set<string>(), bad: string[] = [];
  const list = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.name === '_lib' ? [] : e.isDirectory() ? list(join(d, e.name)) : /(?<!\.test)\.ts$/.test(e.name) ? [join(d, e.name)] : []));
  const queue = list(root); expect(queue.length).toBeGreaterThan(5);
  for (let f = queue.pop(); f; f = queue.pop()) {
    if (seen.has(f)) continue;
    seen.add(f); const text = readFileSync(f, 'utf8');
    for (const [, words, name] of text.matchAll(/^\s*(?:import|export)\s([^'"`;]*?)\bfrom\s*['"]([^'"]+)['"]/gm)) {
      if (/^type\b/.test(words.trim())) continue; // gone once compiled
      if (name.startsWith('@/')) { bad.push(`${f}: ${name}`); continue; }
      if (!name.startsWith('.')) continue;
      if (!/\.(js|json)$/.test(name)) { bad.push(`${f}: ${name}`); continue; }
      const at = resolve(dirname(f), name.replace(/\.js$/, '.ts')); if (existsSync(at) && at.endsWith('.ts')) queue.push(at);
    }
  }
  expect(seen.size).toBeGreaterThan(30); expect(bad).toEqual([]);
});
