/**
 * The red R without a background, for the browser tab (owner's decision, 2026-12-28). index.html names only the icons on
 * solid black, because search engines take their picture from there; an open page swaps them for these.
 */
export const tabIcons = [
  { href: '/tab-icon.png?v=1', type: 'image/png', sizes: '64x64' },
  { href: '/tab-icon.svg?v=1', type: 'image/svg+xml', sizes: 'any' },
];

export function showTabIcon(doc: Document = document) {
  doc.querySelectorAll('link[rel="icon"]').forEach((l) => l.remove());
  for (const icon of tabIcons) doc.head.append(Object.assign(doc.createElement('link'), { rel: 'icon', type: icon.type, href: icon.href }, { sizes: icon.sizes }));
}
