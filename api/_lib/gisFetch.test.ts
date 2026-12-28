import { describe, expect, it } from 'vitest';
import { classifyLayer, classifyOsm, normalizeArcGIS, normalizeOsm, overpassTileQuery, storedFor, tileBBox, validTile } from './gisFetch';
import { LAYER_INDEX } from './gisRegistry';

describe('public GIS retrieval', () => {
  it('computes tile bounds and validates tiles', () => {
    const [w, s, e, n] = tileBBox(16, 15405, 27120);
    expect(w).toBeCloseTo(-95.377, 2); expect(e - w).toBeCloseTo(360 / 65536, 8); expect(n).toBeGreaterThan(s);
    expect(() => validTile(16, 70000, 1)).toThrow();
    expect(() => validTile(16.5, 1, 1)).toThrow();
  });

  it('normalizes ArcGIS features with registry fields, dropping placeholder values', () => {
    const layer = LAYER_INDEX.get('coh-water-main')!;
    const recs = normalizeArcGIS(layer, [{ attributes: { OBJECTID: 5, DIAMETER: 12, MATERIAL: '?', INSTALLDATE: 0 }, geometry: { paths: [[[-95.1234567, 29.7654321], [-95.12, 29.77]]] } }]);
    expect(recs).toHaveLength(1);
    expect(recs[0].g).toEqual({ t: 'l', c: [[-95.123457, 29.765432], [-95.12, 29.77]] });
    expect(recs[0].layer).toBe('water');
    expect(Object.values(recs[0].a).join(' ')).not.toMatch(/\?|1970/);
  });

  it('a service line inventory shows the pipe, never the household: no account, sensitive population or income flags', () => {
    const layer = { id: 'd-x', layer: 'water', noun: 'Water service line', symbol: undefined } as never;
    const recs = normalizeArcGIS(layer, [{ attributes: { OBJECTID: 1, accountid: '0042-77', address: '12 Elm St', sensitivepop: 'Y', disadvantaged: 'N', low_income: 'Y', utilmaterial: 'Copper', utildiameter: 1, custmaterial: 'Galvanized' }, geometry: { x: -97.5, y: 25.9 } }]);
    expect(Object.keys(recs[0].a).sort()).toEqual(['address', 'custmaterial', 'utildiameter', 'utilmaterial']);
  });

  it('classifies OpenStreetMap features without guessing what is underground', () => {
    expect(classifyOsm({ power: 'line' }, true)?.noun).toBe('Overhead power line');
    expect(classifyOsm({ man_made: 'pipeline', substance: 'gas' }, true)?.layer).toBe('gas');
    expect(classifyOsm({ man_made: 'pipeline' }, true)?.layer).toBe('utility');
    expect(classifyOsm({ manhole: 'drain' }, false)?.layer).toBe('storm');
    expect(classifyOsm({ highway: 'residential' }, true)).toBeNull();
    expect(classifyOsm({ waterway: 'stream' }, true)).toBeNull();
    const recs = normalizeOsm([{ type: 'node', id: 9, lat: 29.7, lon: -95.3, tags: { emergency: 'fire_hydrant' } }, { type: 'way', id: 3, tags: { building: 'yes' }, geometry: [{ lat: 1, lon: 1 }, { lat: 2, lon: 2 }] }]);
    expect(recs.map((r) => r.id)).toEqual(['osm:n9']);
    expect(overpassTileQuery([-95.38, 29.75, -95.37, 29.76])).toContain('(29.75,-95.38,29.76,-95.37)');
  });

  it('classifies discovered layers by their own name and rejects non-network layers', () => {
    expect(classifyLayer('Gravity Main', 'Sewer System', 'line')?.layer).toBe('sewer');
    expect(classifyLayer('Waste Water Pipe', 'SEWER / WR_Public_Map_Viewer', 'line')?.layer).toBe('sewer');
    expect(classifyLayer('Pump Station', 'SEWER / WR_Public_Map_Viewer', 'point')?.layer).toBe('sewer');
    // Puerto Rico publishes in Spanish (PRASA network on the Planning Board's public map).
    expect(classifyLayer('Línea Matriz', 'Agua Potable / AAA_v10', 'line')).toEqual({ layer: 'water', noun: 'Water main' });
    expect(classifyLayer('Línea de Gravedad', 'Alcantarillado / AAA_v10', 'line')?.layer).toBe('sewer');
    expect(classifyLayer('Línea de Gravedad', 'Agua Potable / AAA_v10', 'line')?.layer).toBe('sewer');
    expect(classifyLayer('Tubería de Bombeo', 'Agua Potable / AAA_v10', 'line', ['WaterType'])?.layer).toBe('sewer');
    expect(classifyLayer('Hidrante', 'Agua Potable / AAA_v10', 'point')).toEqual({ layer: 'water', noun: 'Fire hydrant' });
    expect(classifyLayer('Alcantarillado Pluvial', 'Municipio', 'line')?.layer).toBe('storm');
    expect(classifyLayer('Pozo', 'Agua Potable / AAA_v10', 'point')).toBeNull();
    expect(classifyLayer('Ríos y quebradas', 'Cuerpos de Agua', 'line')).toBeNull();
    // Names written as GIS codes (North Wilkesboro, NC).
    expect(classifyLayer('wsWater_Main', 'NorthWilkesboro_TownWebMap', 'line')).toEqual({ layer: 'water', noun: 'Water main' });
    expect(classifyLayer('ssForce_Main', 'NorthWilkesboro_TownWebMap', 'line')?.layer).toBe('sewer');
    expect(classifyLayer('ssManhole', 'NorthWilkesboro_TownWebMap', 'point')?.layer).toBe('sewer');
    expect(classifyLayer('wsHydrant', 'NorthWilkesboro_TownWebMap', 'point')?.layer).toBe('water');
    expect(classifyLayer('Pipes', 'NorthWilkesboro_TownWebMap', 'line')).toBeNull(); // nothing says which network
    // A place name is not a code, and "primary" alone is a road or a dune line.
    expect(classifyLayer('San Francisco Bay Shoreline Type', 'Shoreline', 'line')).toBeNull();
    expect(classifyLayer('SS_Main', 'Utilities', 'line')?.layer).toBe('sewer');
    expect(classifyLayer('Primary Freeway', 'Roads', 'line')).toBeNull();
    expect(classifyLayer('Primary Frontal Dunes', 'Coastal', 'line')).toBeNull();
    expect(classifyLayer('Primary_OH', 'Electric', 'line')?.layer).toBe('electric');
    expect(classifyLayer('Storm Main', 'Storm & Sewer System Data', 'line')?.layer).toBe('storm');
    expect(classifyLayer('Hydrant', 'Water System', 'point')?.layer).toBe('water');
    // Abbreviated names: Denver publishes sanitary mains as UTIL_SANMAIN_L, with storm-like field names (sewershed, drain).
    expect(classifyLayer('UTIL_SANMAIN_L', 'ODC_UTIL_SANMAIN_L', 'line', ['sewershedsubnetworkname', 'drainage_area'])?.layer).toBe('sewer');
    expect(classifyLayer('UTIL_STMMAIN_L', 'ODC_UTIL_STMMAIN_L', 'line')?.layer).toBe('storm');
    expect(classifyLayer('SS_Mains', 'Wastewater', 'line')?.layer).toBe('sewer');
    expect(classifyLayer('Sandy Creek Trail', 'Parks', 'line')).toBeNull();
    expect(classifyLayer('Water Service Area', 'Utilities', 'line')).toBeNull();
    expect(classifyLayer('County Main Line, Water', '', 'line')?.noun).toBe('Water main');
    expect(classifyLayer('Water Lateral Lines', '', 'line')?.noun).toBe('Water service line (lateral)');
    expect(classifyLayer('Sewer Laterals', '', 'line')?.noun).toBe('Sewer service lateral');
    expect(classifyLayer('Watershed Lines', '', 'line')).toBeNull();
    expect(classifyLayer('Prop_Telecom_UG', 'ALL_PROJECTED_UTILITIES', 'line')).toBeNull();
    expect(classifyLayer('Fiber', 'Broadband availability', 'line')).toBeNull();
    expect(classifyLayer('Streets', 'Transportation', 'line')).toBeNull();
    // Austin's catalog category "Utilities & Communication" must not turn a drainage manhole into telecom.
    expect(classifyLayer('Manhole', 'UTILITIESCOMMUNICATION_Manhole', 'point', ['DRAINAGE_ID', 'RIM_ELEV'])?.layer).toBe('storm');
    expect(classifyLayer('Manhole', 'UTILITIESCOMMUNICATION_Manhole', 'point')?.layer).toBe('utility');
    expect(classifyLayer('Manhole', 'Telecom Network', 'point')?.layer).toBe('telecom');
    expect(classifyLayer('Reclaimed Water Force Main', 'Storm & Sewer System Data', 'line')).toMatchObject({ layer: 'water', noun: 'Reclaimed (non-potable) water main' });
  });
});

