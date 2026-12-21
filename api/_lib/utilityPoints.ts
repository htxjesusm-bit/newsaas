import type { RefLayer, RefSource } from './gisRegistry.js';

/** A published inventory describes service at a location. It does not supply the path to the main. */
const servicePoint: Pick<RefLayer, 'geometry' | 'layer' | 'noun' | 'fields' | 'symbol' | 'tileZoom' | 'minZoom' | 'describe'> = {
  geometry: 'point', layer: 'water', noun: 'Water service line (inventory record)', symbol: 'S',
  tileZoom: 16, minZoom: 15.5, fields: [],
  describe: () => ({ name: 'Water service inventory', label: 'Inventory location only · route and depth unavailable' }),
};

export const CITY_INVENTORIES: RefSource[] = [
  {
    id: 'bay-city-inventory', provider: 'City of Bay City', name: 'Water service laterals',
    homepage: 'https://www.arcgis.com/home/item.html?id=339481ea21ea4edf9d680bff7cdb2cff',
    class: 'regional_dataset', confidence: 'estimated', coverageLabel: 'Bay City, Michigan', geometry: 'Lines',
    contents: 'Water service laterals from the public service inventory. Only geometry and object IDs are requested.',
    attribution: 'City of Bay City', license: 'Public map layer. Consult the publisher for reuse terms.',
    updated: 'Live inventory', crs: 'Served in WGS 84',
    accuracy: 'Publisher alignment. Individual connections have not been field verified.',
    limitations: 'Depth, service status and precise property connections are unconfirmed.',
    access: 'Public ArcGIS map service.',
    layers: [{
      id: 'bay-city-service', title: 'Water service laterals', layer: 'water', noun: 'Water service lateral',
      adapter: 'arcgis', geometry: 'line', tileZoom: 16, minZoom: 15.5, coverage: [-83.917, 43.546, -83.851, 43.662],
      url: 'https://services6.arcgis.com/qEGIvpJUxjqfBKaP/arcgis/rest/services/Water_Services_AGO_(view)/FeatureServer/0',
      ask: ['OBJECTID'], fields: [], noStore: true,
      describe: () => ({ name: 'Water service lateral', label: 'Service inventory · depth unknown' }),
    }],
  },
  {
    id: 'seattle-private-inventory', provider: 'City of Seattle ArcGIS Online', name: 'Water service laterals (private side)',
    homepage: 'https://www.arcgis.com/home/item.html?id=61069d34b26443ab9957f3e41cf1dc91',
    class: 'regional_dataset', confidence: 'estimated', coverageLabel: 'Seattle, Washington', geometry: 'Lines',
    contents: 'Water service laterals (private side) from the public service inventory. Only geometry and object IDs are requested.',
    attribution: 'City of Seattle ArcGIS Online', license: 'Public map layer. Consult the publisher for reuse terms.',
    updated: 'Live inventory', crs: 'Served in WGS 84',
    accuracy: 'Publisher alignment. Individual connections have not been field verified.',
    limitations: 'Depth, service status and precise property connections are unconfirmed.',
    access: 'Public ArcGIS map service.',
    layers: [{
      id: 'seattle-private-service', title: 'Water service laterals (private side)', layer: 'water', noun: 'Water service lateral',
      adapter: 'arcgis', geometry: 'line', tileZoom: 16, minZoom: 15.5, coverage: [-122.431, 47.415, -122.138, 47.78],
      url: 'https://services.arcgis.com/ZOyb2t4B0UYuYNYH/arcgis/rest/services/Water_Services_SPU_and_Private/FeatureServer/1',
      ask: ['OBJECTID'], fields: [], noStore: true,
      describe: () => ({ name: 'Water service lateral', label: 'Service inventory · depth unknown' }),
    }],
  },
  {
    id: 'homer-secondary-inventory', provider: 'Homer Electric Association', name: 'Secondary electric service lines',
    homepage: 'https://www.arcgis.com/home/item.html?id=03fbfd1fcc5540839596f52233b49f02',
    class: 'regional_dataset', confidence: 'estimated', coverageLabel: 'Kenai Peninsula, Alaska', geometry: 'Lines',
    contents: 'Secondary electric service lines from the public service inventory. Only geometry and object IDs are requested.',
    attribution: 'Homer Electric Association', license: 'Public map layer. Consult the publisher for reuse terms.',
    updated: 'Live inventory', crs: 'Served in WGS 84',
    accuracy: 'Publisher alignment. Individual connections have not been field verified.',
    limitations: 'Depth, service status and precise property connections are unconfirmed.',
    access: 'Public ArcGIS map service.',
    layers: [{
      id: 'homer-secondary-service', title: 'Secondary electric service lines', layer: 'electric', noun: 'Electric service line',
      adapter: 'arcgis', geometry: 'line', tileZoom: 16, minZoom: 15.5, coverage: [-152.008, 59.342, -150.56, 60.785],
      url: 'https://services.arcgis.com/XdwPqILKwMlOaw4F/arcgis/rest/services/ServiceLines_OL/FeatureServer/0',
      ask: ['FID'], fields: [], noStore: true,
      describe: () => ({ name: 'Electric service line', label: 'Service inventory · depth unknown' }),
    }],
  },
  {
    id: 'detroit-dwsd', provider: 'Detroit Water and Sewerage Department', name: 'Detroit water service lines',
    homepage: 'https://www.arcgis.com/home/item.html?id=16cfc40871bc4d4684b7bf58085c9c10',
    class: 'official_record', confidence: 'estimated', coverageLabel: 'Detroit, Michigan', geometry: 'Lines',
    contents: 'Water service laterals from the DWSD public inventory. Only geometry and object IDs are requested.',
    attribution: 'Detroit Water and Sewerage Department, DWSD GIS', license: 'Public viewer for reference purposes only.',
    updated: 'Live city inventory', crs: 'Michigan South (EPSG:2898), served in WGS 84',
    accuracy: 'City inventory alignment. Material verification does not establish positional accuracy.',
    limitations: 'Depth and material are omitted. The city includes services with unverified materials.',
    access: 'DWSD public ArcGIS viewer.',
    layers: [{
      id: 'detroit-service', title: 'Detroit water service lines', layer: 'water', noun: 'Water service lateral',
      adapter: 'arcgis', geometry: 'line', tileZoom: 16, minZoom: 15.5, coverage: [-83.289, 42.255, -82.910, 42.481],
      url: 'https://utility.arcgis.com/usrsvcs/servers/785ae3fe403c46e48434c9f3108f9c10/rest/services/Service_Lines_Public/FeatureServer/0',
      ask: ['OBJECTID'], fields: [], noStore: true,
      describe: () => ({ name: 'Water service lateral', label: 'DWSD inventory · depth unknown' }),
    }],
  },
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
export const PERMITTED_OUTFALLS: RefSource = {
  id: 'epa-npdes-outfalls', provider: 'U.S. Environmental Protection Agency', name: 'Permitted external outfalls',
  homepage: 'https://echo.epa.gov/tools/data-downloads/icis-npdes-discharge-points-download-summary',
  class: 'regional_dataset', confidence: 'estimated', coverageLabel: 'United States', geometry: 'Points',
  contents: '56,524 stormwater and 20,564 wastewater outfall records on effective or administratively continued permits.',
  attribution: 'EPA ECHO, ICIS-NPDES discharge points', updated: 'December 2026', crs: 'NAD83 geographic coordinates',
  license: 'US government public data.', access: 'Public EPA download indexed by map tile.',
  accuracy: 'Permit feature locations only. Facility addresses and ambiguous permit types are excluded.',
  limitations: 'Multiple permits may share a location. No discharge status, pipe route or depth is implied.',
  layers: (['storm', 'sewer'] as const).map((layer): RefLayer => {
    const noun = layer === 'storm' ? 'Permitted stormwater outfall' : 'Permitted wastewater outfall';
    return {
      id: 'epa-' + layer + '-outfall', title: noun + ' (EPA)', layer, noun,
      geometry: 'point', adapter: 'snapshot', symbol: 'O', tileZoom: 14, minZoom: 15.5, coverage: [-180, 18, -66, 72], noStore: true,
      fields: [['permit', 'NPDES permit'], ['outfall', 'Outfall number'], ['permitStatus', 'Permit status']],
      derive: (a) => ({ permitStatus: status[String(a.status)] }),
      describe: () => ({ name: noun, label: 'Permit location only' }),
    };
  }),
};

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
