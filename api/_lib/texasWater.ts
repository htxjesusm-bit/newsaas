import type { BBox, RefSource } from './gisRegistry.js';

// The public service inventories are location indexes. Only the publisher's identifier and geometry leave the service.
type Inventory = [string, string, string, string, string, BBox, number];
const inventories: Inventory[] = [
  ["Addison", "Town of Addison", "174bb95b9fea4ac1bc37951262b75390", "https://services2.arcgis.com/M5mzKG9YWYJySP6Q/arcgis/rest/services/ServiceLine_viewing_a3b9f690105944269bee32c5a8e7e27f/FeatureServer/0", "OBJECTID", [-96.856, 32.933, -96.809, 32.987], 4485],
  ["Aqua WSC", "Aqua Water Supply Corporation", "6a760e3605b44b3e929a81f99ece6d03", "https://services1.arcgis.com/Ys1MLsY4ZafrQRAb/arcgis/rest/services/AGOL_Lead_and_Copper/FeatureServer/0", "OBJECTID", [-97.764, 29.689, -97.05, 30.446], 29707],
  ["Beaumont", "City of Beaumont, Texas", "9a43262a08574149af82222b69bc69f9", "https://services.arcgis.com/wyDgaTdYqIafVmj4/arcgis/rest/services/ServiceLine_Public_View/FeatureServer/0", "OBJECTID", [-94.254, 29.896, -94.005, 30.209], 47698],
  ["Bryan", "City of Bryan Geographic Information Services", "49743b4245ca45acb83b0cb75137cbd3", "https://services6.arcgis.com/skDYeFloTW88hhip/arcgis/rest/services/Service_Lines_Final_2/FeatureServer/0", "OBJECTID", [-96.493, 30.588, -96.282, 30.738], 33931],
  ["Cedar Park", "City of Cedar Park", "4a775e87678a44aeaeb2e2f2b3afb7c3", "https://services3.arcgis.com/38ymeJ0buVXLAhvG/arcgis/rest/services/Service_Line/FeatureServer/1", "FID", [-97.906, 30.449, -97.748, 30.558], 22696],
  ["Cleburne", "City of Cleburne", "f45cf337881d4e76bebe532c9704de21", "https://services7.arcgis.com/WEJ0wdJDbPbVfsyN/arcgis/rest/services/ServiceLine_viewing_b8002ef8c3c24c8f9518c2880f7e584d/FeatureServer/0", "OBJECTID", [-97.445, 32.281, -97.355, 32.424], 14208],
  ["Grand Prairie", "City Of Grand Prairie, Texas", "6b5fc9a395b24b8f8c2942d760aa53aa", "https://services2.arcgis.com/CqeHAxo0ujDIfHnl/arcgis/rest/services/ServiceLine_viewing_5d3e1b439d0b48dbae266716b8683922/FeatureServer/0", "OBJECTID", [-97.081, 32.52, -96.93, 32.816], 51309],
  ["Humble", "City of Humble", "5ad77335147a4dc78b7b1bf31c462385", "https://services1.arcgis.com/JDTjnqpSnOe5tCBg/arcgis/rest/services/Lead_Service_Line_Inventory_2024/FeatureServer/0", "OBJECTID", [-95.285, 29.954, -95.243, 30.024], 4361],
  ["Irving", "City of Irving", "0fc74bf5504e4ba6b5f94205fba0988e", "https://services3.arcgis.com/OfsJXUlu8pSkbl7B/arcgis/rest/services/Lead_Services_Merge/FeatureServer/7", "OBJECTID", [-97.035, 32.776, -96.889, 32.953], 51374],
  ["Kerrville", "City of Kerrville", "406575c64e2e46eb8c785c95b934bd17", "https://services1.arcgis.com/Ijqs2ihddUy84otW/arcgis/rest/services/ServiceLine_viewing_38d832a9eb9a44999fdda1b728de59c3/FeatureServer/0", "objectid", [-99.206, 29.967, -99.081, 30.1], 10512],
  ["La Porte", "City of La Porte, Texas GIS", "95661ee5c2034346bf4b80da7d4f550d", "https://services3.arcgis.com/K8W2oZWmBOVHwjhP/arcgis/rest/services/ServiceLine_viewing_53d04507e03741a48bb6c73a4539f214/FeatureServer/0", "OBJECTID", [-95.113, 29.615, -94.997, 29.742], 11541],
  ["San Marcos", "City of San Marcos", "de9e9a40ce6743b4ba1b56672c3d75b1", "https://services1.arcgis.com/Hug9pbs2TYetbCha/arcgis/rest/services/ServiceLine_viewing_960a04e165f44cb78a9c142c19f1685b/FeatureServer/0", "OBJECTID", [-98.03, 29.801, -97.861, 29.96], 17682],
  ["Tyler", "City of Tyler", "e8528685aa164e729544dcdacd54c0af", "https://services5.arcgis.com/RmXXW3PwBZGOxlSe/arcgis/rest/services/ServiceLine_viewing_8e7ff73744da4b199067b5ccc9b40051/FeatureServer/0", "OBJECTID", [-95.418, 32.229, -95.211, 32.468], 41838],
];
export const TEXAS_WATER: RefSource[] = inventories.map(([area, provider, item, url, oid, coverage, count]) => {
  const id = 'tx-' + area.toLowerCase().replaceAll(' ', '-');
  return {
    id, provider, name: area + ' water service inventory',
    homepage: 'https://www.arcgis.com/home/item.html?id=' + item,
    class: 'regional_dataset', confidence: 'estimated', coverageLabel: area + ', Texas', geometry: 'Points',
    contents: `${count.toLocaleString('en-US')} public water service inventory records at the last check.`,
    license: 'See the publisher’s public viewer for terms of use.', attribution: provider,
    updated: 'Live inventory, checked December 2026', crs: 'Served in WGS 84',
    accuracy: 'Inventory points can represent addresses or accounts. Several records may share one location.',
    limitations: 'No route, pipe depth, material, building connection or active service can be inferred.',
    access: 'Public ArcGIS inventory. Only object IDs and coordinates are requested.',
    layers: [{
      id: id + '-inventory', title: area + ' water service inventory', layer: 'water',
      noun: 'Water service line (inventory record)', symbol: 'S', geometry: 'point', adapter: 'arcgis',
      tileZoom: 16, minZoom: 15.5, coverage, url, noStore: true, ask: [oid], fields: [],
      describe: () => ({ name: 'Water service inventory', label: 'Inventory location only · route and depth unavailable' }),
    }],
  };
});

