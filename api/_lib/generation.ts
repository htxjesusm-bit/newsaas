import type { RefSource } from './gisRegistry.js';

export const GENERATION: RefSource[] = [
  {
    id: 'uswtdb', name: 'United States Wind Turbine Database', provider: 'U.S. Geological Survey, LBNL and ACP',
    homepage: 'https://energy.usgs.gov/uswtdb/data/', class: 'regional_dataset', confidence: 'estimated',
    contents: '76,940 onshore wind turbine locations with the highest location confidence rating.',
    coverageLabel: '45 US states', geometry: 'Turbine base points', crs: 'WGS 84',
    attribution: 'USGS, Lawrence Berkeley National Laboratory and American Clean Power Association, USWTDB v9.1',
    license: 'Public data, no use constraints in release metadata.', updated: 'September 2026',
    accuracy: 'Imagery checked by the publisher. Some towers were under construction. Hub heights require full attribute confidence.',
    limitations: 'A tower height ends at the hub. Blade reach, wires, connection points and current operating status are unknown.',
    access: 'USWTDB public CSV release, indexed by tile.',
    layers: [{
      id: 'usgs-wind', title: 'Wind turbines (USWTDB)', layer: 'electric', noun: 'Wind turbine', symbol: 'W',
      adapter: 'snapshot', geometry: 'point', noStore: true, tileZoom: 14, minZoom: 15.5, coverage: [-180, 18, -66, 72],
      fields: [['OBJECTID', 'USWTDB case ID'], ['project', 'Wind project'], ['hub', 'Hub height (m)']],
      describe: (a) => ({ name: 'Wind turbine', label: a.hub ? `Hub height ${a.hub} m` : 'Tower location only' }),
    }],
  },
  {
    id: 'eia-generation', name: 'US power plants', provider: 'U.S. Energy Information Administration',
    homepage: 'https://www.eia.gov/electricity/data/eia860/',
    class: 'regional_dataset', confidence: 'estimated', coverageLabel: 'All 50 states and DC',
    contents: '14,325 plants with operable generators and their combined nameplate capacity.',
    geometry: 'Facility points', crs: 'Served in WGS 84', updated: '2025 annual report',
    attribution: 'US Energy Information Administration, Form EIA-860, 2025', license: 'Public US government data.',
    accuracy: 'Approximate facility locations. Several generators can share a site.',
    limitations: 'Facility points do not locate individual equipment, cables or service connections. Current operation is unconfirmed.',
    access: 'EIA-860 plant and operable generator workbooks via the PUDL archive, indexed by tile.',
    layers: [{
      id: 'eia-plants', title: 'Power plants (EIA)', layer: 'electric', noun: 'Power plant', symbol: 'E',
      adapter: 'snapshot', geometry: 'point', noStore: true, tileZoom: 14, minZoom: 15.5, coverage: [-180, 18, -66, 72],
      fields: [['OBJECTID', 'EIA plant code'], ['plant', 'Facility'], ['mw', 'Nameplate capacity (MW)']],
      describe: (a) => ({ name: 'Power plant', label: String(a.plant) }),
    }],
  },
];
