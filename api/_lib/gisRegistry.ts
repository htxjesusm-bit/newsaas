/**
 * Public infrastructure source registry. Every entry was checked against the live service (2026-12-13): what it
 * contains, coverage, geometry, terms and limits. Sources that cannot be connected (restricted, paid, or not physical
 * locations) are listed too, with the reason, so the app can say why they are not on the map.
 *
 * Records from these sources are shared reference data (the same for every company); they are never copied into a
 * company's own records unless a user saves one deliberately.
 */
import { TEXAS_WATER, TEXAS_WELLS } from './texasWater.js';
import { GENERATION } from './generation.js';
import { CITY_INVENTORIES, COMBINED_OUTFALLS, PERMITTED_OUTFALLS, FAA_SUPPORTS } from './utilityPoints.js';
import { DOMESTIC_WELLS } from './domesticWells.js';
import { ELECTRIC_SOURCES } from './electricSources.js';
import { DOT_DESIGN_SOURCES } from './dotDesigns.js';
import { FEDERAL_DRAINAGE_SOURCES } from './federalDrainage.js';
import { FEDERAL_LAND_SOURCES } from './federalLand.js';
import { FIBER_SOURCES, UNCONNECTED_FIBER } from './fiberSources.js';
export type RefLayerId =
  | 'water' | 'sewer' | 'storm' | 'gas' | 'pipeline' | 'electric' | 'telecom' | 'utility'
  | 'pole' | 'handhole' | 'vault' | 'cabinet' | 'splice_closure' | 'fiber_route';
/** How authoritative a source is. Drives the confidence shown on the map. */
export type SourceClass = 'official_record' | 'regional_dataset' | 'community' | 'discovered';
export type BBox = [number, number, number, number];

export interface RefLayer {
  id: string;
  title: string;
  /** Ractify map layer the records are drawn on. */
  layer: RefLayerId;
  /** What one record is, e.g. "Water main". */
  noun: string;
  symbol?: string;
  geometry: 'line' | 'point';
  adapter: 'arcgis' | 'osm' | 'snapshot';
  url?: string;
  /** Condition every request carries, where one address holds several kinds of record. */
  where?: string;
  /** Attributes kept, in display order: [source field, label, format]. */
  fields?: [string, string, ('date' | 'inch' | 'ft' | 'text')?][];
  /** Columns worked out from the record's own ones, available to `fields` and `describe`. */
  derive?: (a: Record<string, unknown>) => Record<string, unknown>;
  /** Ask only for these columns (some servers answer nothing when a broken column is included). */
  ask?: string[];
  /** Too large to keep copies of: always read from the publisher's tiles. */
  noStore?: true;
  /** Builds the record's name and short label from its attributes. */
  describe?: (a: Record<string, unknown>) => { name: string; label?: string };
  /** Records are requested in tiles of this slippy-map zoom and shown from minZoom. */
  tileZoom: number;
  minZoom: number;
  coverage: BBox;
  /**
   * Zoomed out (below the overview zoom), the publisher's own map service draws the network as an image, so the
   * lines stay on screen at city scale without downloading hundreds of thousands of records. Pictures only: no
   * attributes, not clickable; records load when zoomed in. Checked 2026-12-14: these services draw at every scale.
   */
  overviewImage?: { service: string; ids: number[]; width: number; shows: string };
}

export interface RefSource {
  id: string;
  provider: string;
  name: string;
  homepage: string;
  class: SourceClass;
  confidence: 'recorded' | 'estimated' | 'unknown';
  contents: string;
  coverageLabel: string;
  geometry: string;
  license: string;
  attribution: string;
  updated: string;
  crs: string;
  accuracy: string;
  limitations: string;
  access: string;
  layers: RefLayer[];
}

/** Researched sources that are not connected, and why. */
export interface UnconnectedSource {
  id: string; provider: string; name: string; homepage: string;
  status: 'restricted' | 'not_physical' | 'not_utility' | 'download_only' | 'requires_agreement';
  contents: string; reason: string;
}

/**
 * Zoom of a layer's simplified overview tiles, two levels above its detail tiles, so lines stay on screen from
 * that zoom up to the layer's detail zoom. Lines from ArcGIS services only (the server simplifies them on request);
 * points and OpenStreetMap load at detail zoom only.
 */
export const overviewZoomOf = (l: Pick<RefLayer, 'adapter' | 'geometry' | 'tileZoom'>) => (l.adapter === 'arcgis' && l.geometry === 'line' ? l.tileZoom - 2 : undefined);

const HOUSTON: BBox = [-95.79, 29.51, -94.98, 30.12];
const TEXAS: BBox = [-106.7, 25.8, -93.5, 36.6];
const US: BBox = [-179.2, 17.8, -64.5, 71.5];

