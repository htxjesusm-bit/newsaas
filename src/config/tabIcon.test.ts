import fs from 'node:fs';
import { expect, it } from 'vitest';
import { tabIcons, showTabIcon } from './tabIcon';

const html = fs.readFileSync('index.html', 'utf8');
const links = [...html.matchAll(/<link rel="icon" href="([^"]+)"/g)].map((m) => m[1].replace(/\?.*/, ''));

it('gives search engines only the black icons', () => {
  expect(links.length).toBeGreaterThan(0);
  for (const l of links) expect(l).not.toMatch(/tab-icon/);
  expect(fs.readFileSync('public/favicon.svg', 'utf8')).toContain('fill="#0b0b0d"');
});

it('shows the red R without a background in the browser tab', () => {
  expect(fs.readFileSync('public/tab-icon.svg', 'utf8')).not.toMatch(/<rect|fill="#/);
  expect(fs.readFileSync('public/tab-icon.png')[25]).toBe(6); // PNG color type 6: has transparency
  const removed: string[] = [], added: Record<string, string>[] = [];
  const doc = {
    querySelectorAll: () => links.map((l) => ({ remove: () => removed.push(l) })),
    createElement: () => ({}) as Record<string, string>,
    head: { append: (x: Record<string, string>) => added.push(x) },
  } as unknown as Document;
  showTabIcon(doc);
  expect(removed).toEqual(links);
  expect(added.map((a) => a.href)).toEqual(tabIcons.map((i) => i.href));
  expect(added.every((a) => a.rel === 'icon')).toBe(true);
});
