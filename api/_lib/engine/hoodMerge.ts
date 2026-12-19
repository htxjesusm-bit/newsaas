/** How the neighborhood inventory takes in new layers without measuring a county again (scripts/measure-us-neighborhoods.mts add). */
type Cell = [level: string, share: number, streets: number, lines: number, points: number];
interface Measured { on: string; hoods: { id: string; u: Cell[] }[]; layers: number; requests: number; records: number; bad: number; silent: string[] }

const RANK = 'NPSo-?';
/** 0 is the best: network, partial, some lines, structures only, none found, no answer. */
export const rank = (l: string) => RANK.indexOf(l[0]);
/** A "?" behind the level: a publisher with records here did not answer, so the rest may be more. */
const add = (a: Cell, b: Cell): Cell => {
  const best = (rank(b[0]) < rank(a[0]) ? b : a)[0][0], unsure = a[0].endsWith('?') || b[0].endsWith('?');
  return [unsure && best !== 'N' && best !== '?' ? `${best}?` : best, Math.max(a[1], b[1]), Math.max(a[2], b[2]), Math.max(0, a[3] + b[3]), Math.max(0, a[4] + b[4])];
};
/**
 * New layers added to a county measured before. A street already marked is not known street by street any more, so the
 * share is the better of the two, never their sum: the true share can only be the same or higher. Counts add up;
 * counts of a layer that a fuller copy replaced come in below zero.
 */
export function addTo<T extends Measured>(was: T, now: T): T {
  const by = new Map(now.hoods.map((h) => [h.id, h]));
  return { ...was, on: now.on, layers: was.layers + now.layers, requests: was.requests + now.requests, records: was.records + now.records, bad: was.bad + now.bad, silent: [...new Set([...was.silent, ...now.silent])],
    hoods: was.hoods.map((h) => { const n = by.get(h.id); return n ? { ...h, u: h.u.map((a, i) => add(a, n.u[i])) } : h; }) };
}
