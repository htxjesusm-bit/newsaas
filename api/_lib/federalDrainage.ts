/**
 * Drainage that federal agencies map across the whole country, for the many places whose own city or county publishes
 * none: stormwater pipes and channels in the National Hydrography Dataset, and the road culverts every state must report
 * to the National Bridge Inventory. Connected 2026-12-19.
 *
 * Left out on purpose: NHD "aqueduct, underground" (about half of a sample were field drains in Indiana, not water
 * supply), siphons, penstocks, "general case" pipelines whose contents are not stated, and "underground conduit", which
 * in NHD is a natural channel through soluble rock.
 */
import type { BBox, RefLayer, RefSource } from './gisRegistry.js';

const US: BBox = [-180, 17.5, -64.5, 71.6];
const NHD = 'https://hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer/6';
const text = (v: unknown) => { const t = String(v ?? '').trim().replace(/\s+/g, ' '); return t && !/^(<null>|n\/?a|unknown|0)$/i.test(t) ? t : undefined; };
/** FCode, the code USGS gives each kind of line, in USGS's own words. */
const FCODE: Record<string, string> = {
  42820: 'Stormwater pipeline', 42821: 'Stormwater pipeline, at or near the surface', 42822: 'Stormwater pipeline, elevated', 42823: 'Stormwater pipeline, underground', 42824: 'Stormwater pipeline, underwater', 33603: 'Stormwater canal or ditch',
};
// Sparse layers: one larger tile (about 4 km) answers for 64 street tiles, so the agencies get far fewer questions and the
// stored copies serve many more views. The densest place, Los Angeles, has about 160 pipes in one.
const nhd: Pick<RefLayer, 'geometry' | 'adapter' | 'url' | 'tileZoom' | 'minZoom' | 'coverage' | 'fields' | 'derive'> = { geometry: 'line', adapter: 'snapshot', url: NHD, tileZoom: 13, minZoom: 15.5, coverage: US, fields: [['kind', 'USGS feature type'], ['gnis_name', 'Name'], ['lengthkm', 'Length (km)'], ['fdate', 'Feature date', 'date'], ['permanent_identifier', 'USGS identifier']], derive: (a) => ({ kind: FCODE[String(a.fcode)] }) };
/** Coding guide items 43A (material) and 22 (owner), FHWA. */
const MATERIAL: Record<string, string> = { 1: 'Concrete', 2: 'Concrete, continuous', 3: 'Steel', 4: 'Steel, continuous', 5: 'Prestressed concrete', 6: 'Prestressed concrete, continuous', 7: 'Wood', 8: 'Masonry', 9: 'Aluminum or iron', 0: 'Other' };
const OWNER: Record<string, string> = { '01': 'State highway agency', '02': 'County highway agency', '03': 'Town or township highway agency', '04': 'City or municipal highway agency', '11': 'State park or forest agency', '12': 'Local park or forest agency', '21': 'Other state agency', '25': 'Other local agency', '26': 'Private', '27': 'Railroad', '31': 'State toll authority', '32': 'Local toll authority', '60': 'Other federal agency' };
const pad = (v: unknown) => String(v ?? '').padStart(2, '0');