describe('people named in public records', () => {
  const facts = (attributes: Record<string, unknown>, noun = 'Storm inlet') => normalizeArcGIS({ id: 'x', layer: 'storm', noun }, [{ attributes: { OBJECTID: 1, ...attributes }, geometry: { x: -84.3, y: 40.8 } }], { oid: 'OBJECTID' })[0].a;
  it('shows no property owner, deed holder or mailing address joined from a parcel map', () => {
    expect(facts({ OWNNAM1: 'DOE JANE', OWNNAM2: '& JOHN', DEEDOWN: 'DOE JANE', OWNST: '12 ELM ST', OWNZIP: '45833', MAILADR1: '12 ELM ST', RIM: 812.4 })).toEqual({ RIM: '812.4' });
    expect(facts({ Owner_Name: 'Doe, Jane', Owner_Addr: '12 Elm St', Owner_City: 'Grafton', Mail_Name: 'Doe, Jane', Mail_Addre: '12 Elm St', Material: 'Concrete' })).toEqual({ Material: 'Concrete' });
    expect(facts({ PLUMBER: 'J. Doe', Installer: 'J. Doe', Applicant_: 'Jane Doe', LANDOWNER: 'Jane Doe', Diameter: 6 })).toEqual({ Diameter: '6' });
  });
  it('shows no staff member, crew or resident who adopted a drain', () => {
    expect(facts({ LASTEDITOR: 'JDOE', LASTMODBY: 'JDOE', LASTUSER: 'JDOE', last_edite: 'JDOE', created_us: 'JDOE', editor_1: 'JDOE', EditorName: 'Jane Doe', CREW: 'A', Survey_Crew: 'JD', TECH: 'JD', STAFF: 'Jane Doe',
      ADOPTEDBY: 'The Doe family', AdopterName: 'Jane Doe', SERVICEDBY: 'Jane', WhoVerified: 'Jane and John', REALIGNUSER: 'JDOE', ContactList: 'Jane', inspname: 'Jane', INSTALLEDBY: 'J. Doe', Cleaned_By: 'JD', LastOperatedBy: 'JD', LAST_NAME: 'Doe', 'GIS.DBO.Drains.LASTEDITOR': 'JDOE', MATERIAL: 'PVC' })).toEqual({ MATERIAL: 'PVC' });
  });
  it('keeps facts whose names only look alike', () => {
    const kept = { STANDBY: 'Yes', MAINTAINEDBY: 'City', OPERATEDBY: 'County', SURVEYGRADE: 'A', DESIGNED_BY: 'City', ScrewBase: 'Yes', EASEMENTOWNERSHIP: 'Public', FacilityCarriedBy: 'Oak St', ContactVoltage: 'None', TECHNOLOGY: 'LED', OWNERSHIP: 'Public', OWNERTYPE: 'City', CREST: '12', CHANNELNAME: 'Bray', AUTHORITY: 'MUD 1', DESIGNEDBY: 'City', TOWN: 'Troy', DOWNELEV: '12' };
    expect(facts(kept)).toEqual(kept);
  });
  it('takes them out of copies saved before the rule', async () => {
    const saved = [{ layer_id: 'd-0123456789ab', truncated: false, fetched_at: new Date().toISOString(), records: [{ id: 'd-0123456789ab:1', layer: 'storm', noun: 'Storm inlet', name: 'Storm inlet 1', g: { t: 'p', c: [-84.3, 40.8] }, a: { OWNNAM1: 'DOE JANE', MAILADR1: '12 ELM ST', LASTEDITOR: 'JDOE', RIM: '812.4' } }] }];
    const chain = { select: () => chain, in: () => chain, eq: () => chain, then: (go: (v: unknown) => void) => go({ data: saved, error: null }) }, db = { from: () => chain } as never;
    const [z, x, y] = [15, 8712, 12345], got = await storedFor(db, [{ id: 'd-0123456789ab' }], z, x, y, false);
    expect(got.get('d-0123456789ab')?.records[0].a).toEqual({ RIM: '812.4' });
  });
  it('still names the agency that owns the asset', () => {
    expect(facts({ OWNER_NAME: 'City of Joliet', OWNEDBY: 'City', OWNER: 'Village of Grafton', MAINTBY: 'County' })).toEqual({ OWNER_NAME: 'City of Joliet', OWNEDBY: 'City', OWNER: 'Village of Grafton', MAINTBY: 'County' });
  });
});

