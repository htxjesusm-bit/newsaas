import { MIXED } from './mixedSystems.data.js';

/**
 * Layers of one publisher that hold the same table, told apart only by how its own map draws them. Asked without a
 * condition, each returns every record, so one pipe would show as two utilities. Conditions are the publisher's own
 * codes, read from its map symbols or type field (2026-12-17).
 */
const ONLY: Record<string, string> = {
  // Forest Service and BLM: the same tables hold fences, corrals, dikes and firebreaks.
  'apps.fs.usda.gov/arcx/rest/services/edw/edw_rangemanagement_01/mapserver/1': "feature_type='WATER_SYSTEM_RANGE'",
  'gis.blm.gov/idarcgis/rest/services/range/blm_id_range_improvement_line/mapserver/0': "LINE_FEAT='PIPELINE'",
  'gis.blm.gov/orarcgis/rest/services/facility/blm_or_structures/mapserver/1': "STRCT_ARC_TYPE='Pipeline (Water)'",
  'services1.arcgis.com/kbxwqrrfwyeylgp4/arcgis/rest/services/blm_or_structures_line_hub/featureserver/1': "STRCT_ARC_TYPE='Powerline'",
  // Reclamation: canals and flumes are open water, and tunnels lie at depths the record does not give.
  'services1.arcgis.com/ixd30sld6f8mq7v5/arcgis/rest/services/reclamationconveyancelines/featureserver/0': "assettype='Pipe'",
  // King County WA: D = stormwater, S = wastewater, C = both. 1,931,883 side sewers in one table.
  'gismaps.kingcounty.gov/arcgis/rest/services/wastewater/kcwtd_localconveyance/mapserver/6': "NMNL_PRBL_FLOW_CODE='D'",
  'gismaps.kingcounty.gov/arcgis/rest/services/wastewater/kcwtd_localconveyance/mapserver/7': "NMNL_PRBL_FLOW_CODE IN ('S','C')",
  'services3.arcgis.com/0z17zzwwifqryfyb/arcgis/rest/services/potable_water/featureserver/20': "TYPE='ServiceLine'",
  'services3.arcgis.com/0z17zzwwifqryfyb/arcgis/rest/services/potable_water/featureserver/9': "TYPE IN ('DistributionMain','TransmissionMain')",
  // Utility drawings that also hold junction marks, text, proposed lines (Pulaski VA) or streams (Martinsville VA).
  'services2.arcgis.com/kdpbmuh4cgppo6ob/arcgis/rest/services/town_of_pulaski_waterlines/featureserver/0': "Layer='Pipes'",
  'services8.arcgis.com/qpxjkrccvgurcshx/arcgis/rest/services/waterlines_all/featureserver/0': "Layer LIKE 'm_w_%'",
  // Warner Robins GA: 9,700 of 24,575 "lines" are millimetre strokes of drawing text beside the real mains.
  'services1.arcgis.com/ug5xgqbhsd8zuzzm/arcgis/rest/services/centerville_water_distribution_wfl1/featureserver/8': 'Shape__Length>1',
};
// MIXED: one table, two systems. The publisher's own column tells storm records from sewage, and each half is listed on
// its own (found by scripts/check-us-mixed.mts, written by scripts/build-us-catalog.mts).
/** Road project plans also hold proposed work that may never have been built. */
const NCDOT_PLANS = /^services\.arcgis\.com\/nuwfvhydmvmmxmem\/arcgis\/rest\/services\/design_files_/;
const keyOf = (url: string) => url.toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
/**
 * The id of a listed layer: a hash of its address, except for the second half of a split table, which shares its address
 * with the first. A browser can name such an entry only together with the address it belongs to.
 */
export const listedId = (url: string, asked: unknown, hash: string): string => (typeof asked === 'string' && MIXED[asked]?.url === url ? asked : hash);
export const hasFilter = (url: string | undefined, id = ''): boolean => !!url && (id in MIXED || keyOf(url) in ONLY || NCDOT_PLANS.test(keyOf(url)));
/** The condition every request for this layer's records carries. */
export const whereOf = (url: string, id = ''): string => MIXED[id]?.where ?? ONLY[keyOf(url)] ?? (NCDOT_PLANS.test(keyOf(url)) ? "DesignFileStatus='Existing'" : '1=1');
