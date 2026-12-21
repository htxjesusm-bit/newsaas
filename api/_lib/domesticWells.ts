import type { RefSource } from './gisRegistry.js';

/** Domestic well points, separate from municipal mains and inventory addresses. */
export const DOMESTIC_WELLS: RefSource = {
  id: 'usgs-syndwell', provider: 'U.S. Geological Survey', name: 'Domestic water wells (SynDWell-US)',
  homepage: 'https://doi.org/10.5066/P13JP4JQ', class: 'regional_dataset', confidence: 'estimated',
  contents: '5,782,555 domestic well records. Reported active wells and records with no operating status. Inactive and decommissioning wells are excluded.',
  geometry: 'Points', coverageLabel: 'Contiguous United States, where data is available',
  license: 'CC0 1.0 Universal', attribution: 'McCarthy et al., USGS, Synthesized Domestic Well Database for the Conterminous United States, doi:10.5066/P13JP4JQ',
  updated: 'January 2026 release, records through 2024', crs: 'NAD83 (EPSG:4269), displayed on WGS 84',
  accuracy: 'Positions vary by source. Many are approximate or unverified and may fall on another property. Check the individual record.',
  limitations: 'A well record does not establish current use or a connection to a building. Depth is the reported bore depth below land surface. Missing and outlier depths are omitted.',
  access: 'Public USGS ScienceBase release, indexed by map tile.',
  layers: [{ id: 'usgs-domestic-well', title: 'Domestic water wells (USGS)', layer: 'water', noun: 'Domestic water well', symbol: 'W',
    geometry: 'point', adapter: 'snapshot', noStore: true, tileZoom: 15, minZoom: 15.5, coverage: [-125, 24, -65, 50],
    fields: [['OBJECTID', 'SynDWell ID'], ['status', 'Operating status'], ['position', 'Source location check'], ['method', 'Position information'], ['depth', 'Well depth', 'ft']],
    describe: (a) => ({ name: 'Domestic water well', label: a.depth ? `Well depth ${a.depth} ft · approximate location` : 'Well depth unavailable · approximate location' }),
  }],
};
