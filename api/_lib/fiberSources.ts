/**
 * Government-published fiber and telecom conduit layers, found by searching ArcGIS Hub in every state and
 * inspecting each layer (2026-12-14, 1,807 layers from 1,195 services). Kept here only when the layer holds physical
 * cable or conduit records AND is published by the government body that owns or permits the network.
 *
 * Not included, with the reason, in UNCONNECTED_FIBER below:
 * - coverage-only layers (roads where service is available), which are not cable routes;
 * - carrier network maps re-published by accounts that do not appear to own the network (license unknown);
 * - layers whose terms forbid reuse.
 */
import type { BBox, RefSource, UnconnectedSource } from './gisRegistry.js';

const day = (v: unknown) => (typeof v === 'number' && v > 0 ? new Date(v).toISOString().slice(0, 10) : undefined);
const s = (v: unknown) => (v === null || v === undefined || v === '' || v === ' ' ? undefined : String(v).trim());
const join = (...p: (string | number | undefined | false)[]) => p.filter((x) => x !== undefined && x !== false && x !== '').join(' ');
const fibers = (n: unknown) => (typeof n === 'number' && n > 0 ? `${n}-fiber` : undefined);
void day;

const UTAH: BBox = [-114.1, 36.96, -108.9, 42.02];
const COLORADO: BBox = [-109.1, 36.95, -102, 41.05];
const NOTE = 'Published by the agency for general reference. Fiber positions are not locates: call 811 and have the owner mark the line before digging.';

