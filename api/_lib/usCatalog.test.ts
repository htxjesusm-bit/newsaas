import { notAsset } from './usApproval';
import { COPIES, COUNTED, DIFFERENT, LABEL, layerOf, MOVED, NOT_COMPARED, NOT_LISTED } from './usDecisions';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { classifyLayer, DISCOVERED_KINDS } from './gisFetch';
import { decide, dropCopies, NOT_FOR_PUBLIC, officialPublisher, refineClass, sameRecordsSuspects, SENSITIVE, TEST_HOST, termsOf, type Dup } from './usApproval';
import { balanced, usLayersFor, type UsRow } from './usCatalog';
import { US_ROWS, US_TEXT } from './usCatalog.data';
import { officialOwns } from './gisFetch';
import { parsePublicLayer } from './socrata';
import { layerIdFor } from './engine/discovery';
import { listedId, whereOf } from './layerFilter';
import { statesIn } from './engine/states';
import type { DiscoveredLayer } from './gisFetch';

vi.mock('node:dns/promises', () => ({ lookup: async () => [{ address: '93.184.215.14', family: 4 }] }));
afterEach(() => vi.unstubAllGlobals());

describe('layers placed by what their records hold (2026-12-22)', () => {
  const at = (title: string, layer: string, noun: string, url?: string) => refineClass({ title, service: title, layer, noun, geometry: 'point', url });
  it('takes San Antonio\'s outfalls and New York State\'s sewer overflow outfalls, and no other layer of that name', () => {
    expect(at('Outfalls', 'storm', 'Storm outfall', 'https://services.arcgis.com/g1fRTDLeMgspWrYp/arcgis/rest/services/Outfalls/FeatureServer/0')).toEqual({ layer: 'storm', noun: 'Storm outfall' });
    expect(at('Combined Sewer Overflow (CSO) Outfalls', 'sewer', 'Sewer outfall', 'https://services6.arcgis.com/DZHaqZm9cxOD4CWM/arcgis/rest/services/Combined_Sewer_Overflow__CSO__Outfalls/FeatureServer/20')).toEqual({ layer: 'sewer', noun: 'Sewer outfall' });
    expect(at('Outfalls', 'storm', 'Storm outfall', 'https://example.gov/arcgis/rest/services/Outfalls/FeatureServer/0')).toBeNull();
  });
  it('lists no objects detected in street photos as an agency\'s records', () => {
    expect(US_ROWS.some((r) => /gis\.dotd\.la\.gov.*Roads_and_Highways_OpenData\/(Map|Feature)Server\/134$/.test(r[1]))).toBe(false);
  });
});