describe('national power line map (HIFLD)', () => {
  it('writes voltage and current the way linemen do', () => {
    const box: [number, number, number, number] = [-100, 30, -90, 40], geometry = { paths: [[[-96, 35], [-95, 35]]] };
    const label = (attributes: Record<string, unknown>) => normalizeArcGIS(LAYER_INDEX.get('hifld-transmission')!, [{ attributes: { OBJECTID: 1, ...attributes }, geometry }], { oid: 'OBJECTID' }, box)[0].label;
    expect(label({ VOLTAGE: 138, TYPE: 'AC; OVERHEAD' })).toBe('138 kV AC, overhead transmission line');
    expect(label({ VOLTAGE: 500, TYPE: 'DC; UNDERGROUND' })).toBe('500 kV DC, underground transmission line');
    expect(label({ VOLTAGE: -999999, TYPE: 'OVERHEAD' })).toBe('overhead transmission line');
  });
});
describe('national pipeline maps (EIA)', () => {
  // Records as the live services gave them on 2026-12-28; the first host of these maps stopped answering.
  const box: [number, number, number, number] = [-100, 30, -90, 40], geometry = { paths: [[[-96, 35], [-95, 35]]] };
  const read = (id: string, attributes: Record<string, unknown>) => normalizeArcGIS(LAYER_INDEX.get(id)!, [{ attributes, geometry }], { oid: 'FID' }, box)[0];
  it('names the operator and the line of every record', () => {
    expect(read('eia-gas', { FID: 1, TYPEPIPE: 'Interstate', Operator: 'Columbia Gas Trans Co', Status: 'Operating' })).toMatchObject({ name: 'Columbia Gas Trans Co', label: 'interstate natural gas transmission pipeline', a: { Operator: 'Columbia Gas Trans Co', Type: 'Interstate', Status: 'Operating' } });
    expect(read('eia-crude', { FID: 1, Opername: 'ENBRIDGE', Pipename: 'LSr Project' })).toMatchObject({ name: 'LSr Project', a: { Operator: 'ENBRIDGE' } });
    expect(read('eia-hgl', { FID: 1, Opername: 'KINDER MORGAN', Pipename: 'Cochin Pipeline' })).toMatchObject({ name: 'Cochin Pipeline', a: { Operator: 'KINDER MORGAN' } });
  });
});