export const FIBER_SOURCES: RefSource[] = [
  {
    id: 'udot-fiber', provider: 'Utah Department of Transportation', name: 'UDOT fiber network', homepage: 'https://central.udot.utah.gov/',
    class: 'official_record', confidence: 'recorded',
    contents: 'Fiber optic cable spans in UDOT right of way (about 57,000 spans): UDOT’s own ITS fiber and other owners’ cables permitted in the right of way, with description, cable model and owner where UDOT recorded it.',
    coverageLabel: 'Utah state highway right of way', geometry: 'Lines',
    license: `UDOT public map service; terms not stated. ${NOTE}`, attribution: 'Utah Department of Transportation', updated: 'Continuously edited by UDOT (records carry create and update dates)', crs: 'Served in WGS 84',
    accuracy: 'Drawn by UDOT from permits and as-builts; no positional accuracy is stated.', limitations: 'Only fiber in UDOT right of way. Owners other than UDOT are named only when UDOT recorded them.',
    access: 'Public UDOT ArcGIS map service; no key.',
    layers: [{ id: 'udot-fiber-span', title: 'Fiber spans', layer: 'telecom', noun: 'Fiber optic cable', geometry: 'line', adapter: 'arcgis', url: 'https://central.udot.utah.gov/server/rest/services/Fiber/UDOT_Fiber_Network/MapServer/4', tileZoom: 16, minZoom: 15.5, coverage: UTAH,
      fields: [['DESCR', 'Description (UDOT)'], ['DESCR2', 'Area'], ['MODEL', 'Cable model'], ['OWNER', 'Owner (as recorded by UDOT)'], ['LENGTH', 'Length (ft, as recorded)'], ['CREATEDATE', 'Created', 'date'], ['UPDATEDATE', 'Updated', 'date']],
      describe: (a) => ({ name: s(a.DESCR) ?? `UDOT fiber span ${s(a.OBJECTID)}`, label: join(s(a.MODEL), s(a.OWNER) && `· ${s(a.OWNER)}`) || 'Fiber span (UDOT)' }) }],
  },
  {
    id: 'cdot-fiber', provider: 'Colorado Department of Transportation', name: 'CDOT fiber and conduit', homepage: 'https://www.codot.gov/programs/intelligent-transportation-systems',
    class: 'official_record', confidence: 'recorded',
    contents: 'CDOT fiber optic cable (about 3,900 segments) and conduit (about 13,500 segments) along state highways, with underground or aboveground placement where recorded.',
    coverageLabel: 'Colorado state highways, mountain passes and plains included', geometry: 'Lines',
    license: `CDOT public map service; terms not stated. ${NOTE}`, attribution: 'Colorado Department of Transportation', updated: 'Continuously edited by CDOT', crs: 'Served in WGS 84',
    accuracy: 'GPS, digitized or from older records, as stated on each record.', limitations: 'CDOT’s own network only. No depths.', access: 'Public CDOT ArcGIS feature service; no key.',
    layers: [
      { id: 'cdot-fiber-cable', title: 'CDOT fiber cable', layer: 'telecom', noun: 'Fiber optic cable', geometry: 'line', adapter: 'arcgis', url: 'https://maps.codot.gov/server/rest/services/ITS/ITS_Assets/FeatureServer/10', tileZoom: 16, minZoom: 15.5, coverage: COLORADO,
        fields: [['CablePlacement', 'Placement'], ['NumberOfFiberStrands', 'Fiber strands'], ['Route', 'Route'], ['Source', 'How it was mapped'], ['InstallDate', 'Installed', 'date']], describe: (a) => ({ name: s(a.CableName) ?? 'CDOT fiber cable', label: join(fibers(a.NumberOfFiberStrands), s(a.CablePlacement)?.toLowerCase(), 'cable') }) },
      { id: 'cdot-conduit', title: 'CDOT conduit', layer: 'telecom', noun: 'Telecom conduit', geometry: 'line', adapter: 'arcgis', url: 'https://maps.codot.gov/server/rest/services/ITS/ITS_Assets/FeatureServer/13', tileZoom: 16, minZoom: 15.5, coverage: COLORADO,
        fields: [['aboveunder', 'Placement'], ['ASSETTYPE', 'Type'], ['lifecyclestatus', 'Status'], ['source', 'How it was mapped'], ['installdate', 'Installed', 'date']], describe: (a) => ({ name: `CDOT conduit ${s(a.OBJECTID) ?? ''}`.trim(), label: join(s(a.aboveunder), 'conduit') }) },
    ],
  },
  {
    id: 'vt-sov-fiber', provider: 'Vermont Department of Public Service', name: 'State of Vermont–owned fiber routes', homepage: 'https://geodata.vermont.gov/',
    class: 'official_record', confidence: 'recorded',
    contents: 'Fiber routes owned by the State of Vermont (542 segments) with whether each is built.',
    coverageLabel: 'Vermont', geometry: 'Lines',
    license: `Vermont open geodata (VCGI). ${NOTE}`, attribution: 'Vermont Department of Public Service', updated: 'Published by the Department; no edit date in the service', crs: 'Served in WGS 84 (stored in Vermont State Plane, EPSG:32145)',
    accuracy: 'No positional accuracy is stated.', limitations: 'State-owned routes only. The Department’s larger “Fiber Routes” layers are road segments where service is available and are not shown as cables.',
    access: 'Public VCGI ArcGIS map service; no key.',
    layers: [{ id: 'vt-sov-fiber-route', title: 'State-owned fiber routes', layer: 'telecom', noun: 'Fiber route (state-owned)', geometry: 'line', adapter: 'arcgis', url: 'https://maps.vcgi.vermont.gov/arcgis/rest/services/PSD_services/OPENDATA_PSD_LAYERS_SP_NOCACHE_v1/MapServer/46', tileZoom: 16, minZoom: 15.5, coverage: [-73.45, 42.72, -71.46, 45.02],
      fields: [['BUILT', 'Built']], describe: (a) => ({ name: `Vermont state fiber ${s(a.OBJECTID)}`, label: a.BUILT === 'YES' ? 'State-owned fiber (built)' : 'State-owned fiber route' }) }],
  },
  {
    id: 'seattle-sdot-fiber', provider: 'City of Seattle', name: 'Seattle Department of Transportation fiber routes', homepage: 'https://www.seattle.gov/transportation',
    class: 'official_record', confidence: 'recorded',
    contents: 'SDOT fiber routes (about 1,100 segments) with construction status.', coverageLabel: 'Seattle and SDOT routes in King County', geometry: 'Lines',
    license: `City of Seattle public data. ${NOTE}`, attribution: 'City of Seattle, Seattle Department of Transportation', updated: 'Not stated in the service', crs: 'Served in WGS 84',
    accuracy: 'No positional accuracy is stated.', limitations: 'City transportation fiber only; private carriers are not included.', access: 'Public ArcGIS Online feature service; no key.',
    layers: [{ id: 'seattle-fiber-route', title: 'Fiber routes', layer: 'telecom', noun: 'Fiber route (SDOT)', geometry: 'line', adapter: 'arcgis', url: 'https://services.arcgis.com/ZOyb2t4B0UYuYNYH/arcgis/rest/services/Fiber_Routes_CDL/FeatureServer/0', tileZoom: 16, minZoom: 15.5, coverage: [-122.6, 47.11, -121.66, 47.93],
      fields: [['STATUS', 'Status']], describe: (a) => ({ name: `SDOT fiber ${s(a.OBJECTID)}`, label: join('SDOT fiber route', s(a.STATUS) && `(${s(a.STATUS)!.toLowerCase()})`) }) }],
  },
  {
    id: 'dubuque-fiber', provider: 'City of Dubuque', name: 'Dubuque fiber optic lines', homepage: 'https://www.cityofdubuque.org/',
    class: 'official_record', confidence: 'recorded',
    contents: 'City fiber optic lines (about 2,200 segments) with status.', coverageLabel: 'City of Dubuque, Iowa', geometry: 'Lines',
    license: `City of Dubuque public map service; terms not stated. ${NOTE}`, attribution: 'City of Dubuque', updated: 'Not stated in the service', crs: 'Served in WGS 84 (stored in Iowa State Plane)',
    accuracy: 'No positional accuracy is stated.', limitations: 'City network only.', access: 'Public City of Dubuque ArcGIS server; no key.',
    layers: [{ id: 'dubuque-fiber-line', title: 'Fiber optic lines', layer: 'telecom', noun: 'Fiber optic line (city)', geometry: 'line', adapter: 'arcgis', url: 'https://maps.cityofdubuque.org/arcgisweb2/rest/services/Base_Map_Layers/Fiber/FeatureServer/2', tileZoom: 16, minZoom: 15.5, coverage: [-90.83, 42.39, -90.62, 42.57],
      fields: [['Status', 'Status']], describe: (a) => ({ name: `Dubuque fiber ${s(a.OBJECTID)}`, label: join('City fiber optic line', s(a.Status) && `(${s(a.Status)!.toLowerCase()})`) }) }],
  },
  {
    id: 'anacortes-fiber', provider: 'City of Anacortes', name: 'Access Anacortes municipal fiber network', homepage: 'https://www.anacorteswa.gov/',
    class: 'official_record', confidence: 'recorded',
    contents: 'The city-owned fiber-to-the-home network: MST tails (about 720) and customer service drops (about 3,300) with placement (aerial or underground), strand count, install date and street.',
    coverageLabel: 'City of Anacortes, Washington', geometry: 'Lines',
    license: `City of Anacortes public map service; terms not stated. ${NOTE}`, attribution: 'City of Anacortes', updated: 'Continuously edited by the City', crs: 'Served in WGS 84',
    accuracy: 'No positional accuracy is stated. Drop records show the drop’s path schematically (pole, conduit, building).', limitations: 'Drops and MST tails only; the feeder and distribution cables are not in these layers.',
    access: 'Public City of Anacortes ArcGIS server; no key.',
    layers: [
      { id: 'anacortes-mst-tail', title: 'MST tails', layer: 'telecom', noun: 'Fiber MST tail', geometry: 'line', adapter: 'arcgis', url: 'https://arcgiscoa.cityofanacortes.org/arcgiscoa/rest/services/FiberOptics/Fiber_MST_Trails/FeatureServer/0', tileZoom: 16, minZoom: 15.5, coverage: [-122.7, 48.43, -122.36, 48.53],
        fields: [['Aerial_or_', 'Placement'], ['Designated', 'Designation'], ['Span_type', 'Span type'], ['Status', 'Status'], ['Street', 'Street'], ['Location_D', 'Route description'], ['True_Lengt', 'Length (ft, as recorded)'], ['Date_Insta', 'Installed', 'date']],
        describe: (a) => ({ name: s(a.MST_Tail_I) ?? `MST tail ${s(a.OBJECTID_12)}`, label: join(s(a.Aerial_or_), 'fiber MST tail', s(a.Street) && `on ${s(a.Street)}`) }) },
      { id: 'anacortes-drop', title: 'Service drops', layer: 'telecom', noun: 'Fiber service drop', geometry: 'line', adapter: 'arcgis', url: 'https://arcgiscoa.cityofanacortes.org/arcgiscoa/rest/services/FiberOptics/Fiber_ServiceDrops/FeatureServer/0', tileZoom: 16, minZoom: 15.5, coverage: [-122.7, 48.43, -122.36, 48.53],
        fields: [['Aerial_or_Underground', 'Placement'], ['Strand_Count', 'Strands'], ['Status', 'Status'], ['Street', 'Street'], ['Location_Description', 'Route description'], ['True_Length', 'Length (ft, as recorded)'], ['Date_Insta', 'Installed', 'date'], ['Drop_ID', 'Drop ID']],
        describe: (a) => ({ name: s(a.Drop_ID) ?? `Service drop ${s(a.OBJECTID_1)}`, label: join(s(a.Aerial_or_Underground), 'fiber service drop', s(a.Street) && `on ${s(a.Street)}`) }) },
    ],
  },
  {
    id: 'aspen-fiber', provider: 'City of Aspen', name: 'Aspen fiber network', homepage: 'https://www.aspen.gov/',
    class: 'official_record', confidence: 'recorded',
    contents: 'City fiber cables (about 140, with fiber counts and cable names) and conduit (about 320, with the account each serves).', coverageLabel: 'City of Aspen, Colorado', geometry: 'Lines',
    license: `City of Aspen public map service; terms not stated. ${NOTE}`, attribution: 'City of Aspen', updated: 'Edited by the City (2019 onward)', crs: 'Served in WGS 84',
    accuracy: 'No positional accuracy is stated.', limitations: 'City network only.', access: 'Public City of Aspen ArcGIS server; no key.',
    layers: [
      { id: 'aspen-fiber-cable', title: 'Fiber cables', layer: 'telecom', noun: 'Fiber optic cable (city)', geometry: 'line', adapter: 'arcgis', url: 'https://maps.cityofaspen.com/server/rest/services/Fiber/Fiber_Network/FeatureServer/3', tileZoom: 16, minZoom: 15.5, coverage: [-106.88, 39.18, -106.81, 39.23],
        fields: [['NAME', 'Cable name'], ['TOTALNUMBEROFFIBERS', 'Total fibers'], ['NUMBEROFBUFFERS', 'Buffer tubes'], ['CALCULATEDLENGTH', 'Length (ft, calculated)']],
        describe: (a) => ({ name: s(a.NAME) ?? `Aspen fiber ${s(a.OBJECTID)}`, label: join(fibers(a.TOTALNUMBEROFFIBERS), 'city fiber cable') }) },
      { id: 'aspen-conduit', title: 'Conduit', layer: 'telecom', noun: 'Telecom conduit (city)', geometry: 'line', adapter: 'arcgis', url: 'https://maps.cityofaspen.com/server/rest/services/Fiber/Fiber_Network/FeatureServer/4', tileZoom: 16, minZoom: 15.5, coverage: [-106.88, 39.18, -106.81, 39.23],
        fields: [['ACCOUNTCODE', 'Account (as recorded)']], describe: (a) => ({ name: `Aspen conduit ${s(a.OBJECTID)}`, label: 'City telecom conduit (underground)' }) },
    ],
  },
  {
    id: 'kaysville-fiber', provider: 'Kaysville City', name: 'Kaysville fiber cable and conduit', homepage: 'https://www.kaysvillecity.com/',
    class: 'official_record', confidence: 'recorded',
    contents: 'City fiber cables (about 390, with fiber counts, available fibers and lifecycle status) and conduit (about 90).', coverageLabel: 'Kaysville, Utah', geometry: 'Lines',
    license: `Kaysville City public map service; terms not stated. ${NOTE}`, attribution: 'Kaysville City', updated: 'Edited by the City', crs: 'Served in WGS 84',
    accuracy: 'No positional accuracy is stated.', limitations: 'City network only.', access: 'Public Kaysville City ArcGIS server; no key.',
    layers: [
      { id: 'kaysville-fiber-cable', title: 'Fiber cables', layer: 'telecom', noun: 'Fiber optic cable (city)', geometry: 'line', adapter: 'arcgis', url: 'https://webmaps.kaysvillecity.com/arcgis/rest/services/Edit/Fiber_Attach/FeatureServer/9', tileZoom: 16, minZoom: 15.5, coverage: [-112.0, 40.99, -111.89, 41.07],
        fields: [['NAME', 'Cable name'], ['NUMBEROFFIBERS', 'Fibers'], ['NumberOfAvailableFibers', 'Available fibers'], ['LifecycleStatus', 'Lifecycle status'], ['COMMENTS', 'Comments']],
        describe: (a) => ({ name: s(a.NAME) ?? `Kaysville fiber ${s(a.OBJECTID)}`, label: join(fibers(a.NUMBEROFFIBERS), 'city fiber cable') }) },
      { id: 'kaysville-conduit', title: 'Conduit', layer: 'telecom', noun: 'Telecom conduit (city)', geometry: 'line', adapter: 'arcgis', url: 'https://webmaps.kaysvillecity.com/arcgis/rest/services/Edit/Fiber_Attach/FeatureServer/10', tileZoom: 16, minZoom: 15.5, coverage: [-112.0, 40.99, -111.89, 41.07],
        describe: (a) => ({ name: `Kaysville conduit ${s(a.OBJECTID)}`, label: 'City telecom conduit (underground)' }) },
    ],
  },
  {
    id: 'kettering-fiber', provider: 'City of Kettering (with Centerville and Oakwood)', name: 'Kettering–Centerville–Oakwood fiber', homepage: 'https://www.ketteringoh.org/',
    class: 'official_record', confidence: 'estimated',
    contents: 'Fiber cables of the three cities (about 470) with cable name, install status, single-mode and multi-mode fiber counts and location.', coverageLabel: 'Kettering, Centerville and Oakwood, Ohio', geometry: 'Lines',
    license: `Published by the City of Kettering. ${NOTE}`, attribution: 'City of Kettering, City of Centerville, City of Oakwood', updated: 'Last edited 2014', crs: 'Served in WGS 84',
    accuracy: 'The publisher states: drawn from as-built and schematic drawings; geometries are approximate, not to scale and for illustration.', limitations: 'Schematic positions: shown as estimated. Install-method and owner codes are not explained by the publisher, so they are not shown.',
    access: 'Public ArcGIS Online feature service; no key.',
    layers: [{ id: 'kettering-fiber-cable', title: 'Fiber cables', layer: 'telecom', noun: 'Fiber optic cable (city, schematic)', geometry: 'line', adapter: 'arcgis', url: 'https://services.arcgis.com/M5UrDFRz2ZRTplQC/arcgis/rest/services/Fiber_and_Conduit_WFL1/FeatureServer/5', tileZoom: 16, minZoom: 15.5, coverage: [-84.27, 39.55, -84.07, 39.74],
      fields: [['CableName', 'Cable name'], ['InstallStatus', 'Install status'], ['Location', 'Location'], ['SingleModeTotal', 'Single-mode fibers'], ['MultiModeTotal', 'Multi-mode fibers'], ['COMMENT', 'Comment'], ['UniqueID', 'City ID']],
      describe: (a) => ({ name: s(a.UniqueID) ?? `Kettering fiber ${s(a.OBJECTID)}`, label: join('Fiber cable', s(a.CableName) && `“${s(a.CableName)}”`, s(a.Location) && `· ${s(a.Location)}`) }) }],
  },
  {
    id: 'santa-barbara-fiber', provider: 'City of Santa Barbara', name: 'Santa Barbara fiber optic and signal communication lines', homepage: 'https://santabarbaraca.gov/',
    class: 'official_record', confidence: 'recorded',
    contents: 'City fiber optic cables (about 270, with strand count, mode, cable ID and from/to pull boxes) and traffic-signal communication lines (about 750, with conduit size and material).', coverageLabel: 'City of Santa Barbara, California', geometry: 'Lines',
    license: `City of Santa Barbara public data. ${NOTE}`, attribution: 'Public Works / Transportation and Public Works, City of Santa Barbara', updated: 'Published 2023', crs: 'Served in WGS 84',
    accuracy: 'No positional accuracy is stated.', limitations: 'City network only.', access: 'Public ArcGIS Online feature service; no key.',
    layers: [
      { id: 'sb-fiber-cable', title: 'Fiber optic cables', layer: 'telecom', noun: 'Fiber optic cable (city)', geometry: 'line', adapter: 'arcgis', url: 'https://services3.arcgis.com/hMpg7vsYb74pEKjX/arcgis/rest/services/Fiber_Review_WFL1/FeatureServer/2', tileZoom: 16, minZoom: 15.5, coverage: [-119.76, 34.39, -119.66, 34.45],
        fields: [['CABLE_ID', 'Cable ID'], ['FO_Strand', 'Strands'], ['TYPE', 'Mode'], ['FROM_LOC', 'From'], ['TO_LOC', 'To'], ['St_Name', 'Street'], ['PURPOSE', 'Purpose']],
        describe: (a) => ({ name: s(a.CABLE_ID) ?? `Santa Barbara fiber ${s(a.OBJECTID)}`, label: join(s(a.FO_Strand) && `${s(a.FO_Strand)}-strand`, 'fiber cable', s(a.St_Name) && `on ${s(a.St_Name)}`) }) },
      { id: 'sb-signal-comm', title: 'Signal communication lines', layer: 'telecom', noun: 'Signal communication line', geometry: 'line', adapter: 'arcgis', url: 'https://services3.arcgis.com/hMpg7vsYb74pEKjX/arcgis/rest/services/Fiber_Review_WFL1/FeatureServer/1', tileZoom: 16, minZoom: 15.5, coverage: [-119.76, 34.39, -119.66, 34.45],
        fields: [['Comm_Type', 'Communication type'], ['Conduit_No', 'Conduits'], ['ConduitSiz', 'Conduit size (in)'], ['ConduitMat', 'Conduit material']],
        describe: (a) => ({ name: `Signal comm line ${s(a.OBJECTID)}`, label: join(s(a.Comm_Type) ?? 'Signal communication', s(a.ConduitSiz) && `in ${s(a.ConduitSiz)}" conduit`) }) },
    ],
  },
  {
    id: 'st-augustine-fiber', provider: 'City of St. Augustine', name: 'St. Augustine fiber lines', homepage: 'https://www.citystaug.com/',
    class: 'official_record', confidence: 'recorded',
    contents: 'City fiber lines (about 130) with placement.', coverageLabel: 'City of St. Augustine, Florida', geometry: 'Lines',
    license: `City of St. Augustine public data. ${NOTE}`, attribution: 'City of St. Augustine', updated: 'Not stated in the service', crs: 'Served in WGS 84',
    accuracy: 'No positional accuracy is stated.', limitations: 'City network only.', access: 'Public ArcGIS Online feature service; no key.',
    layers: [{ id: 'staug-fiber-line', title: 'Fiber lines', layer: 'telecom', noun: 'Fiber line (city)', geometry: 'line', adapter: 'arcgis', url: 'https://services.arcgis.com/2HXAtOKdBRSMj8is/arcgis/rest/services/FiberNetwork/FeatureServer/1', tileZoom: 16, minZoom: 15.5, coverage: [-81.41, 29.86, -81.3, 29.92],
      fields: [['Type', 'Placement']], describe: (a) => ({ name: `St. Augustine fiber ${s(a.OBJECTID)}`, label: join(s(a.Type)?.toLowerCase(), 'city fiber line') }) }],
  },
  {
    id: 'arlington-wa-fiber', provider: 'City of Arlington, Washington', name: 'Arlington fiber lines', homepage: 'https://www.arlingtonwa.gov/',
    class: 'official_record', confidence: 'recorded',
    contents: 'Active city fiber lines (about 140) with owner and project phase.', coverageLabel: 'City of Arlington, Washington', geometry: 'Lines',
    license: `City of Arlington public data. ${NOTE}`, attribution: 'City of Arlington Information Technology and GIS staff', updated: 'Edited 2026', crs: 'Served in WGS 84',
    accuracy: 'The publisher states: not survey grade; collected with GPS and heads-up digitizing.', limitations: 'City network only.', access: 'Public ArcGIS Online feature service; no key.',
    layers: [{ id: 'arlington-fiber-line', title: 'Active fiber lines', layer: 'telecom', noun: 'Fiber line (city)', geometry: 'line', adapter: 'arcgis', url: 'https://services3.arcgis.com/nPsPH23NWoWmXQgb/arcgis/rest/services/AGOL_Fiber_Lines/FeatureServer/0', tileZoom: 16, minZoom: 15.5, coverage: [-122.19, 48.14, -122.11, 48.21],
      fields: [['Asset_ID', 'Asset ID'], ['OWNER', 'Owner'], ['PROJPHASE', 'Project phase']], describe: (a) => ({ name: s(a.Asset_ID) ?? `Arlington fiber ${s(a.OBJECTID)}`, label: join('Fiber line', s(a.OWNER) && `· ${s(a.OWNER)}`) }) }],
  },
];