describe('labels that contradicted the records (2026-12-22)', () => {
  const both = (title: string, service: string, geometry: 'line' | 'point' = 'point', url?: string) => { const c = classifyLayer(title, service, geometry); return c && refineClass({ title, service, geometry, url, ...c })?.noun; };
  it('reads the nearest heading before the service title, which often names every network', () => {
    expect(both('System Valves', 'Water Distribution / PWBaseMap Sewer')).toBe('Water valve');
    expect(both('Valves', 'Public Works / Storm Drains / Water and Sewer Map')).toBe('Storm structure');
    expect(both('Manholes', 'Sanitary / PublicUtilityMap Storm Sewer Water')).toBe('Sewer manhole');
    expect(both('Gravity Mains', 'Storm Drainage / Sewer Department', 'line')).toBe('Storm sewer');
  });
  it('reads Esri\'s one-letter water names and the usual short names for sewer and storm', () => {
    expect(both('wValves', 'WaterSewerFieldDataLayers')).toBe('Water valve');
    expect(both('W Valve', 'WaterSewerAGO')).toBe('Water valve');
    expect(both('RecW_Valve', 'WaterSewerAGO')).toBe('Water valve');
    expect(both('wPumpStations', 'WaterSewer_Map_Layer')).toBe('Water pump station');
    expect(both('Utilities.SDE.swr_manholes', 'PublicUtilityMap Storm Sewer Water')).toBe('Sewer manhole');
    expect(both('Strm_Wtr', 'Storm Water', 'line')).toBe('Storm sewer');
    expect(both('LP_S_Manholes', 'LP_S_Manholes')).toBe('Manhole (utility not stated)'); // storm there, sewer elsewhere
  });
  it('gives a shared map of water and sewers to the right one of the two', () => {
    expect(both('Main_Line_Valves', 'Whitehouse Water _ Sewer_WFL1')).toBe('Water valve');
    expect(both('TransmissionMains', 'Water and Sewer Online', 'line')).toBe('Water main');
    expect(both('Vacuum Valves', 'OnlineWaterSewerStatic')).toBe('Sewer valve');
    expect(both('Air Relief Valves', 'Water Resources Sewer Data Public')).toBe('Sewer valve');
    expect(both('Gravity Lines', 'Wastewater_Reclaim_Utilities', 'line')).toBe('Sewer main');
    expect(both('Reclaim Lines', 'Wastewater_Reclaim_Utilities', 'line')).toBe('Reclaimed (non-potable) water main');
    expect(both('RecW_PressPipe', 'WaterSewerAGO', 'line')).toBe('Reclaimed (non-potable) water main');
    expect(both('SWRWD_Valves', 'SWRWaterDistrict')).toBe('Water valve'); // Southwest Regional Water District, not "sewer"
    expect(both('STRUCTURE', 'StormWater / MarinSanitaryV2')).toBe('Storm structure');
  });
  it('takes no place name for a network', () => {
    expect(both('San Ysidro Water Lines', 'VSY Water System Web Map', 'line')).toBe('Water main');
    expect(both('San Juan Bautista Water Lines', 'San Juan Bautista Water Lines', 'line')).toBe('Water main');
    expect(both('San Mains', 'Utilities', 'line')).toBe('Sewer main');
  });
  it('leaves out work orders and refuses trial servers and Esri\'s own demonstration account', () => {
    for (const n of ['OWO - Sewer Mains Open Work Orders', 'Hydrant Work Orders', 'Storm_WorkOrder_Points']) expect([n, notAsset(n)]).toEqual([n, true]);
    for (const n of ['Woodward Water Mains', 'Networked Orderly Mains', 'Under Sidewalk Pipes', 'Hydrants City of Brandenburg KY Snow Routes']) expect([n, notAsset(n)]).toEqual([n, false]);
    for (const n of ['Sidewalks', 'Snow Routes 2025']) expect([n, notAsset(n)]).toEqual([n, true]);
    for (const h of ['geodev.sanjoseca.gov', 'testmapitwest.fortworthtexas.gov', 'gistest.city.gov']) expect([h, TEST_HOST.test(h)]).toEqual([h, true]);
    for (const h of ['development.cityofshelby.com', 'mapitwest.fortworthtexas.gov', 'geo.sanjoseca.gov', 'gis.testerville.gov']) expect([h, TEST_HOST.test(h)]).toEqual([h, false]);
    for (const orgId of ['WhFnd51GeOZfyk7U', 'xZdfMqVvwh2IXFYz']) expect(officialPublisher({ host: 'services.arcgis.com', orgId, orgName: 'ArcGIS for Water Utilities' }).official, orgId).toBe(false);
  });
  it('joins copies filed under two labels, and keeps a meter beside its service line record', () => {
    const d = (o: Partial<Dup>): Dup => ({ title: 'Manholes', owner: 'City A', host: 'a', layer: 'sewer', noun: 'Sewer manhole', geometry: 'point', n: 6375, extent: [-97, 30, -96.9, 30.1], review: 'pending', ...o });
    expect(sameRecordsSuspects([d({ id: 'a' }), d({ id: 'b', layer: 'storm', noun: 'Storm manhole' }), d({ id: 'c', layer: 'storm', noun: 'Storm manhole', n: 5000 })]).map((p) => p.map((x) => x.id))).toEqual([['a', 'b']]);
    expect(sameRecordsSuspects([d({ id: 'a', layer: 'water', noun: 'Water meter' }), d({ id: 'b', layer: 'water', noun: 'Water service line (inventory record)' })])).toEqual([]);
  });
});

