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
};
/** Road project plans also hold proposed work that may never have been built. */
const NCDOT_PLANS = /^services\.arcgis\.com\/nuwfvhydmvmmxmem\/arcgis\/rest\/services\/design_files_/;
const keyOf = (url: string) => url.toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
export const hasFilter = (url: string | undefined): boolean => !!url && (keyOf(url) in ONLY || NCDOT_PLANS.test(keyOf(url)));
/** The condition every request for this layer's records carries. */
export const whereOf = (url: string): string => ONLY[keyOf(url)] ?? (NCDOT_PLANS.test(keyOf(url)) ? "DesignFileStatus='Existing'" : '1=1');
