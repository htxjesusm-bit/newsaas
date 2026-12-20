import { describe, expect, it } from 'vitest';
import { classifyLayer, classifyOsm, normalizeArcGIS, normalizeOsm, overpassTileQuery, tileBBox, validTile } from './gisFetch';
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