describe('publishers the first scan turned away (2026-12-20)', () => {
  it('accepts agencies confirmed by where their records lie', () => {
    for (const host of ['dotgis.risegis.us', 'breccia.ccrfcd.org', 'portal2.wagis.org', 'geocortex.rwsg.org', 'gis.obms.us', 'maps.regisnc.org', 'gis.greatfallsmt.net']) expect(officialPublisher({ host })).toMatchObject({ official: true, strong: true });
    for (const account of ['AGO_SkagitPUD', 'tragisorg', 'LosAltosGIS', 'maringis_admin']) expect(officialPublisher({ host: 'utility.arcgis.com', account })).toMatchObject({ official: true, strong: true });
  });
  it('accepts agencies that hide their account name but publish their own public view', () => {
    for (const orgId of ['IUhP9plEzDTayUVC', 'jU4YVDLdY8n9WFKw', 'hV86T7YzQOwBJqd5']) expect(officialPublisher({ host: 'services.arcgis.com', orgId })).toMatchObject({ official: true, strong: true });
  });
  it('accepts agencies whose own login names them', () => {
    for (const orgId of ['9yzEIJbAp0HzkDjg', 'PF9MJiaP5KT319Md', 'EHJIZRZ77WzgIElO']) expect(officialPublisher({ host: 'services.arcgis.com', orgId })).toMatchObject({ official: true, strong: true });
  });
  it('accepts agencies\' own map servers whose records lie where the agency is', () => {
    for (const host of ['maps.nwwsd.org', 'gis.dickinsongov.com', 'breccia.ccrfcd.org', 'svr.tigardmaps.com', 'gis.nixa.com:6443']) expect(officialPublisher({ host }).official, host).toBe(true);
    for (const host of ['webgis.jub.com', 'gis.isginc.com', 'hostingdata2.tighebond.com', 'sei.cloudsmartgis.com']) expect(officialPublisher({ host }).official, host).toBe(false);
  });
  it('keeps Puerto Rico\'s Spanish-named network', () => {
    const r = (title: string, service: string, geometry: 'line' | 'point', layer: string) => refineClass({ title, service, layer, noun: 'x', geometry })?.layer;
    expect(r('Línea Matriz', 'Agua Potable / AAA_v10', 'line', 'water')).toBe('water');
    expect(r('Línea de Gravedad', 'Alcantarillado / AAA_v10', 'line', 'sewer')).toBe('sewer');
    expect(r('Tubería de Bombeo', 'Alcantarillado / AAA_v10', 'line', 'sewer')).toBe('sewer');
    expect(r('Hidrante', 'Agua Potable / AAA_v10', 'point', 'water')).toBe('water');
  });
  it('lists no event schedule as a utility record', () => {
    expect(US_ROWS.filter((r) => /hydrant.part(y|ies)/i.test(`${r[1]} ${r[2]}`)).map((r) => r[2])).toEqual([]);
  });
  it('lists the towns confirmed on 2026-12-22 and nothing marked confidential, dead or rejected among their layers', () => {
    for (const orgId of ['a9LGnPEPU5rtxiwv', '8FCipc4uuUgyEpbK', 'vzUj67q7NblE3GC5', 'uKbDFv95bcJ3anCC']) expect(officialPublisher({ host: 'services.arcgis.com', orgId })).toMatchObject({ official: true, strong: true });
    expect(US_ROWS.filter((r) => /confidential|^dead line|rejected_poles/i.test(r[2])).map((r) => r[2])).toEqual([]);
  });
  it('still refuses consultants, and an account name that only resembles one', () => {
    for (const host of ['hostingdata2.tighebond.com', 'gis.services.eadsgroup.com', 'webgis.jub.com', 'gis.owwb.com']) expect(officialPublisher({ host, account: 'x' }).official).toBe(false);
    expect(officialPublisher({ host: 'utility.arcgis.com', account: 'tragisorg2' }).official).toBe(false);
  });
});
describe('who may be listed', () => {
  it('accepts public agencies and refuses firms, schools and unknown accounts', () => {
    for (const p of [{ host: 'maps.roundrocktexas.gov' }, { host: 'mapping.dublin.oh.us' }, { host: 'services.arcgis.com', orgName: 'City of Seattle ArcGIS Online' }, { host: 'x.arcgis.com', orgName: 'Tualatin Valley Water District' }]) expect(officialPublisher(p).official).toBe(true);
    for (const p of [{ host: 'services.arcgis.com', orgName: 'OHM Advisors' }, { host: 'services.arcgis.com', orgName: 'City Engineering Consultants LLC' }, { host: 'services.arcgis.com', orgName: 'Kansas State University' }, { host: 'services.arcgis.com' }]) expect(officialPublisher(p).official).toBe(false);
  });
  it('recognizes agencies that hide their organization name, and trusts an account name less', () => {
    const h = 'services.arcgis.com';
    expect(officialPublisher({ host: h, account: 'jtallant@wheatridge.gov_wheatridge' })).toMatchObject({ official: true, strong: true });
    expect(officialPublisher({ host: h, orgName: 'Boston Water and Sewer Commission' })).toMatchObject({ official: true, strong: true });
    expect(officialPublisher({ host: h, orgName: 'Corydon, Iowa' }).strong).toBe(true);
    expect(officialPublisher({ host: h, orgId: 'Oi9vFzXc8ZcONgM6' })).toMatchObject({ official: true, strong: true }); // City of Nome, name hidden
    expect(officialPublisher({ host: h, orgId: 'aaaaaaaaaaaaaaaa' }).official).toBe(false);
    expect(officialPublisher({ host: h, account: 'CityofKalona' })).toMatchObject({ official: true, strong: false });
    expect(decide({ publisher: { host: h, account: 'CityofKalona' }, terms: 'allowed', title: 'Water Main', service: 'x', hasAssetFields: true, records: 5 }).review).toBe('pending');
    for (const account of ['mbhood_IU', 'zce4207@rit.edu_RITArcGIS', 'dhoff_colliersgis', 'griechers1']) expect(officialPublisher({ host: h, account }).official).toBe(false);
  });
  it('leaves out folders an agency marks as not for the public', () => {
    for (const u of ['Private/Hydrants', 'ClosedData/DrainageLine', 'Engineering/Stormwater_Internal', 'Secure/Utilities', 'Consultant_Services/Sewer']) expect(NOT_FOR_PUBLIC.test(`https://x.org/arcgis/rest/services/${u}/MapServer/0`)).toBe(true);
    for (const u of ['Public/Sewer', 'Fire/Private_Hydrants', 'OpenData/Water']) expect(NOT_FOR_PUBLIC.test(`https://x.org/arcgis/rest/services/${u}/MapServer/0`)).toBe(false);
  });
  it('never lists who a utility\'s critical customers are, or the inside of a treatment plant', () => {
    for (const t of ['Critical Customers / Hospitals and Renal Disease Centers / Critical Service Lines', 'DEP Lead and Copper Customer Data', 'Critical Meters-GIS', 'Treatment Plant / Electrical Conduit']) expect(SENSITIVE.test(t), t).toBe(true);
    for (const t of ['Storm Detention Structure', 'Sewer Treatment Plant Outfalls', 'Critical Culverts', 'Meter / Shutoff', 'Customer Side Service Line', 'Hospital District Water Main']) expect(SENSITIVE.test(t), t).toBe(false);
    for (const u of ['AGO/AustinWaterNetwork', 'SpanishFork/SewerTreatmentPlantWebLayerViewer']) expect(NOT_FOR_PUBLIC.test(`https://x.org/arcgis/rest/services/${u}/MapServer/0`), u).toBe(true);
    for (const r of US_ROWS) { expect(NOT_FOR_PUBLIC.test(r[1]), r[1]).toBe(false); expect(SENSITIVE.test(r[2]), `${r[1]} ${r[2]}`).toBe(false); }
  });
  it('labels electric, gas, steam and lighting layers, keeping overhead apart from underground', () => {
    const r = (title: string, service: string, geometry: 'line' | 'point' = 'line', layer = 'electric') => refineClass({ title, service, layer, noun: 'x', geometry })?.noun ?? null;
    expect(r('Primary Underground', 'Electric_System')).toBe('Underground electric line');
    expect(r('OH Primary Conductor', 'Electric_System')).toBe('Overhead electric line');
    expect(r('Gas Mains', 'Utilities', 'line', 'gas')).toBe('Gas main');
    expect(r('Gas Service Lines', 'Utilities', 'line', 'gas')).toBe('Gas service line');
    expect(r('Street Lights', 'Public Works', 'point', 'pole')).toBe('Street light');
    expect(r('WAWSA Main Transmission', 'MCWRD Transmission')).toBeNull();
    expect(r('Transmission Lines Larger than 24', 'WaterUtilities')).toBe('Water main');
    expect(r('UNDERGROUND PRIMARY LINES', 'Utilities')).toBe('Underground electric line');
    expect(r('StreetLightBanners', 'StreetLightBanners', 'point', 'pole')).toBeNull();
    expect(TEST_HOST.test('geogimstest.houstontx.gov')).toBe(true);
    expect(TEST_HOST.test('gis.devineTX.gov')).toBe(false);
    expect(r('Primary/Secondary - Details at structures', 'Canals')).toBeNull();
    expect(r('Primary', 'Fiber Routes Government')).toBeNull();
    expect(r('PIPELINES_USGS_1986', 'Utilities - ELECTRIC_UTILITY')).toBeNull();
    expect(r('Primary_UnderGroundLines', 'Electric_Lines')).toBe('Underground electric line');
    expect(r('Steam Lines', 'Campus', 'line', 'utility')).toBe('Steam line');
    expect(r('Electric Vehicle Charging Lines', 'Transportation')).toBeNull();
    expect(r('Electric Service Area Lines', 'Electric')).toBeNull();
    expect(r('Gas Wells', 'Oil and Gas', 'line', 'gas')).toBeNull();
    expect(r('Sewer Main', 'Utilities Electric Gas Sewer', 'line', 'sewer')).toBe('x');
  });
  it('labels lift stations, cleanouts, outfalls, manholes, conduit and fiber', () => {
    const r = (title: string, service: string, geometry: 'line' | 'point' = 'point', layer = 'sewer') => { const x = refineClass({ title, service, layer, noun: 'x', geometry }); return x ? `${x.layer}: ${x.noun}` : null; };
    expect(r('Lift Station', 'Sanitary Sewer')).toBe('sewer: Sewer lift station');
    expect(r('Lift Stations', 'Potable Water Main', 'point', 'water')).toBe('sewer: Sewer lift station');
    expect(r('UG_Conductor', 'UG_Power_Fiber', 'line', 'telecom')).toBe('electric: Underground electric line');
    expect(r('Fiber Optic Poles', 'x', 'point', 'pole')).toBe('pole: Utility pole');
    expect(r('AT&T Conduit', 'Utilities', 'line', 'utility')).toBeNull();
    expect(r('Sewer Clean Outs', 'x')).toBe('sewer: Sewer cleanout');
    expect(r('Cleaned Sewer Lines', 'x', 'line')).toBeNull();
    expect(r('Storm Outfalls', 'x')).toBe('storm: Storm outfall');
    expect(r('Conduit', 'Storm_Drain_Conduit_view', 'line', 'utility')).toBe('storm: Storm sewer');
    expect(r('Signal Conduit', 'Traffic', 'line', 'electric')).toBe('electric: Electric conduit');
    expect(r('Traffic Fiber', 'Public Works', 'line', 'telecom')).toBe('telecom: Fiber route');
    expect(r('Zayo Fiber', 'Utilities', 'line', 'telecom')).toBeNull();
    expect(r('Fiber Availability', 'Broadband', 'line', 'telecom')).toBeNull();
    // A "Comments" field once made a sewer manhole a telecom one.
    expect(classifyLayer('Manhole', 'Sanitary Sewer System', 'point', ['MH_ID', 'COMMENTS'])).toEqual({ layer: 'sewer', noun: 'Sewer manhole' });
    expect(classifyLayer('Conduit', 'Storm Drain Conduit', 'line', ['ID'])?.layer).toBe('storm');
  });
  it('accepts utilities by their own name, not firms or schools', () => {
    const o = (orgName: string) => officialPublisher({ host: 'services.arcgis.com', orgName }).official;
    for (const n of ['Denver Water', 'Loudoun Water', 'Daphne Utilities', 'Kit Carson Electric', 'Bath Electric, Gas & Water Systems', 'City of Woburn Engineering', 'City of College Park', 'Bonneville Power Administration']) expect(o(n), n).toBe(true);
    for (const n of ['Pasadena City College - GIS', 'Esri Electric', 'Utility Solutions Testing', 'The Unity Water Foundation', 'Storm Water Pipe Solutions', 'Humboldt Waterkeeper', 'Ikeja Electric', 'City of Demo Solutions']) expect(o(n), n).toBe(false);
  });
  it('leaves out layers whose notes keep them inside the agency', () => {
    for (const t of ['This map service is intended for use by the Seattle ECI application only, and is not available for public use or for any application other than ECI',
      'Any further distribution of this data requires the permission of the Tuscaloosa Co. Tax Assessor.', 'For use by The Village of Cottage Grove staff or authorized contractors only', 'DISCLAIMER: NOT TO BE SHARED PUBLICLY',
      'for reference only, EWSA data do not publish beyond organization', 'Layer group for the City of Tolleson, with access restricted to applicable parties.', 'Water Utility Layers for Internal Web Viewer', 'This data is for in-house use only.',
      'Not for public dissemination', 'Restricted', 'RESTRICTED . City of Lakeland Fire Hydrants', 'Only authorized users may access this map service', "It is to be used solely by Walton County's Public Works Department", 'water mains in Westbrook for use in AxisGIS staff site.',
      'Sharing: Organization . Snyderville basin sewer pipes.', 'This service and its data is not authorized for use outside of the External ValleyViewer application.', 'Single feature layer designed for public works staff to edit', "Map service for Ann Arbor's internal MapAnnArbor application",
      'Recipients shall not distribute such data to other potential users, but will refer other potential users to the Town', 'Data are not to be copied, reproduced or used in any form by persons other than recipients.',
      'For City of Fargo Use Only', 'GHID use only', 'For official City use only.', 'This data contains infrastructure information. It is for internal purposes only and is not meant for distribution outside of the NHDES.',
      'INTERNAL USE ONLY', 'Municipal sewer data exported for PWD internal uses', 'This map was created for use by Cleveland Fire Department personnel', 'The user agrees that he/she will protect the security of the data in accordance with the intent of Sec. 1435 of the Bioterrorism Act.'])
      expect(termsOf(t).state, t).toBe('restricted');
  });
  it('reads a warranty notice or a statement of purpose as what it is', () => {
    for (const t of ['These map products and all underlying data were developed for use by the City of Chula Vista for its internal purposes only, and were not designed or intended for general use by members of the public. The City makes no representation as to its accuracy.',
      'The City uses GIS data in support of its internal business functions and public services.', 'developed for general mapping, planning and/or other purposes for internal use by Skamania County. External use is generally permitted.',
      'The information within this data set is maintained for the internal use of the City of Wilmington. Users are advised that their use of this information is at their own risk.', 'Used in Internal Viewing app and Public Viewing app and Public Dashboard',
      'These data serve as a visual reference for internal planning and communications with vendors/contractors. This view may be shared publicly.', 'The data was compiled for the internal use and benefit of the Jacksonville Wastewater Utility and the public agencies it serves.',
      'This data is maintained by the City of Battle Ground Public Works Department for internal planning and operations purposes.', 'Access is not restricted.', 'Restricted Use Areas are shown elsewhere.'])
      expect(termsOf(t).state, t).not.toBe('restricted');
  });
  it('respects terms that forbid, limit or require permission for use', () => {
    for (const t of ['For internal use only', 'Not for commercial use', 'May not be redistributed', 'Requires prior written consent of the City', 'CC BY-NC 4.0', 'No one is permitted to sell, trade, or make a profit from this information', 'Data may not be resold']) expect(termsOf(t).state).toBe('restricted');
    expect(termsOf('This data is provided <b>as is</b> for general reference.').state).toBe('allowed');
    expect(termsOf('City of Waco', null, '').state).toBe('not_stated');
  });
  it('approves only official layers with stated terms, asset fields and records', () => {
    const ok = { publisher: { host: 'gis.x.gov' }, terms: 'allowed' as const, title: 'Water Main', service: 'Utilities', hasAssetFields: true, records: 10 };
    expect(decide(ok).review).toBe('approved');
    expect(decide({ ...ok, terms: 'not_stated' }).review).toBe('pending');
    expect(decide({ ...ok, terms: 'restricted' }).review).toBeNull();
    expect(decide({ ...ok, publisher: { host: 'services.arcgis.com' } }).review).toBeNull();
    expect(decide({ ...ok, title: 'Water Main OLD' }).review).toBeNull();
    expect(decide({ ...ok, title: 'Storm Sewer Channel' }).review).toBeNull();
    expect(decide({ ...ok, records: 0 }).review).toBeNull();
  });
});

