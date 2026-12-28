import { describe, expect, it } from 'vitest';
import { companiesAt, homesAt, serviceRecords } from './blocks.js';

describe('phone, cable and fiber companies in a census block', () => {
  it('reads the companies, kinds of wire and addresses of a block exactly as filed', async () => {
    // From the FCC filing of June 30, 2026 (Adams County, Ohio).
    expect(await companiesAt('390017701001008')).toEqual({ asOf: '2026-06-30', companies: [{ name: 'connectSCP', copper: 0, cable: 0, fiber: 26 }, { name: 'Frontier', copper: 20, cable: 0, fiber: 2 }] });
    expect((await companiesAt('390017701001000')).companies).toEqual([{ name: 'Frontier', copper: 1, cable: 0, fiber: 0 }]);
  });
  it('has no company for a block without wired service, an unknown county or no block', async () => {
    expect((await companiesAt('390017701009999')).companies).toEqual([]);
    expect((await companiesAt('999990000000000')).companies).toEqual([]);
    await expect(companiesAt('12')).rejects.toThrow();
  });
  it('states how many service records it holds', async () => {
    expect(await serviceRecords()).toEqual({ count: 240_881_421, blocks: 5_989_640, companies: 2079, asOf: '2026-06-30' });
  });
});

describe('homes around an address', () => {
  it('reads when they were built and how they are heated, straight from the survey tables', async () => {
    expect(await homesAt('482014104011000')).toEqual({ years: '2020-2024', built: 1991, homes: 769, gas: 37, bottled: 0, electric: 63, oil: 0 });
    expect(await homesAt('201137881001133')).toEqual({ years: '2020-2024', built: 1959, homes: 293, gas: 16, bottled: 52, electric: 26, oil: 0 });
  });
  it('finds Connecticut, whose survey uses new regions and whose blocks use the old counties', async () => {
    expect(await homesAt('090034001011001')).toMatchObject({ built: 1974, homes: 569, gas: 43, oil: 49 });
  });
  it('knows nothing about a block group without homes', async () => {
    expect(await homesAt('999999999999999')).toBeNull();
  });
});
