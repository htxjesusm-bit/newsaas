import { MIXED } from './mixedSystems.data.js';

/**
 * Layers of one publisher that hold the same table, told apart only by how its own map draws them. Asked without a
 * condition, each returns every record, so one pipe would show as two utilities. Conditions are the publisher's own
 * codes, read from its map symbols or type field (2026-12-17).
 */
export const ONLY: Record<string, string> = {
  // Pipes only, not the ditches, irrigation pipes and "virtual" lines of the same tables: Oneida County NY, Baltimore County MD, Springville UT.
  'maps.oneidacountyny.gov/arcgis/rest/services/storm/oc_storm/mapserver/46': "TYPE IS NULL OR TYPE NOT IN ('OPEN DITCH','SWALE','OPEN CHANNEL','NO CHANNEL')",
  'cityworksgispro.baltimorecountymd.gov/arcgis/rest/services/lura/lura/mapserver/79': "STORM_DRAIN_LINE_TYPE IS NULL OR STORM_DRAIN_LINE_TYPE <> 'VIRTUAL LINE'",
  'maps.springville.org/server/rest/services/public_works/storm_irrigation_plain/mapserver/2': "SYSTEM IN ('STORM DRAIN','COMBINATION')",
  // In-service pipes only, or pipes without the open channels of the same table (read from each publisher's own status or type column, 2026-12-23).
  'services1.arcgis.com/dkwt1xl4nglp5mlp/arcgis/rest/services/pw_waterlines_prov_clip/featureserver/0': "STATUS = 'I'",
  'services9.arcgis.com/abg3tukg9dcwpxuf/arcgis/rest/services/gravitymainsreadonly/featureserver/0': "ACTIVEFLAG IS NULL OR ACTIVEFLAG <> 0",
  'services9.arcgis.com/qsluyrskpfe7mbs8/arcgis/rest/services/servicelateralservice/featureserver/5': "STATUS IS NULL OR STATUS NOT IN ('AB','REM')",
  'gis03.roanokeva.gov/arcgis/rest/services/public/stormwater/mapserver/1': "Type = 'Closed Conduit'",
  'services5.arcgis.com/jisfyck2mivg9uep/arcgis/rest/services/gravity_main/featureserver/11': "LifecycleStatus = 'I'",
  'services5.arcgis.com/jisfyck2mivg9uep/arcgis/rest/services/force_main/featureserver/10': "LifecycleStatus = 'I'",
  'services1.arcgis.com/vrlygfxrjcy4teg3/arcgis/rest/services/open_gov_map/featureserver/24': "Lifecycle_Status = 'Active'",
  'services7.arcgis.com/z3i4hxfcwafihsig/arcgis/rest/services/edinburg_stormwater_lines/featureserver/0': "ACTIVE = 'Y'",
  'services2.arcgis.com/iupfdnb5kkj6t83r/arcgis/rest/services/lacey_watermain_20170417_1/featureserver/0': "FacilityDe = 'WM'",
  'services7.arcgis.com/9yzeijbap0hzkdjg/arcgis/rest/services/cow_water_lines/featureserver/3': "ACTIVE = 'Y'",
  'gis.eurekaca.gov/server/rest/services/mainservicelayers/water_facilities_and_boundaries_viewer/mapserver/6': "Status = 'Active'",
  'gis.eurekaca.gov/server/rest/services/mainservicelayers/water_distribution_default_viewer/mapserver/0': "LifeCycle IS NULL OR LifeCycle NOT IN ('Abandoned','Dead','Proposed','Removed')",
  'maps.buckeyeaz.gov/server/rest/services/waste_water_infrastructure2_mil1/mapserver/13': "ACTIVEFLAG = 1",
  'services.arcgis.com/kyqi4l6c3ktbm5ou/arcgis/rest/services/sw_network/featureserver/5': "Status IS NULL OR Status = '0'",
  'gis.peoriacounty.gov/arcgis/rest/services/dp/community/mapserver/9': "ABANDONED = 0",
  'services6.arcgis.com/zkejnobnmuux96vi/arcgis/rest/services/cbmwd_recyledwater_system/featureserver/10': "LIFECYCLESTATUS = 'ACT'",
  'services1.arcgis.com/qqv4dypc8vv8e3c3/arcgis/rest/services/d3_ms4_facilities_view/featureserver/5': "STATUS = 'ACTIVE'",
  'services1.arcgis.com/qqv4dypc8vv8e3c3/arcgis/rest/services/d3_ms4_facilities_view/featureserver/7': "STATUS = 'ACTIVE'",
  'services2.arcgis.com/nagsy5nzwvbd6bwd/arcgis/rest/services/published_on_agol___irrigation/featureserver/6': "CONVEYANCETYPE IN ('PIPE','CULVERT') AND STATUS = 1",
  'maps.newhaven.in.gov/server/rest/services/water_distribution_network/featureserver/13': "LifeCycleStatus = 'In Service'",
  'dungisapp.dunwoodyga.gov/arcgis/rest/services/stormwater/mapserver/4': "ConveyType = 'GRAVITY PIPE'",
  'services5.arcgis.com/jet4ilnvp7epvbyy/arcgis/rest/services/utilitiesoverwrite_view/featureserver/57': "TYPE IN ('Distribution','Transmission')",
  'arcgis.roanokecountyva.gov/arcgisweb/rest/services/published_geodata/vinton_utilities/mapserver/5': "Type IN ('Pipe','Culvert')",
  'services6.arcgis.com/livkkeld11lmmjuj/arcgis/rest/services/polymorphic_layers/featureserver/21': "LIFECYCLE_STATUS = 'Active'",
  'maps.groton-ct.gov/arcgis/rest/services/utilitymap/mapserver/22': "LifecycleStatus IN ('INSV','ACT') AND Subtype <> 7",
  'services2.arcgis.com/5avzxf6eblrfh5yb/arcgis/rest/services/map/featureserver/1': "LIFECYCLE = 'Active'",
  'services3.arcgis.com/w4v2mnpny4y5fqqm/arcgis/rest/services/sanitary_sewer_system_service_calls___public/featureserver/2': "Status = 1 OR Status IS NULL",
  'services.arcgis.com/jgchdwe1rov5s5ll/arcgis/rest/services/comprehensiveplan_view/featureserver/87': "Type = 'Main'",
  'services2.arcgis.com/mqipc4idipcl068m/arcgis/rest/services/water_public/featureserver/5': "Status = 1",
  'services6.arcgis.com/2ae3l8fnjdrf0rnp/arcgis/rest/services/mmsd_layers/featureserver/7': "STATUS = 'ACTIVE'",
  'services8.arcgis.com/qsbt66zm7qtth0fv/arcgis/rest/services/ms4_inventory_goodlettsville/featureserver/3': "Conveyance_Type = 'SS'",
  'services6.arcgis.com/qegivpjuxjqfbkap/arcgis/rest/services/public_water_viewer/featureserver/4': "Status = 'ACTIVE'",
  'services1.arcgis.com/mzl3vrkzjok1vhy4/arcgis/rest/services/publicworks/featureserver/15': "PIPE_STATUS = 'Active'",
  'services3.arcgis.com/3ukh5hzadi6wz3kp/arcgis/rest/services/barberton_water_management/featureserver/4': "TYPE = ' '",
  'services1.arcgis.com/odrzuf2mgmdehabq/arcgis/rest/services/utilities_wfl1/featureserver/15': "STATUS = 'Active'",
  'services5.arcgis.com/o8ksxszyaulbgcfx/arcgis/rest/services/2022_hazard_mitigation_plan__hmp__storymap___master_map_wfl1_view_layer/featureserver/43': "PIPE_TYPE IN ('STORM DRAIN','CULVERT','PERFORATED','TRENCH DRAIN') AND (STATUS IS NULL OR STATUS <> 'Does Not Exist')",
  'services3.arcgis.com/kfym9sa6eclu5wth/arcgis/rest/services/cog_water_utility_gis_map/featureserver/56': "SEW_TYPE NOT IN ('Service','Service Line','ABANDONED')",
  'services3.arcgis.com/sm4xf4yn8ufc4qmg/arcgis/rest/services/winslow_township_ms4_dep_data/featureserver/6': "Type = 'Pipe'",
  'services1.arcgis.com/v0zv3ce6mikgtu24/arcgis/rest/services/maynard_ms4_(public)/featureserver/30': "status IS NULL OR status <> 'Abandoned'",
  'gis.eurekaca.gov/server/rest/services/mainservicelayers/wastewater_collection_default_viewer/mapserver/4': "LifeCycle = 'Active'",
  'gis.eurekaca.gov/server/rest/services/mainservicelayers/wastewater_collection_default_viewer/mapserver/5': "LifeCycle = 'Active'",
  'gis.woodstockga.gov/arcgis/rest/services/opslayers/pw_stormwater/mapserver/8': "TYPE = 'PIPE'",
  'maps.libertymo.gov/arcgis/rest/services/sanitary/stormsewernetwork/mapserver/2': "LINETYPE IN ('Main','Culvert')",
  'services9.arcgis.com/avcsegeiqd6dcdno/arcgis/rest/services/water_data_2020/featureserver/1': "STATUS IS NULL OR STATUS <> 'Abandoned'",
  'services3.arcgis.com/pi8rll0s1iwgkq8o/arcgis/rest/services/cgravitymain/featureserver/0': "LIFECYCLESTATUS = 'Active'",
  'services8.arcgis.com/92qfombkwmm8i1q5/arcgis/rest/services/andrewsfeaturelayers/featureserver/6': "LifecycleStatus = 'Active'",
  'services7.arcgis.com/3qguaq0pxm64yfpi/arcgis/rest/services/jipsd_wastewater_2025_mains_view/featureserver/8': "LifecycleStatus = 'Active'",
  'services7.arcgis.com/3qguaq0pxm64yfpi/arcgis/rest/services/jipsd_wastewater_2025_mains_view/featureserver/9': "LifecycleStatus = 'Active'",
  'gis.personcountync.gov/arcgis/rest/services/infrastructure/wetutilities/mapserver/3': "TYPE IS NULL OR TYPE <> 'ABD'",
  'services5.arcgis.com/dgrphkw8n3esnq8y/arcgis/rest/services/sewer_line_data_06012026/featureserver/1': "A_AssetType IN ('GravMain','PresMain')",
  'services7.arcgis.com/i5a9xz4vjbtmge7i/arcgis/rest/services/storm_structures_gdb_(2)/featureserver/6': "Conveyance_Type = 'Pipe'",
  'services7.arcgis.com/ptz860opleiy55cx/arcgis/rest/services/2022_water_lines/featureserver/38': "Proj_Statu IS NULL OR Proj_Statu <> 'Preliminary'",
  'services5.arcgis.com/kkzth8g0dtwlw3dh/arcgis/rest/services/stswr_view/featureserver/0': "LifeCycle IS NULL OR LifeCycle = 1",
  // Midland TX: without the removed and abandoned valves.
  'maps.midlandtexas.gov/arcgis/rest/services/referencedata/water/mapserver/8': "LIFECYCLESTATUS IS NULL OR LIFECYCLESTATUS NOT IN ('Removed','Abandoned')",
  // Fremont CA and Birmingham AL: pipes, not the creeks, channels, ditches and flumes of the same tables.
  'egis.fremont.gov/arcgis/rest/services/public/utilities/mapserver/2': "SD_TYPE IS NULL OR SD_TYPE NOT IN ('CH','CR','D')",
  'gisweb.birminghamal.gov/arcgis/rest/services/stormwatermanagement/stormsewerbackground/mapserver/2': 'SUBTYPE IN (1,4)',
  // Columbia County GA: without planned and abandoned fiber.
  // Santa Barbara CA: sewers in use.
  // Left Hand Water District CO: without abandoned mains.
  'services9.arcgis.com/k7w2kquega3wo1tq/arcgis/rest/services/locatorlogix_map/featureserver/0': "lifecycle_status<>'Abandoned' OR lifecycle_status IS NULL",
  // Colorado DOT: conduit in service.
  'maps.codot.gov/server/rest/services/its/its_assets/mapserver/13': "lifecyclestatus='In Service'",
  // Oneida County NY: pipes, not the ditches of the same table.
  'maps.oneidacountyny.gov/arcgis/rest/services/storm/tparisms4/mapserver/2': "TYPE IN ('CLOSED PIPE','BOX CULVERT')",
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
  // Read 2026-12-22: two listed layers of one table each returned every record of the other.
  'gis.windsorgov.com/arcgis/rest/services/public_works/sewer_fds/mapserver/1': "FUNTYPE IN ('Main','Interceptor')",
  'gis.windsorgov.com/arcgis/rest/services/public_works/sewer_fds/mapserver/7': "FUNTYPE='Lateral'",
  'services9.arcgis.com/exf8ilejqhxnybqj/arcgis/rest/services/new_agol_map_combined_view/featureserver/27': 'SUBTYPEFIELD IN (1,2)',
  'services9.arcgis.com/exf8ilejqhxnybqj/arcgis/rest/services/new_agol_map_combined_view/featureserver/26': 'SUBTYPEFIELD=3',
  'gispub.co.washington.or.us/server/rest/services/ams/ops_ams_assets/mapserver/2': "AssetClass IN ('Closed','Lateral')",
  'gispub.co.washington.or.us/server/rest/services/ams/ops_ams_assets/mapserver/22': "AssetType='Roadside Ditch'",
  // Peoria AZ: a table of sewer manholes and 2,276 cleanouts.
  'gis.peoriaaz.gov/arcgis/rest/services/mdbasemap/hansenmap/mapserver/24': "LAYER<>'SS-CLEANOUT'",
  // Middletown OH: its sanitary and combined sewers come from the city's public sewer map; this table adds the storm sewers.
  // Beaufort County and Summerville SC: pipes, roadside ditches, channels and creek banks in one table. The pipes only.
  'services.arcgis.com/mbplxl6sdfbjrams/arcgis/rest/services/drainage_view/featureserver/0': "TYPE LIKE '%Pipe'",
  'services8.arcgis.com/0zsnoqwlcr3i1yfw/arcgis/rest/services/summerville_stormwater/featureserver/0': "DrainType IN ('Driveway Pipe','Channel Pipe','Crossline','Roadside Pipe','RoadPipe')",
  // Houston TX: one table of storm pipes, culverts and open channels. The pipes are shown live from the city's own source.
  'geosop1.houstontx.gov/arcgis/rest/services/tdo/un_stormwater_line/featureserver/0': 'ASSETGROUP=5',
  // Ventura County CA: one table for the whole county. Oxnard, Camarillo and Simi Valley publish their own, fuller networks.
  'maps.venturacounty.gov/arcgis/rest/services/sds/environmentalhealth/mapserver/14': "LOCATION IN ('Santa Paula','Thousand Oaks','Fillmore','Oak Park')",
  'maps.venturacounty.gov/arcgis/rest/services/sds/environmentalhealth/mapserver/10': "LOCATION NOT IN ('Camarillo','Simi Valley')",
  'maps.venturacounty.gov/arcgis/rest/services/sds/santapaula_firedepartment/mapserver/1': "OWNERID NOT IN (4,13)",
  // Clark County WA: the same 260,627 storm records behind every layer of the group. Vancouver’s inlets and manholes; the county and the other cities list their own.
  'gis.clark.wa.gov/arcgisfed2/rest/services/mapcatalog/utilities/mapserver/34': "Source='swInlet'",
  'gis.clark.wa.gov/arcgisfed2/rest/services/mapcatalog/utilities/mapserver/31': "Source='swManhole'",
  // Deschutes County OR: Bend and Redmond publish their own hydrants.
  'maps.deschutes.org/arcgis/rest/services/911/firemap/mapserver/0': "CITY IS NULL OR CITY NOT IN ('BEND','REDMOND')",
  // Montpelier VT and Lower Moreland PA: storm drains, swales, streams and water pipes in the sewer table. The city lists its storm drains apart.
  'utility.arcgis.com/usrsvcs/servers/7d607093417f476aaf096ab19d0069bb/rest/services/sewer_storm_fs_3_13_2023/featureserver/2': 'Type_ID_2 IN (0,1,2,3,4,10,18)',
  'services6.arcgis.com/s0ysrtsl4fx7vgc0/arcgis/rest/services/sewer_lines/featureserver/0': "Layer IN ('Sanitary Lateral','Sanitary Pipe')",
  // Utility drawings that also hold junction marks, text, proposed lines (Pulaski VA) or streams (Martinsville VA).
  'services2.arcgis.com/kdpbmuh4cgppo6ob/arcgis/rest/services/town_of_pulaski_waterlines/featureserver/0': "Layer='Pipes'",
  'services8.arcgis.com/qpxjkrccvgurcshx/arcgis/rest/services/waterlines_all/featureserver/0': "Layer LIKE 'm_w_%'",
  // Warner Robins GA: 9,700 of 24,575 "lines" are millimetre strokes of drawing text beside the real mains.
  'services1.arcgis.com/ug5xgqbhsd8zuzzm/arcgis/rest/services/centerville_water_distribution_wfl1/featureserver/8': 'Shape__Length>1',
  // Tables made from engineering drawings, where streams, lot lines, drawing text or another utility sit among the pipes. The pipes only (values read 2026-12-23):
  'dpwview.baltimorecity.gov/agsprd/rest/services/oam_apps/steamlines/mapserver/0': "Layer IN ('STEAM_MAIN','STEAM MAIN LP','SERVICE_LINE','24_INCH_MAIN','TRIGEN-HPS','eden str main stm mp','4hp steam')", // Baltimore steam
  'maps.udot.utah.gov/arcgis01/rest/services/r3/orem_city_utilities/mapserver/13': "LAYER IN ('Fiber','Arial Fiber')", // Orem fiber
  'services3.arcgis.com/czrgcv6qkpubjcrh/arcgis/rest/services/sewer_map_agol/featureserver/1': "Layer LIKE '% pvc' OR Layer LIKE '% vcp' OR Layer LIKE '% concrete' OR Layer='CITY-HEMET-SEWER'", // Hemet CA
  'services1.arcgis.com/g4byaaas92zukaur/arcgis/rest/services/tontitown_water_sewer_lines/featureserver/0': "Layer LIKE 'Existing Sewer Line%' OR Layer='Existing FM'", // Tontitown AR
  'services3.arcgis.com/xfbzbeppbqjuxc9n/arcgis/rest/services/sanitary_sewer__little_cypress_grove/featureserver/0': "Layer IN ('Sanitary Sewer Lines','Sanitary Sewer -Lateral Lines','LATERAL LINES-SS')", // Orange TX
  'services.arcgis.com/2hxatokdbrsmj8is/arcgis/rest/services/oldstorm/featureserver/1': "LAYER='PIPESEGMENTS'", // St. Augustine FL
  'services6.arcgis.com/eryudxphatqan49t/arcgis/rest/services/stormwater_line_features/featureserver/0': "Layer NOT IN ('CREEK_STREAM','UP-STMTXT','UE-STMTXT','SD-TEXT','C-OUTFALL TEXT','SD-SYS-LABELS')", // Battle Ground WA
  'services6.arcgis.com/eryudxphatqan49t/arcgis/rest/services/water_line_features/featureserver/0': "Layer NOT IN ('WTR-JOINTS text','WTR-VALVE-TEXT','UP-WTRTXT','BLOW OFF VALVE TEXT')", // Battle Ground WA
  'services.arcgis.com/eg4l1xev2r3abuqd/arcgis/rest/services/water_lines/featureserver/0': "Layer NOT IN ('WATER V TXT','WATERTXT')", // Santa Rosa County FL
  'services.arcgis.com/eg4l1xev2r3abuqd/arcgis/rest/services/sewer_lines/featureserver/0': "Layer NOT IN ('SEWER-LAT-TXT','SEWER-MH-TXT','SEWER-FM-TXT','SEWER-TXT')", // Santa Rosa County FL
  'services6.arcgis.com/gdut9ssmgpbnqjiz/arcgis/rest/services/lafayette_water/featureserver/7': "Layer NOT IN ('STORM-SYMBOLS','STORM-TXT')", // Lafayette
  'services6.arcgis.com/gdut9ssmgpbnqjiz/arcgis/rest/services/lafayette_water/featureserver/4': "Layer<>'SAN-TXT-MH-NO-LINESIZE'", // Lafayette
  'services6.arcgis.com/wyyd0mfcwlxomynq/arcgis/rest/services/pob_utilities_v3_wfl1/featureserver/4': "Layer LIKE '%W_Line%' OR Layer LIKE '%W_FireLine%' OR Layer LIKE '%W_Private%'", // Port of Beaumont TX
  'services6.arcgis.com/wyyd0mfcwlxomynq/arcgis/rest/services/pob_utilities_v3_wfl1/featureserver/1': "Layer NOT LIKE '%Symbol%' AND Layer NOT LIKE '%SYMBOL%' AND Layer NOT LIKE '%TEXT%' AND Layer NOT LIKE '%Detail%' AND Layer NOT LIKE '%Smoke Test%' AND Layer NOT LIKE '%Easements%' AND Layer NOT LIKE '%_ADS_MH'", // Port of Beaumont TX
  'services3.arcgis.com/ruwylnumav2hty7c/arcgis/rest/services/sd_lines/featureserver/0': "LAYER<>'SD-STREAM-NATURAL'", // Beaumont CA
  'www.sgrcmaps.com/arcgis/rest/services/cook/electric/mapserver/7': "(Layer LIKE '%PRIM' OR Layer LIKE '%OHPM' OR Layer LIKE '%SEC%')", // Adel GA
  // San Diego region: a point for every parcel, on sewer or on septic. The parcels known, likely or assumed to be on septic.
  'geo.sandag.org/server/rest/services/hosted/ww_septic_sewer_public/featureserver/0': "sewer_septic_parcel_designation LIKE '%Septic Connected'",
  // More tables made from drawings or shared by several kinds of record (values read 2026-12-23).
  'services.arcgis.com/njfnhdsucentvyjw/arcgis/rest/services/existing_topography/featureserver/1': "(Layer LIKE 'V-STRM-PIPE%' AND Layer NOT LIKE '%ABAND%') OR Layer LIKE 'V-STRM-CULV%' OR Layer LIKE 'V-STRM-FNDN_DRAIN%' OR Layer LIKE 'V-STRM-ROOF_DRAIN%' OR Layer LIKE 'V-STRM-OUTFALL_PIPE%'", // Maryland survey drawings: pipes, not the outlines of inlets and manholes
  'services.arcgis.com/hdlg36coubtzndbb/arcgis/rest/services/permit_386962/featureserver/3': "Layer='P-STM-CL-PUB'", // Montgomery County MD: the center line of each pipe, not its two edges, hatching and labels
  'services9.arcgis.com/vnuhornhizvi8avm/arcgis/rest/services/cedar_city_utilities/featureserver/70': "LAYER IN ('STORM DRAIN','PRIVATE STORM DRAIN','DRAIN','FLOODCONTROL_PIPE','QUICHAPA_FLOOD-PIPE','STRUC_CULVERT','PIPE')", // Cedar City UT: storm drains, not the creeks and irrigation ditches of the same table
  'gis.clark.wa.gov/arcgisfed2/rest/services/mapsonline/portofvancouver/mapserver/11': "Layer NOT IN ('EX-STORM','Object-Line-Red')", // Port of Vancouver WA: sewers, not storm drains and object lines
  'awgisadaptor.austintexas.gov/awgisago/rest/services/ago/austinwastewaternetwork/mapserver/0': "LAYER IS NULL OR LAYER NOT IN ('out of service','ONIONCREEKTUNNEL - PROPOSED')", // Austin TX: sewers in service
  'services.arcgis.com/kkjhfblnxvqahkz2/arcgis/rest/services/storm_drain_pipes_channels_ditches_v2/featureserver/0': "LAYER IN ('new_pipe','permeable')", // Santa Barbara County CA: pipes, not the ditches and channels of the same table
  'services5.arcgis.com/bbnihydfno6qf28t/arcgis/rest/services/waterlinesonlinemap/featureserver/0': "Layer IS NULL OR Layer<>'boundary to grid'", // Aberdeen NC: water lines, not the map boundary
  'services1.arcgis.com/mtg3msolnaiqxqej/arcgis/rest/services/sewer_viewonly/featureserver/5': "Layer IS NULL OR Layer NOT IN ('V-SSWR-SEPTIC','C-ANNO-TEXT-RECORD-DRAWING')", // Irrigon OR: cleanouts, not septic tanks and drawing text
  'gis2.sheboygancounty.com/publicgis1/rest/services/planning/powts_lines/mapserver/1': "Type IS NULL OR Type NOT IN ('dw','apl','s','misc')", // Sheboygan County WI: septic systems, not the driveways, buildings and lot lines around them
  'tiogagis.tiogacountypa.us/arcgis2017/rest/services/tri_county_fiber/mapserver/2': "FolderPath NOT LIKE '%Build in Progress%'", // Tri-County fiber PA: built lines
  'services3.arcgis.com/fvssn3tmcsgoskwc/arcgis/rest/services/sansewerlines/featureserver/0': "Entity IN ('Line','LWPolyline','Arc')", // Delaware County PA: sewers, not the flow arrows and manhole symbols
  'services8.arcgis.com/cjpiu5t88eyxy793/arcgis/rest/services/mega_water_transmission_line/featureserver/0': "Layer<>'_Xref'", // Fayette County OH: water lines, not the road right of way
  'gis.peoriaaz.gov/arcgis/rest/services/pm/pmpubsafety/mapserver/426': "LAYER='WT-FIRE-HYDRANT'", // Peoria AZ: hydrants, not the valves, caps, meters and other fittings of the same table
  'gis.masoncountywa.gov/arcgis/rest/services/masoncosite/city_utilities/mapserver/1': "Layer LIKE '% LINE' OR Layer IN ('FORCEMAIN','PRIVATE LINES ETC')", // Shelton WA: sewers, not the arrows and manhole symbols
  'gis.marinpublic.com/arcgis/rest/services/marinmap/marinsanitaryv2/mapserver/35': "Layer LIKE 'SEWERS-%' AND Layer<>'SEWERS-PumpStations'", // Tamalpais CA: sewers, not manhole symbols and abandoned pipes
  'gis.southamptontownny.gov/gisserver/rest/services/dataservices/landmanager/mapserver/11': "LAYER NOT LIKE 'Proposed%' AND LAYER<>'Well'", // Hampton Bays NY: built water mains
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