describe('what a layer is', () => {
  const l = (title: string, service: string, layer: string, noun: string, geometry: 'line' | 'point' = 'line') => refineClass({ title, service, layer, noun, geometry });
  it('corrects classes its name contradicts (found in the nationwide scan)', () => {
    expect(l('ss Manholes', 'SanitarySewer_TroyVersion', 'storm', 'Storm inlet', 'point')).toEqual({ layer: 'sewer', noun: 'Sewer manhole' });
    expect(l('Service_Valves', 'GF Water Distribution View', 'water', 'Fire hydrant', 'point')).toEqual({ layer: 'water', noun: 'Water valve' });
    expect(l('Sewer Pump Stations', 'Sewer Pump Stations', 'sewer', 'Sewer manhole', 'point')).toEqual({ layer: 'sewer', noun: 'Sewer lift station' });
    expect(l('SMCStormSewerLines', 'x', 'sewer', 'Sewer main')).toEqual({ layer: 'storm', noun: 'Storm sewer' });
    expect(l('Water Service Pipe', 'OP_Utilities', 'water', 'Water main')?.noun).toBe('Water service line (lateral)');
  });
  it('keeps mains and drops work logs, trails and unexplained layers', () => {
    expect(l('sdGravityMain', 'StormDrain', 'storm', 'Storm sewer')).toEqual({ layer: 'storm', noun: 'Storm sewer' });
    expect(l('Gravity Main', 'Sanitary Sewer View', 'sewer', 'Sewer main')).toEqual({ layer: 'sewer', noun: 'Sewer main' });
    expect(l('ss Spot Repair', 'SanitarySewer', 'sewer', 'Sewer main')).toBeNull();
    expect(l('CatchBasin_Cleaning_CurrentYear', 'EagleRiver', 'storm', 'Storm inlet', 'point')).toBeNull();
    expect(l('Water_Trails_Input_Line', 'Water Trails', 'water', 'Water main')).toBeNull();
    expect(l('Storm Pipe Direction Arrows', 'x', 'storm', 'Storm sewer')).toBeNull();
    expect(l('UTIL_OPENCHANNEL_L', 'x', 'storm', 'Storm sewer')).toBeNull();
    expect(l('LiDAR Contours - 1ft', 'sewer', 'sewer', 'Sewer main')).toBeNull();
    expect(l('SimiMajor', 'Water Lines', 'water', 'Water main')).toBeNull();
    expect(l('House/Building Wastewater', 'x', 'sewer', 'Sewer main')?.noun).toBe('Sewer service lateral');
    expect(l('Layer 1', 'Assets', 'water', 'Water main')).toBeNull();
  });
  it('keeps one copy of a network, and both neighbours', () => {
    const d = (o: Partial<Dup>): Dup => ({ title: 'Water Main', owner: 'City A', host: 'a', layer: 'water', noun: 'Water main', geometry: 'line', n: 1000, extent: [-97, 30, -96.9, 30.1], review: 'pending', ...o });
    expect(dropCopies([d({}), d({ review: 'approved', n: 990 })])).toEqual([d({ review: 'approved', n: 990 })]);
    expect(dropCopies([d({}), d({ owner: 'City B', host: 'b', n: 700 })])).toHaveLength(2);
    expect(dropCopies([d({}), d({ n: 300, title: 'Transmission Main' })])).toHaveLength(2); // a separate part of the network
    expect(dropCopies([d({ n: 300 }), d({})])).toEqual([d({})]); // a subset of the same network
    expect(dropCopies([d({}), d({ owner: 'County', host: 'c', n: 960 })])).toHaveLength(1); // the county's copy
    expect(dropCopies([d({ n: 990 })], undefined, undefined, [d({})])).toEqual([d({})]); // what is listed already stays
    expect(dropCopies([d({ n: 6893 })], undefined, undefined, [d({ n: 29 })])).toHaveLength(2); // but never keeps a far fuller one out
  });
});