export const TEXAS_WELLS: RefSource = {
  id: 'twdb-wells', provider: 'Texas Water Development Board', name: 'Texas water supply wells',
  homepage: 'https://www.twdb.texas.gov/groundwater/data/data-well-reports.asp',
  class: 'regional_dataset', confidence: 'estimated', coverageLabel: 'Texas, all 254 counties', geometry: 'Points',
  contents: '175,758 additional reported water wells, including domestic, public supply, irrigation and livestock wells.',
  license: 'TWDB public downloads. The publisher disclaims accuracy and completeness.',
  attribution: 'Texas Water Development Board, Groundwater Database and Submitted Drillers Reports',
  updated: 'December 21, 2026', crs: 'WGS 84',
  accuracy: 'Driller locations can be inaccurate. Reported use may be proposed. Depth is the bore depth below land surface.',
  limitations: 'No evidence of current operation or a connection to a house. Known plugging matches and location errors excluded.',
  access: 'Public statewide downloads indexed by map tile.',
  layers: [{
    id: 'tx-water-wells', title: 'Texas water wells (TWDB)', layer: 'water', noun: 'Water supply well', symbol: 'W',
    geometry: 'point', adapter: 'snapshot', noStore: true, tileZoom: 15, minZoom: 15.5, coverage: [-107, 25, -93, 37],
    fields: [['OBJECTID', 'TWDB record ID'], ['use', 'Reported or proposed use'], ['depth', 'Well depth', 'ft']],
    describe: a => ({ name: 'Water supply well', label: a.depth ? `Reported bore depth ${a.depth} ft` : 'Depth unavailable' }),
  }],
};
