import { describe, expect, it } from 'vitest';
import { fiberFacts } from './fiber';

// Attribute samples copied from the live government services (2026-12-14).
describe('fiber facts are read only from what the record states', () => {
  it('Anacortes service drop: aerial, drop, active, one strand', () => {
    const f = fiberFacts({ Status: 'ACTIVE', Strand_Count: 1, Aerial_or_Underground: 'Aerial', Type_of_pipe: 'Aerial', Drop_ID: 'FIBERDROP-00016', End_User: '1617 O Avenue' })!;
    expect(f).toMatchObject({ place: 'aerial', tier: 'drop', status: 'existing', fibers: 1 });
    expect(f.from.place).toBe('Aerial_or_Underground');
  });
  it('Anacortes MST tail: underground lateral', () => {
    expect(fiberFacts({ Status: 'ACTIVE', Aerial_or_: 'Underground', Span_type: 'MST 8 Tail', Designated: 'Lateral' })).toMatchObject({ place: 'underground', status: 'existing', tier: 'last_mile' });
  });
  it('St. Augustine: underground from Type', () => {
    expect(fiberFacts({ Type: 'UNDERGROUND', PWTYPE: 'FIBER' })).toMatchObject({ place: 'underground' });
  });
  it('Seattle SDOT: constructed', () => {
    expect(fiberFacts({ STATUS: 'Constructed', ID: 0 })).toMatchObject({ status: 'existing' });
  });
  it('Arlington: owner and coded status (code not guessed)', () => {
    const f = fiberFacts({ OWNER: 'City of Arlington', PROJPHASE: 'Conduit/Cable', STATUS: 1 })!;
    expect(f.owner).toBe('City of Arlington');
    expect(f.status).toBeUndefined();
  });
  it('Kettering: unexplained install-method codes are ignored; drop cable named as such', () => {
    const f = fiberFacts({ InstallMethod: 2, FiberOwner: 2, CableName: 'Drop Cable', InstallStatus: 'INSTALLED', SingleModeTotal: 6 })!;
    expect(f.place).toBeUndefined();
    expect(f.owner).toBeUndefined();
    expect(f).toMatchObject({ tier: 'drop', status: 'existing' });
  });
  it('Aspen: fiber count; a cable named "ring" is middle-mile only because its name says so', () => {
    expect(fiberFacts({ NAME: 'South Ring 3', TOTALNUMBEROFFIBERS: 96, NUMBEROFFIBERS: 12 })).toMatchObject({ fibers: 96 });
  });
  it('proposed and abandoned', () => {
    expect(fiberFacts({ LifecycleStatus: 'Proposed' })!.status).toBe('proposed');
    expect(fiberFacts({ Status: 'Abandoned' })!.status).toBe('abandoned');
  });
  it('nothing stated: no facts', () => {
    expect(fiberFacts({ OBJECTID: 3, Shape__Length: 12 })).toBeUndefined();
    expect(fiberFacts({ OWNER: 'Unknown' })).toBeUndefined();
  });
});

import { FIBER_SOURCES, UNCONNECTED_FIBER } from './fiberSources';
import { SOURCES, UNCONNECTED } from './gisRegistry';
describe('government fiber sources', () => {
  it('are registered, official, drawn as other owners\' telecom, https, with unique ids and US coverage', () => {
    for (const src of FIBER_SOURCES) {
      expect(SOURCES).toContain(src);
      expect(src.class).toBe('official_record');
      for (const l of src.layers) {
        expect(l.layer).toBe('telecom');
        expect(l.url).toMatch(/^https:\/\//);
        const [w, s2, e, n] = l.coverage;
        expect(w).toBeLessThan(e); expect(s2).toBeLessThan(n); expect(w).toBeGreaterThan(-180); expect(e).toBeLessThan(-60);
      }
    }
    const ids = SOURCES.flatMap((s) => s.layers.map((l) => l.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const u of UNCONNECTED_FIBER) expect(UNCONNECTED).toContain(u);
  });
  it('schematic sources are estimated, never recorded', () => {
    expect(FIBER_SOURCES.find((s) => s.id === 'kettering-fiber')!.confidence).toBe('estimated');
  });
  it('coverage-only availability layers are not registered as cables', () => {
    expect(FIBER_SOURCES.flatMap((s) => s.layers).some((l) => /MapServer\/(56|50|33)$/.test(l.url ?? ''))).toBe(false);
  });
});