describe('nationwide list', () => {
  it('holds only valid public https layers in the US, each once', () => {
    expect(US_ROWS.length).toBeGreaterThan(1000);
    expect(new Set(US_ROWS.map((r) => r[0])).size).toBe(US_ROWS.length);
    for (const r of US_ROWS) {
      const u = parsePublicLayer(r[1]).toString();
      expect(r[0]).toBe(listedId(u, r[0], layerIdFor(u))); // the id the tile endpoint computes
      expect(statesIn(r[8]).length).toBeGreaterThan(0);
      for (const i of [r[3], r[4], r[6], r[12], r[13]]) expect(US_TEXT[i]).toBeTypeOf('string');
      expect(NOT_FOR_PUBLIC.test(r[1])).toBe(false);
      for (const i of [r[4], r[12], r[13]]) expect(US_TEXT[i]).not.toMatch(/\w@\w/); // agencies, never staff emails
      if (r[10] === 'a') expect(US_TEXT[r[13]]).not.toBe(''); // approved always names the publisher's terms
    }
  });
  const row = (id: string, w: number): UsRow => [id, `https://gis.x.gov/arcgis/rest/services/${id}/MapServer/0`, 'Water Main', 0, 0, 'water', 0, 'l', [w, 40, w + 0.1, 40.1], 5, 'a', 0, 0, 0];
  it('asks only nearby publishers, drops those with no records here, keeps those that fail to answer', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (u: string) => { asked.push(String(u)); if (String(u).includes('/slow/')) throw new Error('down'); return Response.json({ count: String(u).includes('/empty/') ? 0 : 7 }); });
    const got = await usLayersFor([-100, 40, -99.8, 40.2], [row('here', -99.95), row('empty', -99.95), row('slow', -99.95), row('far', -80)]);
    expect(got.map((l) => [l.id, l.countInCell])).toEqual([['here', 7], ['slow', 0]]);
    expect(asked.some((u) => u.includes('/far/'))).toBe(false);
  });
  it('shares the per-area limit between utilities', () => {
    const l = (id: string, layer: string) => ({ id, layer, geometry: 'line' }) as DiscoveredLayer;
    expect(balanced([l('w1', 'water'), l('w2', 'water'), l('w3', 'water'), l('s1', 'storm')], 3).map((x) => x.id)).toEqual(['s1', 'w1', 'w2']);
  });
});