const day = (v: unknown) => (typeof v === 'number' && v > 0 ? new Date(v).toISOString().slice(0, 10) : undefined);
const s = (v: unknown) => (v === null || v === undefined || v === '' || v === ' ' ? undefined : String(v).trim());
const join = (...p: (string | undefined | false)[]) => p.filter(Boolean).join(' ');

const COH_WATER = 'City of Houston, Houston Public Works, Houston Water, GIS Services';
const COH_TERMS = 'Published by the City of Houston for general reference only; the City does not warrant accuracy or completeness and requires independent verification before use.';
const AGO = 'https://services.arcgis.com/NummVBqZSIJKUeVR/arcgis/rest/services';
const GIMS = 'https://geogimstest.houstontx.gov/arcgis/rest/services';

export const SOURCES: RefSource[] = [
  {
    id: 'coh-water', provider: 'City of Houston', name: 'Houston Water distribution system', homepage: 'https://www.houstonpublicworks.org/geographical-information-systems',
    class: 'official_record', confidence: 'recorded',
    contents: 'Potable water mains (about 7,130 miles) and City-owned fire hydrants, with diameter, material, plan number and in-service date.',
    coverageLabel: 'City of Houston water service area', geometry: 'Lines (mains) and points (hydrants)',
    license: COH_TERMS, attribution: COH_WATER, updated: 'Mains 2023-03; hydrants 2025-02', crs: 'Served in WGS 84 (stored in Texas State Plane South Central)',
    accuracy: 'Derived from plan-and-profile drawings, block maps, as-builts and some field verification. Positions are schematic to engineering-drawing accuracy; no positional accuracy is stated.',
    limitations: 'Service laterals, private lines and many outside-city utility districts (MUDs) are not included. Depth is not recorded.',
    access: 'Public ArcGIS Online feature services; no key.',
    layers: [
      { id: 'coh-water-main', title: 'Water mains', layer: 'water', noun: 'Water main', geometry: 'line', adapter: 'arcgis', url: `${AGO}/Houston_Water_Main/FeatureServer/0`, tileZoom: 16, minZoom: 15.5, coverage: HOUSTON,
        overviewImage: { service: `${GIMS}/HW/Water_gx/MapServer`, ids: [2], width: 0.6, shows: 'all water mains' },
        fields: [['DIAMETER', 'Diameter', 'inch'], ['MATERIAL', 'Material'], ['WATERTYPE', 'Water type'], ['LIFECYCLESTATUS', 'Lifecycle status (city code)'], ['INSERVICEDATE', 'In service', 'date'], ['PLANNUMBER', 'Plan number'], ['PLANDATE', 'Plan date', 'date'], ['UFID', 'City ID']],
        describe: (a) => ({ name: `Water main ${s(a.UFID) ?? s(a.OBJECTID)}`, label: join(a.DIAMETER ? `${a.DIAMETER}"` : '', s(a.MATERIAL), 'water main') }) },
      { id: 'coh-hydrant', title: 'Fire hydrants', layer: 'water', noun: 'Fire hydrant', symbol: 'F', geometry: 'point', adapter: 'arcgis', url: `${AGO}/wHydrant/FeatureServer/0`, tileZoom: 16, minZoom: 15.5, coverage: HOUSTON,
        fields: [['HYDRANTNUMBER', 'Hydrant number'], ['MAINDIAMETER', 'Main diameter', 'inch'], ['HYDRANTLEADDIAMETER', 'Lead diameter', 'inch'], ['ADDRESS', 'Address'], ['INSERVICEDATE', 'In service', 'date'], ['QCVERIFIED', 'QC verified (city flag)'], ['UFID', 'City ID']],
        describe: (a) => ({ name: `Hydrant ${s(a.FACILITYID) ?? s(a.OBJECTID)}`, label: join('Fire hydrant', s(a.ADDRESS) && `at ${s(a.ADDRESS)}`) }) },
    ],
  },
  {
    id: 'coh-wastewater', provider: 'City of Houston', name: 'Houston wastewater collection system', homepage: 'https://www.houstonpublicworks.org/geographical-information-systems',
    class: 'official_record', confidence: 'recorded',
    contents: 'Sanitary gravity mains (about 5,860 miles), force mains and manholes with diameter, material, inverts, rim elevation and buried depth.',
    coverageLabel: 'City of Houston', geometry: 'Lines and points',
    license: COH_TERMS, attribution: 'City of Houston, Houston Public Works, Houston Water, GIS Services', updated: 'Gravity mains 2025-02; manholes and force mains continuously edited', crs: 'Served in WGS 84',
    accuracy: 'From as-built and plan records (city data-source codes such as AB and P are shown as published). No positional accuracy is stated.',
    limitations: 'Private service laterals are not included. Manhole "buried depth" is the structure depth recorded by the City, not the depth of other utilities.',
    access: 'Public ArcGIS feature service and City of Houston map service (served from the City\'s geogimstest host, which the City publishes through its open-data hub).',
    layers: [
      { id: 'coh-sewer-gravity', title: 'Gravity sewer mains', layer: 'sewer', noun: 'Gravity sewer main', geometry: 'line', adapter: 'arcgis', url: `${AGO}/sGravityMain/FeatureServer/0`, tileZoom: 16, minZoom: 15.5, coverage: HOUSTON,
        // The city draws every gravity main only from about 1:40,000; zoomed further out it publishes the trunk network.
        overviewImage: { service: `${GIMS}/HW/WastewaterUtilities/MapServer`, ids: [21, 22], width: 0.9, shows: 'sewer mains 24 in. and larger (trunk network); smaller mains appear when zoomed in' },
        fields: [['DIAMETER', 'Diameter', 'inch'], ['MATERIAL', 'Material'], ['UPSTREAMINVERT', 'Upstream invert (ft, city datum)'], ['DOWNSTREAMINVERT', 'Downstream invert (ft, city datum)'], ['INSERVICEDATE', 'In service', 'date'], ['ADDRESS', 'Address'], ['PLANNUMBER', 'Plan number'], ['UFID', 'City ID']],
        describe: (a) => ({ name: `Sewer main ${s(a.UFID) ?? s(a.OBJECTID)}`, label: join(a.DIAMETER ? `${a.DIAMETER}"` : '', s(a.MATERIAL) !== 'UNK' && s(a.MATERIAL), 'gravity sewer') }) },
      { id: 'coh-sewer-force', title: 'Force mains', layer: 'sewer', noun: 'Sewer force main', geometry: 'line', adapter: 'arcgis', url: `${GIMS}/HW/WasteWater_gx/MapServer/6`, tileZoom: 16, minZoom: 15.5, coverage: HOUSTON,
        fields: [['DIAMETER', 'Diameter', 'inch'], ['MATERIAL', 'Material'], ['INSERVICEDATE', 'In service', 'date'], ['DATASOURCETYPE', 'Data source (city code)'], ['LIFTSTATION_NUM', 'Lift station'], ['ADDRESS', 'Address'], ['PLANNUMBER', 'Plan number'], ['UFID', 'City ID']],
        describe: (a) => ({ name: `Force main ${s(a.UFID) ?? s(a.OBJECTID)}`, label: join(a.DIAMETER ? `${a.DIAMETER}"` : '', s(a.MATERIAL), 'sewer force main') }) },
      { id: 'coh-sewer-manhole', title: 'Sewer manholes', layer: 'sewer', noun: 'Sewer manhole', symbol: 'M', geometry: 'point', adapter: 'arcgis', url: `${GIMS}/HW/WasteWater_gx/MapServer/17`, tileZoom: 16, minZoom: 15.5, coverage: HOUSTON,
        fields: [['MANHOLENUMBER', 'Manhole number'], ['RIMELEVATION', 'Rim elevation (ft, city datum)'], ['BURIEDDEPTH', 'Manhole depth recorded by City (ft)'], ['FLOWELEV', 'Flow elevation (ft)'], ['MATERIAL', 'Material'], ['SIZEOFCOVER', 'Cover size (in)'], ['INSERVICEDATE', 'In service', 'date'], ['DATASOURCETYPE', 'Data source (city code)'], ['UFID', 'City ID']],
        describe: (a) => ({ name: `Manhole ${s(a.MANHOLENUMBER) ?? s(a.UFID) ?? s(a.OBJECTID)}`, label: 'Sanitary sewer manhole' }) },
    ],
  },
  {
    id: 'coh-storm', provider: 'City of Houston', name: 'Houston stormwater drainage system', homepage: 'https://www.houstonpublicworks.org/geographical-information-systems',
    class: 'official_record', confidence: 'recorded',
    contents: 'Storm sewer gravity mains (about 300,000 segments), inlets and storm manholes with size, material, elevations and plan numbers.',
    coverageLabel: 'City of Houston', geometry: 'Lines and points',
    license: COH_TERMS, attribution: 'City of Houston Public Works', updated: 'Continuously edited by the City', crs: 'Served in WGS 84',
    accuracy: 'Digitized by the City from plans and as-builts (data-source codes shown as published). No positional accuracy is stated.',
    limitations: 'Roadside ditches are a separate open-drain layer and are not shown; private drainage is not included.',
    access: 'City of Houston public map service (geogimstest host, published through the City open-data hub).',
    layers: [
      { id: 'coh-storm-main', title: 'Storm sewer mains', layer: 'storm', noun: 'Storm sewer', geometry: 'line', adapter: 'arcgis', url: `${GIMS}/TDO/StormwaterUtilities/MapServer/18`, tileZoom: 16, minZoom: 15.5, coverage: HOUSTON,
        overviewImage: { service: `${GIMS}/TDO/StormwaterUtilities/MapServer`, ids: [18], width: 0.6, shows: 'all storm sewer mains' },
        fields: [['WIDTH', 'Width / diameter', 'inch'], ['HEIGHT', 'Height (box culverts)', 'inch'], ['MAINSHAPE', 'Shape'], ['MATERIAL', 'Material'], ['PIPETYPE', 'Pipe type'], ['UPELEV', 'Upstream elevation (ft)'], ['DOWNELEV', 'Downstream elevation (ft)'], ['INSTALLDATE', 'Installed', 'date'], ['DATASOURCETYPE', 'Data source (city code)'], ['PLANNUMBER', 'Plan number'], ['Address', 'Address'], ['FACILITYID', 'City ID']],
        describe: (a) => ({ name: `Storm sewer ${s(a.FACILITYID) ?? s(a.OBJECTID)}`, label: join(a.WIDTH ? `${a.WIDTH}"${a.HEIGHT ? `×${a.HEIGHT}"` : ''}` : '', s(a.MATERIAL), 'storm sewer') }) },
      { id: 'coh-storm-inlet', title: 'Storm inlets', layer: 'storm', noun: 'Storm inlet', symbol: 'I', geometry: 'point', adapter: 'arcgis', url: `${GIMS}/TDO/StormwaterUtilities/MapServer/13`, tileZoom: 16, minZoom: 15.5, coverage: HOUSTON,
        fields: [['INLETTYPE', 'Inlet type (city code)'], ['RIMELEV', 'Rim elevation (ft)'], ['INVERTELEV', 'Invert elevation (ft)'], ['FACILITYID', 'City ID']],
        describe: (a) => ({ name: `Inlet ${s(a.FACILITYID) ?? s(a.OBJECTID)}`, label: 'Storm inlet' }) },
      { id: 'coh-storm-manhole', title: 'Storm manholes', layer: 'storm', noun: 'Storm manhole', symbol: 'M', geometry: 'point', adapter: 'arcgis', url: `${GIMS}/TDO/StormwaterUtilities/MapServer/15`, tileZoom: 16, minZoom: 15.5, coverage: HOUSTON,
        fields: [['MHTYPE', 'Type'], ['RIMELEV', 'Rim elevation (ft)'], ['INVERTELEV', 'Invert elevation (ft)'], ['WALLMAT', 'Wall material'], ['INSTALLDATE', 'Installed', 'date'], ['DATASOURCETYPE', 'Data source (city code)'], ['PLANNUMBER', 'Plan number'], ['FACILITYID', 'City ID']],
        describe: (a) => ({ name: `Storm manhole ${s(a.FACILITYID) ?? s(a.OBJECTID)}`, label: 'Storm manhole' }) },
    ],
  },
  {
    id: 'rrc-pipelines', provider: 'Railroad Commission of Texas', name: 'Texas permitted pipelines (T-4)', homepage: 'https://www.rrc.texas.gov/about-us/resource-center/research/gis-viewer/',
    class: 'regional_dataset', confidence: 'estimated',
    contents: 'Intrastate and interstate pipelines permitted in Texas (gas, crude, products, gathering) with operator, commodity, diameter and status; about 487,000 segments.',
    coverageLabel: 'Texas', geometry: 'Lines',
    license: 'Public data of the State of Texas, provided for informational purposes; RRC makes no claim to accuracy.', attribution: 'Railroad Commission of Texas', updated: 'Updated by RRC as operators file T-4 permits', crs: 'Served in WGS 84 (source NAD 27)',
    accuracy: 'Operator-submitted maps, typically digitized at 1:24,000 or coarser; positions can be off by hundreds of feet.',
    limitations: 'Local gas distribution mains and service lines are not included. Never use to locate a pipe: call 811.',
    access: 'Public RRC map service; no key.',
    layers: [
      { id: 'rrc-pipeline', title: 'Pipelines (RRC)', layer: 'pipeline', noun: 'Pipeline', geometry: 'line', adapter: 'arcgis', url: 'https://gis.rrc.texas.gov/server/rest/services/rrc_public/RRC_Public_Viewer_Srvs/MapServer/13', tileZoom: 12, minZoom: 11.5, coverage: TEXAS,
        fields: [['OPERATOR', 'Operator'], ['COMMODITY_DESCRIPTION', 'Commodity'], ['DIAMETER', 'Diameter', 'inch'], ['SYSTEM_TYPE', 'System type'], ['SYSTEM_NAME', 'System'], ['STATUS', 'Status'], ['INTERSTATE', 'Interstate'], ['T4PERMIT', 'T-4 permit'], ['CONTACT_PHONE_NUMBER', 'Operator contact']],
        describe: (a) => ({ name: join(s(a.OPERATOR), s(a.SYSTEM_NAME)) || `RRC pipeline ${s(a.OBJECTID)}`, label: join(a.DIAMETER ? `${a.DIAMETER}"` : '', s(a.COMMODITY_DESCRIPTION)?.toLowerCase(), 'pipeline') }) },
    ],
  },
  {
    id: 'eia-pipelines', provider: 'U.S. Energy Information Administration', name: 'Major U.S. pipelines (natural gas, crude oil, refined fuel, HGL)', homepage: 'https://atlas.eia.gov/',
    class: 'regional_dataset', confidence: 'estimated',
    contents: 'Interstate and major intrastate natural gas, crude oil, refined fuel and hydrocarbon gas liquid pipelines.',
    coverageLabel: 'United States', geometry: 'Lines',
    license: 'U.S. government public data.', attribution: 'U.S. Energy Information Administration', updated: 'Periodically (EIA)', crs: 'Served in WGS 84',
    accuracy: 'Small-scale national map; positions can be off by hundreds of feet or more.',
    limitations: 'Transmission only: local gas distribution networks are not included.',
    access: 'Public ArcGIS feature services of the Federal User Community; no key.',
    layers: [
      { id: 'eia-gas', title: 'Natural gas pipelines (EIA)', layer: 'gas', noun: 'Natural gas transmission pipeline', geometry: 'line', adapter: 'arcgis', url: 'https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/Natural_Gas_Interstate_and_Intrastate_Pipelines_1/FeatureServer/0', tileZoom: 10, minZoom: 9.5, coverage: US,
        fields: [['Operator', 'Operator'], ['TYPEPIPE', 'Type'], ['Status', 'Status']], describe: (a) => ({ name: s(a.Operator) ?? 'Gas pipeline', label: join(s(a.TYPEPIPE)?.toLowerCase(), 'natural gas transmission pipeline') }) },
      { id: 'eia-crude', title: 'Crude oil pipelines (EIA)', layer: 'pipeline', noun: 'Crude oil pipeline', geometry: 'line', adapter: 'arcgis', url: 'https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/Crude_Oil_Trunk_Pipelines_1/FeatureServer/0', tileZoom: 10, minZoom: 9.5, coverage: US,
        fields: [['Opername', 'Operator'], ['Pipename', 'Pipeline']], describe: (a) => ({ name: s(a.Pipename) ?? s(a.Opername) ?? 'Crude oil pipeline', label: 'Crude oil pipeline' }) },
      { id: 'eia-hgl', title: 'HGL pipelines (EIA)', layer: 'pipeline', noun: 'Hydrocarbon gas liquids pipeline', geometry: 'line', adapter: 'arcgis', url: 'https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/Hydrocarbon_Gas_Liquids_Pipelines_1/FeatureServer/0', tileZoom: 10, minZoom: 9.5, coverage: US,
        fields: [['Opername', 'Operator'], ['Pipename', 'Pipeline']], describe: (a) => ({ name: s(a.Pipename) ?? s(a.Opername) ?? 'HGL pipeline', label: 'Hydrocarbon gas liquids pipeline' }) },
      { id: 'eia-products', title: 'Refined fuel pipelines (EIA)', layer: 'pipeline', noun: 'Refined fuel pipeline', geometry: 'line', adapter: 'arcgis', url: 'https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/Petroleum_Products_Pipelines_1/FeatureServer/0', tileZoom: 10, minZoom: 9.5, coverage: US,
        fields: [['Opername', 'Operator'], ['Pipename', 'Pipeline']], describe: (a) => ({ name: s(a.Pipename) ?? s(a.Opername) ?? 'Refined fuel pipeline', label: 'Refined fuel pipeline' }) },
    ],
  },
  {
    id: 'north-slope', provider: 'Alaska Center for Conservation Science, University of Alaska Anchorage', name: 'North Slope oil field pipelines', homepage: 'https://accscatalog.uaa.alaska.edu/',
    class: 'regional_dataset', confidence: 'estimated',
    contents: 'Above-ground pipelines of the Arctic oil fields, such as Prudhoe Bay, traced from satellite and aerial images with state and federal records.', coverageLabel: 'North Slope of Alaska', geometry: 'Lines',
    license: 'Public dataset; all locations are approximate.', attribution: 'Alaska Center for Conservation Science, University of Alaska Anchorage', updated: '2026', crs: 'Served in WGS 84',
    accuracy: 'Approximate. Several pipelines side by side may be drawn as one.', limitations: 'No operator, contents or size.', access: 'Public ArcGIS feature service; no key.',
    layers: [{ id: 'north-slope-pipeline', title: 'North Slope pipelines', layer: 'pipeline', noun: 'Aboveground pipeline', geometry: 'line', adapter: 'arcgis', url: 'https://services7.arcgis.com/DlE4MSUhoXlyq64t/arcgis/rest/services/NorthSlopeInfrastructure_2026/FeatureServer/3', tileZoom: 12, minZoom: 11.5, coverage: [-164, 68, -141, 71.5],
      fields: [['UnitName', 'Oil field unit'], ['Year', 'First seen']], describe: (a) => ({ name: s(a.UnitName) ? `${s(a.UnitName)} pipeline` : 'North Slope pipeline', label: 'Aboveground pipeline' }) }],
  },
  {
    id: 'usbr-conveyance', provider: 'U.S. Bureau of Reclamation', name: 'Reclamation water supply pipes', homepage: 'https://www.usbr.gov/gis/',
    class: 'regional_dataset', confidence: 'recorded',
    contents: 'About 11,400 pipes that carry irrigation and supply water across the western states, with project and operator.', coverageLabel: 'Western United States, including deserts and open range', geometry: 'Lines',
    license: 'U.S. government public data, provided as is without warranty.', attribution: 'U.S. Bureau of Reclamation', updated: 'As posted by Reclamation', crs: 'Served in WGS 84',
    accuracy: 'Not stated by the publisher.', limitations: 'Open canals and tunnels in the same dataset are not drawn. No diameters or depths.', access: 'Public ArcGIS feature service; no key.',
    layers: [{ id: 'usbr-pipe', title: 'Reclamation water supply pipes', layer: 'water', noun: 'Water supply pipe (Reclamation)', geometry: 'line', adapter: 'arcgis', url: 'https://services1.arcgis.com/ixD30sld6F8MQ7V5/arcgis/rest/services/ReclamationConveyanceLines/FeatureServer/0', tileZoom: 16, minZoom: 15.5, coverage: [-124.8, 25.8, -93.5, 49.1],
      fields: [['operatingentity1', 'Operator'], ['usbrproject', 'Reclamation project number'], ['areaoffice', 'Area office']], describe: (a) => ({ name: s(a.assetname) ?? 'Reclamation water pipe', label: 'Water supply pipe' }) }],
  },
  {
    id: 'hifld-transmission', provider: 'Homeland Infrastructure Foundation-Level Data (HIFLD)', name: 'Electric power transmission lines', homepage: 'https://hifld-geoplatform.hub.arcgis.com/',
    class: 'regional_dataset', confidence: 'estimated',
    contents: 'Electric transmission lines (about 69 kV and above) with owner, voltage and status.',
    coverageLabel: 'United States', geometry: 'Lines',
    license: 'U.S. government public data (HIFLD Open). HIFLD Open stopped publishing new data in August 2025; this service is the last public copy (data 2023-09).', attribution: 'HIFLD', updated: '2023-09 (no longer updated)', crs: 'Served in WGS 84',
    accuracy: 'Compiled from imagery and public records; validation method per line is in the attributes. Many lines are overhead.',
    limitations: 'Distribution lines are not included. The copy may be withdrawn.',
    access: 'Public ArcGIS feature service; no key.',
    layers: [
      { id: 'hifld-transmission', title: 'Transmission lines (HIFLD)', layer: 'electric', noun: 'Electric transmission line', geometry: 'line', adapter: 'arcgis', url: 'https://services1.arcgis.com/Hp6G80Pky0om7QvQ/arcgis/rest/services/Electric_Power_Transmission_Lines/FeatureServer/0', tileZoom: 12, minZoom: 11.5, coverage: US,
        fields: [['OWNER', 'Owner'], ['VOLTAGE', 'Voltage (kV)'], ['VOLT_CLASS', 'Voltage class'], ['TYPE', 'Type'], ['STATUS', 'Status'], ['SUB_1', 'Substation 1'], ['SUB_2', 'Substation 2'], ['VAL_METHOD', 'Validation method'], ['VAL_DATE', 'Validated', 'date'], ['INFERRED', 'Inferred']],
        describe: (a) => { const sub = (v: unknown) => (s(v) && !/^(UNKNOWN|NOT AVAILABLE)/i.test(String(v)) ? s(v) : undefined); return { name: join(s(a.OWNER), sub(a.SUB_1) && sub(a.SUB_2) && `${sub(a.SUB_1)}–${sub(a.SUB_2)}`) || 'Transmission line', label: join(Number(a.VOLTAGE) > 0 ? `${a.VOLTAGE} kV` : '', s(a.TYPE)?.toLowerCase().replace(/;/g, ',').replace(/\b[ad]c\b/g, (w) => w.toUpperCase()), 'transmission line') }; } },
    ],
  },
  {
    id: 'coned-feeders', provider: 'Con Edison and Orange & Rockland', name: 'Electric distribution feeders (New York City, Westchester, Orange and Rockland)', homepage: 'https://www.coned.com/en/business-partners/hosting-capacity',
    class: 'regional_dataset', confidence: 'estimated',
    contents: 'Primary electric distribution feeders by circuit and voltage, from the companies’ hosting capacity maps. Orange & Rockland records say overhead or underground.',
    coverageLabel: 'Con Edison and Orange & Rockland service areas (New York, part of New Jersey)', geometry: 'Lines',
    license: 'Published by the companies with a REST service for use in other mapping tools; no license text is stated.', attribution: 'Con Edison; Orange & Rockland', updated: 'Twice a year (about April and October)', crs: 'Served in WGS 84',
    accuracy: 'Planning map for connecting solar and batteries, not a record of cable positions. The companies do not guarantee accuracy.',
    limitations: 'Parts of the network, including the underground grid in central Manhattan, are not on the map. No depths, secondary lines or services.',
    access: 'Public ArcGIS feature services; no key.',
    layers: [
      ...([['coned-3ph', 'Con Edison feeders (3-phase)', 'CECONY', 0, 'FEEDER_ID', 'LOCAL_VOLTAGE', [-74.3, 40.48, -73.48, 41.37]], ['coned-1ph', 'Con Edison feeders (1 and 2-phase)', 'CECONY', 1, 'FEEDER_ID', 'VOLTAGE', [-74.3, 40.48, -73.48, 41.37]],
        ['oru-3ph', 'Orange & Rockland feeders (3-phase)', 'ORU', 0, 'CIRCUIT', 'LOCAL_VOLTAGE', [-75.1, 40.9, -73.85, 41.65]], ['oru-1ph', 'Orange & Rockland feeders (1 and 2-phase)', 'ORU', 1, 'CIRCUIT', 'VOLT', [-75.1, 40.9, -73.85, 41.65]]] as const).map(([id, title, co, n, circuit, volt, box]): RefLayer => ({
        id, title, layer: 'electric', noun: 'Electric feeder', geometry: 'line', adapter: 'arcgis', url: `https://services.arcgis.com/ciPnsNFi1JLWVjva/arcgis/rest/services/${co}_NodalHCV_Prod/FeatureServer/${n}`, tileZoom: 16, minZoom: 15.5, coverage: [...box] as BBox,
        fields: [['SUBSTATION', 'Substation'], [circuit, 'Circuit'], [volt, 'Voltage (kV)'], ...(co === 'ORU' ? [['CONSTRUCTIONTYPE', 'Placement'] as [string, string]] : [])],
        describe: (a) => ({ name: join('Feeder', s(a[circuit])) || 'Electric feeder', label: join(s(a[volt]) && `${a[volt]} kV`, a.CONSTRUCTIONTYPE === 'UG' ? 'underground' : a.CONSTRUCTIONTYPE === 'OH' ? 'overhead' : '', 'feeder') }),
      })),
    ],
  },
  // Power companies' own distribution lines (electricSources.ts).
  TEXAS_WELLS, ...TEXAS_WATER, ...GENERATION, ...ELECTRIC_SOURCES, ...FEDERAL_LAND_SOURCES, ...FEDERAL_DRAINAGE_SOURCES, DOMESTIC_WELLS, COMBINED_OUTFALLS, PERMITTED_OUTFALLS, FAA_SUPPORTS, ...CITY_INVENTORIES, ...DOT_DESIGN_SOURCES,
  {
    id: 'osm', provider: 'OpenStreetMap contributors', name: 'OpenStreetMap utility features', homepage: 'https://www.openstreetmap.org/copyright',
    class: 'community', confidence: 'estimated',
    contents: 'Power lines and cables, poles, pipelines, telecom lines, street cabinets, manholes and fire hydrants mapped by volunteers.',
    coverageLabel: 'Worldwide (coverage varies by area)', geometry: 'Lines and points',
    license: 'ODbL 1.0: attribution required; derived databases must be shared alike.', attribution: '© OpenStreetMap contributors', updated: 'Live (minutes)', crs: 'WGS 84',
    accuracy: 'Typically traced from aerial imagery or GPS by volunteers; mostly above-ground features. Underground lines are recorded only where someone mapped them.',
    limitations: 'Incomplete and unverified. Absence of a feature means nothing.',
    access: 'Public Overpass API instances (fair use; results cached for 7 days).',
    layers: [
      { id: 'osm-utilities', title: 'OpenStreetMap utilities', layer: 'utility', noun: 'Mapped feature', geometry: 'line', adapter: 'osm', tileZoom: 14, minZoom: 14.5, coverage: [-180, -85, 180, 85] },
    ],
  },
  // Government-published fiber networks (see fiberSources.ts for how they were found and what was left out).
  ...FIBER_SOURCES,
];

export const UNCONNECTED: UnconnectedSource[] = [
  { id: 'npms', provider: 'PHMSA', name: 'National Pipeline Mapping System', homepage: 'https://www.npms.phmsa.dot.gov/', status: 'restricted',
    contents: 'Gas transmission and hazardous liquid pipelines, LNG plants, breakout tanks.', reason: 'Pipeline data is released only to pipeline operators and government officials. The public viewer is limited to 1:24,000 and may not be downloaded or scraped.' },
  { id: 'fcc-bdc', provider: 'FCC', name: 'National Broadband Map', homepage: 'https://broadbandmap.fcc.gov/', status: 'not_physical',
    contents: 'Broadband availability reported by providers for each location (technology and speeds).', reason: 'Shows where service is reported, not where cables are. It is never drawn as fiber routes. Bulk data also needs an FCC account and API token.' },
  { id: 'twdb-wsb', provider: 'Texas Water Development Board', name: 'Water Service Boundaries / Water Data Hub', homepage: 'https://www.twdb.texas.gov/mapping/', status: 'not_physical',
    contents: 'Retail water utility service-area polygons, water planning and well data.', reason: 'Service areas are not pipe locations. Useful to identify the water provider to contact.' },
  { id: 'tceq', provider: 'Texas Commission on Environmental Quality', name: 'TCEQ GIS (public water systems, wastewater outfalls, CCN areas)', homepage: 'https://www.tceq.texas.gov/gis', status: 'not_physical',
    contents: 'Facility points (plants, wells, outfalls) and certificated service areas.', reason: 'Facilities and service areas, not pipe networks.' },
  { id: 'txdot', provider: 'TxDOT', name: 'TxDOT Open Data', homepage: 'https://gis-txdot.opendata.arcgis.com/', status: 'not_utility',
    contents: 'Roadways, bridges, right-of-way, traffic and project data.', reason: 'Road centerlines and right-of-way are not utility routes. Utility permits in TxDOT right-of-way are not published as GIS.' },
  { id: 'usgs-tnm', provider: 'USGS', name: 'The National Map / 3D Hydrography Program', homepage: 'https://www.usgs.gov/the-national-map-data-delivery/gis-data-download', status: 'not_utility',
    contents: 'Surface water (streams, rivers, lakes), elevation, structures, transportation.', reason: 'Surface waterways are not buried water infrastructure. Water features are already on the basemap.' },
  { id: 'harris-county', provider: 'Harris County', name: 'Harris County GIS', homepage: 'https://geo-harriscounty.opendata.arcgis.com/', status: 'not_physical',
    contents: 'Parcels, roads, flood control channels, boundaries; no countywide utility network.', reason: 'Water and sewer in unincorporated Harris County belong to about 400 municipal utility districts (MUDs) that do not publish pipe networks. Their layers appear automatically where the discovery search finds them.' },
  { id: 'centerpoint', provider: 'CenterPoint Energy and other private utilities', name: 'Gas distribution, electric distribution, telecom and fiber networks', homepage: 'https://www.texas811.org/', status: 'requires_agreement',
    contents: 'Private distribution networks.', reason: 'Not public. Obtain records from the owner (data-sharing agreement or project request) and import them; request locates through Texas 811.' },
  { id: 'texas-rrc-download', provider: 'Railroad Commission of Texas', name: 'Pipeline layers by county (download)', homepage: 'https://www.rrc.texas.gov/resource-center/research/data-sets-available-for-download/', status: 'download_only',
    contents: 'Same pipelines as the connected RRC service, as county shapefiles.', reason: 'Already connected through the live RRC service; the shapefiles can also be imported in Data sources.' },
  { id: 'noanet', provider: 'NoaNet and Washington public utility districts', name: 'Member fiber network (about 33,000 lines)', homepage: 'https://www.noanet.net/', status: 'requires_agreement',
    contents: 'Fiber routes of Benton, Clallam, Franklin, Jefferson, Kitsap, Mason, Okanogan, Pacific and Pend Oreille PUDs.', reason: 'Its terms forbid reproduction in any form without written permission from NoaNet. A permission letter from NoaNet would let Ractify connect it as it is.' },
  { id: 'lacounty-substructure', provider: 'Los Angeles County Public Works', name: 'Substructure utility lines (about 1,400)', homepage: 'https://egis-lacounty.hub.arcgis.com/', status: 'requires_agreement',
    contents: 'Gas, telephone, cable, power and water lines in some contract cities.', reason: 'Its terms forbid selling, trading or profiting from the data without a written agreement with the County.' },
  { id: 'co-flowlines', provider: 'FracTracker Alliance, from Colorado regulator filings', name: 'Colorado oil and gas flowlines, 2017', homepage: 'https://ecmc.state.co.us/', status: 'not_physical',
    contents: 'About 48,000 flowlines.', reason: 'Almost all are straight lines between two reported end points, not the route of the pipe. Drawing them would be a guess.' },
  ...UNCONNECTED_FIBER,
];

export const ALL_LAYERS = SOURCES.flatMap((src) => src.layers.map((l) => ({ ...l, source: src })));
export const LAYER_INDEX = new Map(ALL_LAYERS.map((l) => [l.id, l]));