export const FEDERAL_DRAINAGE_SOURCES: RefSource[] = [
  {
    id: 'usgs-nhd-storm', provider: 'U.S. Geological Survey', name: 'Stormwater pipes and channels, National Hydrography Dataset', homepage: 'https://www.usgs.gov/national-hydrography', class: 'regional_dataset', confidence: 'estimated',
    contents: 'About 52,400 stormwater pipes (10,600 km) and 4,300 stormwater channels (1,900 km) that carry mapped streams and runoff underground or in lined channels. Most are in Southern California, Kentucky, Indiana, Minnesota and Oregon.', coverageLabel: 'Parts of the United States', geometry: 'Lines',
    license: 'U.S. public domain (USGS).', attribution: 'USGS The National Map: National Hydrography Dataset', updated: 'Each line carries its own date', crs: 'Served in WGS 84',
    accuracy: 'Mapped for use at 1:24,000 or closer: a line can be 12 m (40 ft) or more from the pipe.', limitations: 'Trunk drainage only, not a city’s full storm sewer network. No diameters or depths.', access: 'USGS National Hydrography Dataset, indexed by tile from the public map service.',
    layers: [
      { ...nhd, id: 'nhd-storm-pipe', title: 'Stormwater pipes (USGS)', layer: 'storm', noun: 'Storm drain (USGS)', where: 'fcode IN (42820,42821,42822,42823,42824)', describe: (a) => ({ name: text(a.gnis_name) ?? 'Stormwater pipe', label: FCODE[String(a.fcode)] }) },
      { ...nhd, id: 'nhd-storm-channel', title: 'Stormwater channels (USGS)', layer: 'storm', noun: 'Open drainage channel (USGS)', where: 'fcode=33603', describe: (a) => ({ name: text(a.gnis_name) ?? 'Stormwater channel', label: FCODE[String(a.fcode)] }) },
    ],
  },
  {
    id: 'fhwa-nbi-culverts', provider: 'Federal Highway Administration', name: 'Large road culverts, National Bridge Inventory', homepage: 'https://www.fhwa.dot.gov/bridge/nbi.cfm', class: 'regional_dataset', confidence: 'estimated',
    contents: 'About 147,500 culverts that carry water under public roads, each 20 ft or longer along the road.', coverageLabel: 'United States', geometry: 'Points',
    license: 'U.S. government work, unrestricted public use.', attribution: 'FHWA National Bridge Inventory (USDOT BTS, NTAD)', updated: '2025-06-20', crs: 'Served in WGS 84',
    accuracy: 'Positions are reported by each state and not stated to a tolerance; some are tens of meters off.', limitations: 'Only culverts long enough to count as bridges (20 ft or more). Smaller culverts and city storm drains are not in it. No burial depths.', access: 'Public ArcGIS feature service; no key.',
    layers: [{ id: 'nbi-culvert', title: 'Large road culverts (FHWA)', layer: 'storm', noun: 'Culvert (National Bridge Inventory)', symbol: 'C', geometry: 'point', adapter: 'arcgis', url: 'https://services.arcgis.com/xOi1kZaI0eWDREZv/arcgis/rest/services/NTAD_National_Bridge_Inventory/FeatureServer/0', tileZoom: 13, minZoom: 15.5, coverage: US,
      // Service under the structure: 5 waterway, 6 to 9 waterway with a road, railroad or relief.
      where: "STRUCTURE_TYPE_043B='19' AND SERVICE_UND_042B IN ('5','6','7','8','9')",
      ask: ['OBJECTID', 'STRUCTURE_NUMBER_008', 'FEATURES_DESC_006A', 'FACILITY_CARRIED_007', 'LOCATION_009', 'YEAR_BUILT_027', 'STRUCTURE_KIND_043A', 'MAIN_UNIT_SPANS_045', 'STRUCTURE_LEN_MT_049', 'OWNER_022', 'CULVERT_COND_062'],
      derive: (a) => ({ material: MATERIAL[String(a.STRUCTURE_KIND_043A)], owner: OWNER[pad(a.OWNER_022)], length: typeof a.STRUCTURE_LEN_MT_049 === 'number' && a.STRUCTURE_LEN_MT_049 > 0 ? `${Math.round(a.STRUCTURE_LEN_MT_049 * 3.28084)} ft` : undefined }),
      fields: [['FEATURES_DESC_006A', 'Crosses'], ['FACILITY_CARRIED_007', 'Road'], ['LOCATION_009', 'Location'], ['owner', 'Owner'], ['material', 'Material'], ['MAIN_UNIT_SPANS_045', 'Barrels or spans'], ['length', 'Length along the road'], ['YEAR_BUILT_027', 'Built'], ['CULVERT_COND_062', 'Condition (0 to 9)'], ['STRUCTURE_NUMBER_008', 'Structure number']],
      describe: (a) => ({ name: text(a.FEATURES_DESC_006A) ? `Culvert at ${text(a.FEATURES_DESC_006A)}` : 'Road culvert', label: text(a.FACILITY_CARRIED_007) }) }],
  },
];