describe('cities inside a registry source’s box', () => {
  it('keeps their own layers, and drops only the registry agency’s copies', () => {
    const meadows = [-95.6, 29.6, -95.4, 29.8] as [number, number, number, number];
    expect(officialOwns(meadows, { layer: 'storm', noun: 'Storm sewer', owner: 'City of Meadows Place, Texas' })).toBe(false);
    expect(officialOwns(meadows, { layer: 'sewer', noun: 'Sewer main', owner: 'City of Stafford' })).toBe(false);
    expect(officialOwns(meadows, { layer: 'storm', noun: 'Storm sewer', owner: 'Houston Public Works Department - AGO' })).toBe(true);
    // A federal or state source that shares a state's name never hides that state's cities.
    expect(officialOwns([-122.4, 47.8, -122.2, 48], { layer: 'water', noun: 'Water main', owner: 'City of Everett, Washington' })).toBe(false);
    expect(officialOwns([-123.2, 44.8, -123, 45], { layer: 'storm', noun: 'Storm sewer', owner: 'City of Salem, Oregon' })).toBe(false);
    expect(officialOwns([-77.6, 35.4, -77.2, 35.8], { layer: 'sewer', noun: 'Sewer main', owner: 'Greenville, North Carolina' })).toBe(false);
    expect(officialOwns([-97.8, 30.2, -97.6, 30.4], { layer: 'storm', noun: 'Storm sewer', owner: 'Houston Public Works Department - AGO' })).toBe(false);
  });
  it('hides only the kinds that source shows: Houston\'s valves, laterals, ditches and outfalls come from the list', () => {
    const houston = [-95.4, 29.7, -95.2, 29.9] as [number, number, number, number], own = (layer: DiscoveredLayer['layer'], noun: string) => officialOwns(houston, { layer, noun, owner: 'City of Houston, Texas' });
    for (const [layer, noun] of [['water', 'Water main'], ['water', 'Fire hydrant'], ['sewer', 'Sewer main'], ['sewer', 'Sewer manhole'], ['storm', 'Storm sewer'], ['storm', 'Storm inlet'], ['storm', 'Storm manhole']] as const) expect([noun, own(layer, noun)]).toEqual([noun, true]);
    for (const [layer, noun] of [['water', 'Water valve'], ['water', 'Water service line (lateral)'], ['sewer', 'Sewer service lateral'], ['sewer', 'Sewer cleanout'], ['storm', 'Open drainage channel'], ['storm', 'Storm outfall']] as const) expect([noun, own(layer, noun)]).toEqual([noun, false]);
  });
});

