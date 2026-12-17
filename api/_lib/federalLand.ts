/**
 * Utility lines on federal land (national forests and BLM range, mostly unpopulated), from the agencies' own servers.
 * The same tables hold fences, corrals and dikes: only pipes, power lines and culverts are asked for (layerFilter.ts).
 */
import type { BBox, RefSource } from './gisRegistry.js';

const s = (v: unknown) => (v === null || v === undefined || /^\s*(<null>|n\/?a|unk(nown)?)?\s*$/i.test(String(v)) ? undefined : String(v).trim());
const CONUS: BBox = [-124.8, 25.8, -66.9, 49.4], IDAHO: BBox = [-117.3, 41.95, -111, 49.05], NORTHWEST: BBox = [-124.8, 41.9, -116.4, 49.05], GULF: BBox = [-97.8, 25.9, -82, 30.8];
const common = { class: 'official_record', confidence: 'recorded', crs: 'Served in WGS 84', license: 'U.S. government public data, provided as is without warranty.' } as const;

export const FEDERAL_LAND_SOURCES: RefSource[] = [
  {
    ...common, id: 'usfs-range-water', provider: 'U.S. Forest Service', name: 'Water pipelines on national forests and grasslands', homepage: 'https://data.fs.usda.gov/geodata/',
    contents: 'About 2,500 water distribution pipelines of range water systems.', coverageLabel: 'National forests and grasslands', geometry: 'Lines', attribution: 'USDA Forest Service', updated: 'As posted by the Forest Service',
    accuracy: 'Stated on each record where known.', limitations: 'Range water systems only: campground and ranger station networks are not published. No depths.', access: 'Public Forest Service ArcGIS map service; no key.',
    layers: [{ id: 'usfs-range-pipe', title: 'Forest Service water pipelines', layer: 'water', noun: 'Water supply pipe (range)', geometry: 'line', adapter: 'arcgis', url: 'https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_RangeManagement_01/MapServer/1', tileZoom: 16, minZoom: 15.5, coverage: CONUS,
      fields: [['managing_org_name', 'Managed by'], ['range_water_system_name', 'Water system'], ['year_const', 'Built']], describe: (a) => ({ name: s(a.feature_name) ?? s(a.range_water_system_name) ?? 'Range water pipeline', label: 'Water pipeline (Forest Service)' }) }],
  },
  {
    ...common, id: 'blm-idaho', provider: 'Bureau of Land Management, Idaho', name: 'Water pipelines on public range in Idaho', homepage: 'https://gbp-blm-egis.hub.arcgis.com/',
    contents: 'About 2,100 range water pipelines.', coverageLabel: 'Public land in Idaho', geometry: 'Lines', attribution: 'Bureau of Land Management, Idaho State Office', updated: 'As posted by BLM',
    accuracy: 'Stated on each record where known.', limitations: 'BLM’s own range projects only. No depths.', access: 'Public BLM ArcGIS map service; no key.',
    layers: [{ id: 'blm-id-pipe', title: 'BLM Idaho water pipelines', layer: 'water', noun: 'Water supply pipe (range)', geometry: 'line', adapter: 'arcgis', url: 'https://gis.blm.gov/idarcgis/rest/services/range/BLM_ID_Range_Improvement_Line/MapServer/0', tileZoom: 16, minZoom: 15.5, coverage: IDAHO,
      fields: [['LINE_TYPE', 'Type'], ['ADMIN_FO', 'Field office'], ['Year', 'Year'], ['COORD_SRC', 'How it was mapped']], describe: (a) => ({ name: s(a.PROJ_NAME) ?? 'Range water pipeline', label: 'Water pipeline (BLM)' }) }],
  },
  {
    ...common, id: 'blm-oregon', provider: 'Bureau of Land Management, Oregon and Washington', name: 'Pipelines, power lines and culverts on public land', homepage: 'https://gbp-blm-egis.hub.arcgis.com/',
    contents: 'About 1,300 water pipelines, 100 power lines and 28,000 road culverts.', coverageLabel: 'Public land in Oregon and Washington', geometry: 'Lines and points', attribution: 'Bureau of Land Management, Oregon State Office', updated: 'As posted by BLM',
    accuracy: 'Stated on each record where known.', limitations: 'Structures BLM tracks only.', access: 'Public BLM ArcGIS services; no key.',
    layers: [
      { id: 'blm-or-pipe', title: 'BLM Oregon water pipelines', layer: 'water', noun: 'Water supply pipe (range)', geometry: 'line', adapter: 'arcgis', url: 'https://gis.blm.gov/orarcgis/rest/services/Facility/BLM_OR_Structures/MapServer/1', tileZoom: 16, minZoom: 15.5, coverage: NORTHWEST,
        fields: [['STRCT_MAT', 'Material'], ['STRCT_STATUS', 'Status'], ['COORD_SRC', 'How it was mapped'], ['ACCURACY_FT', 'Accuracy (ft)']], describe: (a) => ({ name: s(a.STRCT_NAME) ?? s(a.PROJ_NAME) ?? 'Range water pipeline', label: 'Water pipeline (BLM)' }) },
      { id: 'blm-or-power', title: 'BLM Oregon power lines', layer: 'electric', noun: 'Electric line', geometry: 'line', adapter: 'arcgis', url: 'https://services1.arcgis.com/KbxwQRRfWyEYLgp4/arcgis/rest/services/BLM_OR_Structures_Line_Hub/FeatureServer/1', tileZoom: 14, minZoom: 13.5, coverage: NORTHWEST,
        fields: [['STRCT_STATUS', 'Status'], ['COORD_SRC', 'How it was mapped']], describe: (a) => ({ name: s(a.STRCT_NAME) ?? 'Power line', label: 'Power line (BLM)' }) },
      { id: 'blm-or-culvert', title: 'BLM Oregon culverts', layer: 'storm', noun: 'Culvert', symbol: 'C', geometry: 'point', adapter: 'arcgis', url: 'https://gis.blm.gov/orarcgis/rest/services/Facility/BLM_OR_Culverts/MapServer/0', tileZoom: 16, minZoom: 15.5, coverage: NORTHWEST,
        fields: [['MATERIAL', 'Material'], ['WIDTH_IN', 'Width (in)'], ['HGT_IN', 'Height (in)'], ['LEN_FT', 'Length (ft)'], ['ROADNUM', 'Road']], describe: (a) => ({ name: s(a.STRCT_NAME) ?? 'Culvert', label: 'Road culvert' }) },
    ],
  },
  {
    ...common, id: 'boem-gulf', provider: 'Bureau of Ocean Energy Management', name: 'Offshore pipelines, Gulf', homepage: 'https://www.data.boem.gov/Main/Mapping.aspx',
    contents: 'Oil, gas and other pipelines on the federal sea floor.', coverageLabel: 'Federal waters off Texas, Louisiana, Mississippi and Alabama', geometry: 'Lines', attribution: 'Bureau of Ocean Energy Management', updated: '2024',
    accuracy: 'From operators’ as-built surveys; not for navigation or anchoring.', limitations: 'Federal waters only. Depth under the sea floor is not published.', access: 'Public copy kept by NOAA’s National Centers for Environmental Information; no key.',
    layers: (['Gas', 'Oil'] as const).map((k, i) => ({ id: `boem-${k.toLowerCase()}`, title: `Offshore ${k.toLowerCase()} pipelines (BOEM)`, layer: k === 'Gas' ? 'gas' : 'pipeline', noun: `Offshore ${k.toLowerCase()} pipeline`, geometry: 'line', adapter: 'arcgis', url: `https://services2.arcgis.com/C8EMgrsFcRFL6LrL/arcgis/rest/services/Oil_and_Gas_Infrastructure_in_the_Gulf_of_Mexico_2024/FeatureServer/${i + 1}`, tileZoom: 12, minZoom: 11.5, coverage: GULF,
      fields: [['SDE_COMPAN', 'Operator'], ['PROD_CODE', 'Product code'], ['PPL_SIZE_C', 'Size (in)'], ['STATUS_COD', 'Status']], describe: (a) => ({ name: s(a.SEGMENT_NU) ? `Offshore pipeline segment ${s(a.SEGMENT_NU)}` : 'Offshore pipeline', label: s(a.STATUS_COD) === 'ABN' ? 'Abandoned offshore pipeline' : 'Offshore pipeline' }) })),
  },
];
