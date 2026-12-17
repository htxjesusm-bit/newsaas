/**
 * Existing utilities drawn in North Carolina DOT road project plans, mostly 2012 to 2022, statewide. Each record was surveyed or
 * located for one project and shows conditions on that plan's date. Proposed work is left out (layerFilter.ts).
 */
import type { BBox, RefLayer, RefLayerId, RefSource } from './gisRegistry.js';

const s = (v: unknown) => (v === null || v === undefined || /^\s*(unknown|EO[IS]|END)?\s*$/i.test(String(v)) ? undefined : String(v).trim());
const NORTH_CAROLINA: BBox = [-84.4, 33.8, -75.4, 36.65];
const at = (n: string, i: number) => `https://services.arcgis.com/NuWFvHYDMVmmxMeM/arcgis/rest/services/Design_Files_${n}/FeatureServer/${i}`;
const layer = (n: string, i: number, kind: RefLayerId, noun: string, geometry: 'line' | 'point', type?: string): RefLayer => ({
  id: `ncdot-${n.toLowerCase().replace(/_/g, '-')}`, title: `NCDOT plans: ${n.replace(/_/g, ' ').toLowerCase()}`, layer: kind, noun, geometry, adapter: 'arcgis', url: at(n, i), tileZoom: 16, minZoom: geometry === 'line' ? 15.5 : 17, coverage: NORTH_CAROLINA,
  fields: [['AssoCADAnno', 'Note on the plan'], ['LocationAccuracy', 'Location accuracy'], ['ProjectID', 'NCDOT project'], ['LetDate', 'Plan advertised', 'date']],
  describe: (a) => ({ name: [noun, s(a.AssoCADAnno)].filter(Boolean).join(', '), label: (type && s(a[type])?.toLowerCase() === 'manhole' ? `${noun.split(' ')[0]} manhole` : noun) + ' (road plan)' }),
});
export const DOT_DESIGN_SOURCES: RefSource[] = [{
  id: 'ncdot-designs', provider: 'North Carolina Department of Transportation', name: 'Existing utilities in road project plans', homepage: 'https://connect.ncdot.gov/resources/gis/', class: 'official_record', confidence: 'recorded',
  contents: 'About 567,000 existing power, telephone, cable TV, gas, water, sewer and storm records from project plans.', coverageLabel: 'Road project areas across North Carolina', geometry: 'Lines and points',
  license: 'NCDOT: no warranty; not liable for errors of omission, commission or position.', attribution: 'North Carolina Department of Transportation', updated: 'Plans mostly from 2012 to 2022', crs: 'Served in WGS 84',
  accuracy: 'Not stated for most records.', limitations: 'Project areas only, as they stood on the plan date; not as-built. Utilities may have moved since. No depths.', access: 'Public NCDOT ArcGIS feature services; no key.',
  layers: [
    layer('Gas_Lines', 19, 'gas', 'Gas line', 'line'), layer('Power_Lines', 18, 'electric', 'Electric line', 'line'), layer('Sewer_Pipes', 16, 'sewer', 'Sewer pipe', 'line'), layer('Storm_Pipes', 15, 'storm', 'Storm pipe', 'line'),
    layer('Telephone_Lines', 14, 'telecom', 'Telephone line', 'line'), layer('TV_Lines', 13, 'telecom', 'Cable TV line', 'line'), layer('Water_Pipes', 12, 'water', 'Water line', 'line'),
    layer('Gas_Structures', 11, 'gas', 'Gas structure', 'point'), layer('Power_Structures', 10, 'electric', 'Power structure', 'point'), layer('Sewer_Structures', 9, 'sewer', 'Sewer structure', 'point', 'Type'), layer('Storm_Structures', 8, 'storm', 'Storm structure', 'point', 'Type'),
    layer('Telephone_Structures', 7, 'telecom', 'Telephone structure', 'point'), layer('TV_Structures', 6, 'telecom', 'Cable TV structure', 'point'), layer('Water_Structures', 0, 'water', 'Water structure', 'point'),
  ],
}];