it('streams, highway bridges and model results are not utilities, but places named Bridge or Cambridge are', () => {
  for (const n of ['Hydrographic Line Feature Periodicity BLM OR Water', 'National Wetlands Inventory Lines', 'Water Quality Classifications (Line)', 'Structure Type Bridges and Culverts', 'Model Pipe Results', 'Storm Drain Trace CP']) expect([n, notAsset(n)]).toEqual([n, true]);
  for (const n of ['Cambridge Water Mains', 'Bainbridge Island Storm Pipes', 'Bridge City Sewer Lines', 'Designed Storm Sewer', 'Water Main Design Bridge Street']) expect([n, notAsset(n)]).toEqual([n, false]);
});

describe('lead and copper service line inventories', () => {
  const fields = ['OBJECTID', 'accountid', 'address', 'utilmaterial', 'everlead', 'custmaterial', 'leadconnector'];
  it('are water service records, known by name, service title or the rule\'s own columns', () => {
    const inv = { layer: 'water', noun: 'Water service line (inventory record)' };
    expect(classifyLayer('ServiceLine_Update_112525', 'x', 'point', fields)).toEqual(inv);
    expect(classifyLayer('Layer 0', 'LCRR_gdb', 'point')).toEqual(inv);
    expect(classifyLayer('Lead Service Line Inventory', 'x', 'point')).toEqual(inv);
    // A bare "service line" is not enough: electric and gas have service lines too.
    expect(classifyLayer('Service Lines', 'Electric', 'line', ['OBJECTID', 'VOLTAGE'])?.layer).toBe('electric');
  });
  it('keep their dated names as the current inventory; every other mark of a copy still drops a layer', () => {
    const base = { publisher: { host: 'services1.arcgis.com', orgId: 'RCeKzom3YjVSzLle' }, terms: 'not_stated' as const, hasAssetFields: true, records: 59855 };
    expect(decide({ ...base, title: 'ServiceLine_Update_112525', service: 'LCRR_gdb' }).review).toBe('pending');
    expect(decide({ ...base, title: 'ServiceLine_old', service: 'LCRR_gdb' }).review).toBeNull();
    expect(decide({ ...base, title: 'WaterMain_20240101', service: 'Water' })).toMatchObject({ review: 'pending', dated: true });
  });
});

