import { expect, test } from 'vitest';
import { render } from '../../prerender';

const html = render('/terms').html;
const text = html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const headings = [...html.matchAll(/<section id="([^"]+)"><h2>(\d+)\. ([^<]+)<\/h2>/g)].map((m) => ({ id: m[1], n: m[2], title: m[3].replace('&amp;', '&') }));

test('the Terms are numbered in order and every link inside them leads to the section it names', () => {
  expect(headings.map((h) => Number(h.n))).toEqual(headings.map((_, i) => i + 1));
  expect(new Set(headings.map((h) => h.id)).size).toBe(headings.length);
  const links = [...html.matchAll(/href="#([^"]+)">(?:Section (?:<!-- -->)?)?(\d+)/g)];
  expect(links.length).toBeGreaterThan(headings.length); // the contents and the references in the text
  for (const [, id, n] of links) expect(headings.find((h) => h.id === id)?.n, id).toBe(n);
});

test('the utility data section opens with the owner’s words and keeps estimates, records and 811 apart', () => {
  const at = headings.findIndex((h) => h.title === 'Utility Data, Accuracy & Responsible Use');
  expect(at).toBeGreaterThan(-1);
  const body = text.slice(text.lastIndexOf(headings[at].title), text.lastIndexOf(headings[at + 1].title));
  expect(body).toMatch(/^Utility Data, Accuracy & Responsible UseRactify brings together available utility records, infrastructure data and AI-powered analysis to help contractors make informed planning decisions\. Our platform provides visibility into data sources, recorded depths and position confidence to support responsible project planning and field verification\./);
  expect(body).toContain('is not a substitute for 811 or any legally required locate, survey, potholing or field verification.');
  expect(body).toContain('Ractify does not designate any area as safe to excavate.');
  expect(body).toContain('It is not a utility record.');
});

test('the Terms say the same about refunds as the Refund Policy', () => {
  const refund = render('/refund-policy').html;
  for (const page of [html, refund]) expect(page).toContain('within 14 days of your first annual payment, you may ask for a full refund');
});
