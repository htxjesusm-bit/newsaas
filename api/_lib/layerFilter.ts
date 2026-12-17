/**
 * Layers of one publisher that hold the same table, told apart only by how its own map draws them. Asked without a
 * condition, each returns every record, so one pipe would show as two utilities. Conditions are the publisher's own
 * codes, read from its map symbols or type field (2026-12-17).
 */
const ONLY: Record<string, string> = {
  // Reclamation: canals and flumes are open water, and tunnels lie at depths the record does not give.
  'services1.arcgis.com/ixd30sld6f8mq7v5/arcgis/rest/services/reclamationconveyancelines/featureserver/0': "assettype='Pipe'",
  // King County WA: D = stormwater, S = wastewater, C = both. 1,931,883 side sewers in one table.
  'gismaps.kingcounty.gov/arcgis/rest/services/wastewater/kcwtd_localconveyance/mapserver/6': "NMNL_PRBL_FLOW_CODE='D'",
  'gismaps.kingcounty.gov/arcgis/rest/services/wastewater/kcwtd_localconveyance/mapserver/7': "NMNL_PRBL_FLOW_CODE IN ('S','C')",
  'services3.arcgis.com/0z17zzwwifqryfyb/arcgis/rest/services/potable_water/featureserver/20': "TYPE='ServiceLine'",
  'services3.arcgis.com/0z17zzwwifqryfyb/arcgis/rest/services/potable_water/featureserver/9': "TYPE IN ('DistributionMain','TransmissionMain')",
};
const keyOf = (url: string) => url.toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
export const hasFilter = (url: string | undefined): boolean => !!url && keyOf(url) in ONLY;
/** The condition every request for this layer's records carries. */
export const whereOf = (url: string): string => ONLY[keyOf(url)] ?? '1=1';