it('the tile code accepts every kind of layer the catalog offers', () => {
  expect([...new Set(US_ROWS.map((r) => r[5]))].filter((k) => !DISCOVERED_KINDS.has(k))).toEqual([]);
});

describe('decisions read by hand (2026-12-23)', () => {
  const byId = new Map(US_ROWS.map((r) => [r[0] as string, r])), now = (id: string) => (MOVED[id] ? layerIdFor(MOVED[id]) : id);
  const pairs = COPIES.flatMap(([, p]) => p.split(' ').map((x) => x.split('>'))), out = [...pairs.map(([o]) => o), ...NOT_LISTED.flatMap(([, ids]) => ids.split(' '))];
  it('names every layer by its full id: the build compares whole ids, so a shortened one decides nothing', () => {
    const ids = [...pairs.flat(), ...out, ...Object.values(LABEL).flatMap((l) => l.split(' ')), ...Object.keys(COUNTED), ...Object.keys(MOVED)];
    expect(ids.filter((id) => !/^d-[0-9a-f]{12}$/.test(id))).toEqual([]);
  });
  it('takes out every copy and keeps the layer it was a copy of', () => {
    expect(out.filter((id) => byId.has(id))).toEqual([]);
    expect(pairs.filter(([, kept]) => !byId.has(now(kept)))).toEqual([]);
    expect(new Set(out).size).toBe(out.length);
  });
  it('shows the label, the count and the address that were decided', () => {
    for (const [noun, ids] of Object.entries(LABEL)) for (const id of ids.split(' ')) { const r = byId.get(now(id)); expect([id, r && US_TEXT[r[6]], r?.[5]]).toEqual([id, noun, layerOf(noun)]); }
    for (const [id, n] of Object.entries(COUNTED)) expect([id, byId.get(now(id))?.[9]]).toEqual([id, n]);
    for (const [id, url] of Object.entries(MOVED)) { expect(byId.has(id)).toBe(false); expect(byId.get(now(id))?.[1]).toBe(url); }
  });
  it('lists no records twice under two labels, except pairs whose records were compared', () => {
    const list = US_ROWS.map((r) => ({ id: r[0], title: r[2], owner: US_TEXT[r[4]], host: new URL(r[1]).hostname, layer: r[5] as string, noun: US_TEXT[r[6]], geometry: (r[7] === 'l' ? 'line' : 'point') as Dup['geometry'], extent: r[8] as Dup['extent'], n: r[9], review: 'pending' as const }));
    const compared = new Set([...DIFFERENT.split(' '), ...NOT_COMPARED.split(' ')].flatMap((p) => [p, p.split('|').reverse().join('|')]));
    expect(sameRecordsSuspects(list).map(([a, b]) => `${a.id}|${b.id}`).filter((k) => !compared.has(k))).toEqual([]);
  });
  it('asks no layer for the same records through two addresses of one service', () => {
    const seen = new Map<string, string>(), twice: string[] = [];
    for (const r of US_ROWS) { const k = `${r[1].toLowerCase().replace(/\/(map|feature)server\//, '/')} ${whereOf(r[1], r[0])}`; if (seen.has(k)) twice.push(`${seen.get(k)} ${r[0]}`); seen.set(k, r[0]); }
    expect(twice).toEqual([]);
  });
});
