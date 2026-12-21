import type { RefLayer, RefSource } from './gisRegistry.js';

/** A published inventory describes service at a location. It does not supply the path to the main. */
const servicePoint: Pick<RefLayer, 'geometry' | 'layer' | 'noun' | 'fields' | 'symbol' | 'tileZoom' | 'minZoom' | 'describe'> = {
  geometry: 'point', layer: 'water', noun: 'Water service line (inventory record)', symbol: 'S',
  tileZoom: 16, minZoom: 15.5, fields: [],
  describe: () => ({ name: 'Water service inventory', label: 'Inventory location only · route and depth unavailable' }),
};

export const CITY_INVENTORIES: RefSource[] = [
  {
    id: 'chicago-dwm', provider: 'Chicago Department of Water Management', name: 'Chicago service inventory addresses',
    homepage: 'https://sli.chicagowaterquality.org/', class: 'regional_dataset', confidence: 'estimated',
    contents: '422,757 distinct address points matched to the 2025 inventory. Addresses, material and customer attributes are omitted.',
    coverageLabel: 'Chicago, Illinois', geometry: 'Points',
    license: 'City inventory facts released under the Illinois Freedom of Information Act. Cook County Address Points, public domain.',
    attribution: 'Chicago DWM 2025 inventory via Inside Climate News, Grist and WBEZ. Coordinates from Cook County GIS, 78yw-iddh.',
    updated: '2025 inventory, matched December 2026', crs: 'WGS 84',
    accuracy: 'County address points. The number, street, direction, city and ZIP agree. An address point can be far from the actual connection.',
    limitations: 'No pipe path, connection position, material or operating status. Ambiguous and unmatched records are left out.',
    access: 'Raw public inventory and Cook County public address points. Only matched coordinates are stored.',
    layers: [{ ...servicePoint, id: 'chicago-inventory', title: 'Chicago water service inventory', adapter: 'snapshot',
      noStore: true, coverage: [-88, 41.6, -87.5, 42.05], describe: () => ({ name: 'Water service inventory', label: 'Address point · pipe location unknown' }) }],
  },
  {
    id: 'dallas-dwu', provider: 'Dallas Water Utilities', name: 'Dallas water service inventory',
    homepage: 'https://dallascityhall.com/departments/waterutilities/Pages/Lead-and-Copper-.aspx',
    class: 'official_record', confidence: 'estimated', coverageLabel: 'Dallas, Texas', geometry: 'Points',
    contents: 'Inventory points published in the Dallas Water Utilities public service line viewer.',
    license: 'City of Dallas, informational use, as is. No survey accuracy or warranty.',
    attribution: 'City of Dallas, Dallas Water Utilities', updated: 'Live city viewer', crs: 'Texas North Central (EPSG:2276), served in WGS 84',
    accuracy: 'Approximate inventory locations. The city expressly disclaims survey accuracy.',
    limitations: 'A point in the inventory does not establish the path, depth or condition of a pipe.',
    access: 'Public read-only city viewer. Ractify requests the record identifier and geometry only.',
    layers: [{ ...servicePoint, id: 'dallas-inventory', title: 'Dallas water service inventory', adapter: 'arcgis',
      url: 'https://services2.arcgis.com/rwnOSbfKSwyTBcwN/arcgis/rest/services/ServiceLine_viewing_270d198a2a4f44cdbc63b617e6c52ff2/FeatureServer/0',
      coverage: [-97.065, 32.60, -96.54, 33.02], ask: ['OBJECTID'] }],
  },
];

const status: Record<string, string> = { EFF: 'Effective', ADC: 'Administratively continued', EXP: 'Expired' };
export const COMBINED_OUTFALLS: RefSource = {
  id: 'epa-cso-inventory', provider: 'U.S. Environmental Protection Agency', name: 'Combined sewer overflow outfalls',
  homepage: 'https://echo.epa.gov/tools/data-downloads/cso-inventory-summary', class: 'regional_dataset', confidence: 'estimated',
  contents: '6,565 permit features with outfall coordinates. Some share an outlet.',
  coverageLabel: 'Parts of the United States and Puerto Rico', geometry: 'Points', license: 'U.S. government data, public access',
  attribution: 'US EPA, ECHO, National Combined Sewer Overflow Inventory', updated: 'December 2026', crs: 'WGS 84',
  accuracy: 'Positions supplied by permitting authorities. The facility address is never used to locate a missing outfall.',
  limitations: 'Outfalls only. A record does not establish current discharge or operating status. Includes expired permits. Closed, terminated and unlocatable records are omitted.',
  access: 'EPA public data, indexed by map tile.',
  layers: [{
    id: 'epa-cso', title: 'Combined sewer overflow outfalls (EPA)', layer: 'sewer', noun: 'Combined sewer outfall',
    geometry: 'point', adapter: 'snapshot', symbol: 'O', tileZoom: 14, minZoom: 15.5, coverage: [-150, 17, -64, 72], noStore: true,
    fields: [['permit', 'NPDES permit'], ['outfall', 'Outfall number'], ['permitStatus', 'Permit status']],
    derive: (a) => ({ permitStatus: status[String(a.status)] }),
    describe: (a) => ({ name: 'Combined sewer outfall', label: a.treated ? 'Treated overflow outfall' : 'Overflow outfall' }),
  }],
};

function support(id: string, title: string, layer: RefLayer['layer'], noun: string, symbol: string): RefLayer {
  return {
    id, title, layer, noun, symbol, geometry: 'point', adapter: 'snapshot', tileZoom: 14, minZoom: 15.5,
    coverage: [-180, 17, -64, 72], noStore: true,
    fields: [['OBJECTID', 'FAA obstacle ID'], ['height', 'Height above ground', 'ft'], ['horizontal', 'Horizontal tolerance ±', 'ft'], ['vertical', 'Vertical tolerance ±', 'ft']],
    describe: (a) => ({ name: noun, label: `${a.height} ft tall · position ±${a.horizontal} ft` }),
  };
}

export const FAA_SUPPORTS: RefSource = {
  id: 'faa-dof', provider: 'Federal Aviation Administration', name: 'Utility structures with reported heights',
  homepage: 'https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dof/', class: 'regional_dataset', confidence: 'estimated',
  contents: '16,619 transmission towers, 1,167 wire support poles and 40 antennas in the FAA Digital Obstacle File.',
  coverageLabel: 'Selected structures across the United States', geometry: 'Points',
  attribution: 'Federal Aviation Administration, Digital Obstacle File', license: 'U.S. government data, public access',
  updated: 'November 22, 2026 cycle', crs: 'WGS 84',
  accuracy: 'Single FAA-verified structures with horizontal tolerances of 20, 50 or 100 ft. Check each record for its vertical tolerance.',
  limitations: 'Aviation obstacles are a subset of utility structures. No wire path, connection, carrier, service or clearance is implied.',
  access: 'FAA public release, indexed by tile.',
  layers: [
    support('faa-transmission', 'Transmission towers (FAA)', 'electric', 'Transmission tower', 'T'),
    support('faa-pole', 'Utility poles (FAA)', 'pole', 'Wire support pole (utility unspecified)', 'P'),
    support('faa-antenna', 'Antennas (FAA)', 'telecom', 'Antenna', 'A'),
  ],
};
