import type { LatLng } from './types';

/** Plain English out of records: names, lists, distances and directions, written one way on the server and on screen. */
export const upper1 = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "Water main" inside a sentence; "FAA obstacle" keeps its initials. */
export const lower1 = (s: string) => (/^[A-Z][A-Z]/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
export const list = (a: string[], word = 'and') => (a.length < 2 ? a[0] ?? '' : a.length === 2 ? `${a[0]} ${word} ${a[1]}` : `${a.slice(0, -1).join(', ')} ${word} ${a[a.length - 1]}`);

const KEEP = new Set(['llc', 'us', 'usa', 'bp', 'cvs', 'ii', 'iii', 'iv', 'nw', 'ne', 'sw', 'se', 'fm', 'pud', 'mud', 'wcid', 'wsc', 'rwd', 'kv', 'ac', 'dc']);
/** Words without a vowel are initials (STP, WWT), except these. */
const SHORT = new Set(['st', 'rd', 'dr', 'ln', 'ct', 'pl', 'mt', 'ft', 'sq', 'trl', 'blvd', 'pkwy', 'hwy', 'jr', 'sr', 'ltd', 'mfg', 'ctr', 'bldg']);
const SMALL = new Set(['of', 'and', 'the', 'for', 'in', 'at', 'on', 'by']);
/** "74-15 175TH ST" reads as shouting: addresses and names in capitals are written the usual way. */
export const titled = (s: string) => (/[a-z]/.test(s) ? s : s.toLowerCase().replace(/[a-z]{1,3}&[a-z]\b|[a-z0-9']+/g, (w, i: number) => (KEEP.has(w) || w.includes('&') || (/^[^aeiouy\d']{2,4}$/.test(w) && !SHORT.has(w)) ? w.toUpperCase() : /^mc[a-z]{3}/.test(w) ? `Mc${upper1(w.slice(2))}` : /^\d/.test(w) || (i > 0 && SMALL.has(w)) ? w : upper1(w))));

/** Feet, and miles from half a mile. */
export function far(m: number): string {
  const ft = Math.round(m * 3.28084);
  if (ft < 2640) return `${ft.toLocaleString('en-US')} ft`;
  const mi = (m / 1609.344).toFixed(1).replace(/\.0$/, '');
  return `${mi} mile${mi === '1' ? '' : 's'}`;
}
export function heading([a, b]: LatLng, [c, d]: LatLng): string {
  const deg = (Math.atan2((d - b) * Math.cos((a * Math.PI) / 180), c - a) * 180) / Math.PI;
  return ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(((deg + 360) % 360) / 45) % 8];
}
