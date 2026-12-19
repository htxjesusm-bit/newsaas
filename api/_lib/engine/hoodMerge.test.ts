import { expect, it } from 'vitest';
import { addTo } from './hoodMerge';

type Cell = [string, number, number, number, number];
const file = (u: Cell[], silent: string[] = []) => ({ on: '2026-12-19', hoods: [{ id: 'a', u }], layers: 1, requests: 1, records: 1, bad: 0, silent });
const merged = (a: Cell, b: Cell) => addTo(file([a]), file([b])).hoods[0].u[0];

it('takes the better share, never the sum, and adds the records', () => {
  expect(merged(['P', 40, 3, 10, 5], ['P', 50, 4, 7, 1])).toEqual(['P', 50, 4, 17, 6]);
  expect(merged(['-', 0, 0, 0, 0], ['N', 91, 8, 30, 0])).toEqual(['N', 91, 8, 30, 0]);
});
it('takes back the counts of a layer that a fuller copy replaced, never below zero', () => {
  expect(merged(['P', 40, 3, 10, 5], ['P', 45, 3, 2, -5])).toEqual(['P', 45, 3, 12, 0]);
  expect(merged(['S', 3, 0, 1, 0], ['-', 0, 0, -4, 0])).toEqual(['S', 3, 0, 0, 0]);
});
it('keeps a silent publisher apart from none found', () => {
  expect(merged(['-', 0, 0, 0, 0], ['?', 0, 0, 0, 0])[0]).toBe('-?');
  expect(merged(['?', 0, 0, 0, 0], ['S', 1, 0, 2, 0])[0]).toBe('S?');
  expect(merged(['N', 90, 5, 9, 0], ['?', 0, 0, 0, 0])[0]).toBe('N');
});
it('leaves areas the new layers do not reach as they were', () => {
  const was = file([['S', 1, 0, 2, 0]]); expect(addTo(was, { ...file([]), hoods: [] }).hoods).toEqual(was.hoods);
});