export const UNCONNECTED_FIBER: UnconnectedSource[] = [
  { id: 'vt-fiber-availability', provider: 'Vermont Department of Public Service', name: 'VT Data – Fiber Routes 2019–2022', homepage: 'https://geodata.vermont.gov/', status: 'not_physical',
    contents: 'Road segments (about 21,000 in 2022) along which providers report fiber-to-the-home service.', reason: 'The Department describes these as roads where FTTH service is available, drawn on road centerlines. They show availability, not where cables are, so they are not drawn as fiber.' },
  { id: 'ntia-bead', provider: 'NTIA and state broadband offices', name: 'BEAD / middle-mile grant maps and National Broadband Availability Map', homepage: 'https://www.ntia.gov/', status: 'not_physical',
    contents: 'Funded project areas, eligible locations and availability.', reason: 'Areas and locations, not cable routes. Grant route maps, where published, are proposed routes.' },
  { id: 'carrier-republished', provider: 'Various ArcGIS Online accounts', name: 'Carrier network maps re-published by third parties (Zayo, Lumen, Crown Castle, Segra, Windstream and others)', homepage: 'https://hub.arcgis.com/', status: 'requires_agreement',
    contents: 'Long-haul and metro route maps of private carriers, posted by accounts that do not appear to be the carriers (found 2026-12-14).', reason: 'Who published them and under what terms is not established, and carriers do not release route data publicly. They are not loaded automatically; a Ractify admin can review a layer in Data operations if its terms are confirmed.' },
  { id: 'baker-fiber', provider: 'Baker Institute', name: 'Fiber optic network lines', homepage: 'https://www.bakerinstitute.org/', status: 'restricted',
    contents: 'Fiber network lines (about 56,000).', reason: 'The layer states: “Reuse of this data is not permitted without prior authorization.”' },
];
