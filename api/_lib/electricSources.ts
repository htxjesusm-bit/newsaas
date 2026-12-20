/**
 * Electric distribution lines published by the power companies themselves. State regulators have many of them publish
 * a street-level "hosting capacity" map (where solar, batteries and chargers can connect); the lines on those maps are
 * the company's own primary circuits. Each layer was opened from the company's public map and a real street tile was
 * loaded (2026-12-17).
 *
 * Left out: companies that publish only areas or grid squares, not lines (Xcel, BGE, DTE, Ameren, Duke, AES Ohio,
 * Pacific Power, Idaho Power), and maps whose line service needs a sign-in or permission (ComEd, AEP, some Avangrid).
 */
import type { BBox, RefLayer, RefSource } from './gisRegistry.js';

type Attrs = Record<string, unknown>;
const s = (v: unknown) => { const t = v === null || v === undefined ? '' : String(v).trim(); return /^(|unknown|null|none|n\/a|0)$/i.test(t) ? undefined : t; };
const join = (...p: (string | undefined | false)[]) => p.filter(Boolean).join(' ');
const agol = (n: string, org: string, service: string, layer: number) => `https://services${n}.arcgis.com/${org}/arcgis/rest/services/${service}/FeatureServer/${layer}`;
const eversource = (state: string) => `https://epochprodgasdist.eversource.com/wamgasgis/rest/services/DG_Hosting_Final/DG_Hosting_${state}_Final/MapServer/0`;
const ngrid = (service: string, layer: number) => `https://systemdataportal.nationalgrid.com/arcgis/rest/services/${service}/MapServer/${layer}`;

/** Volts or kilovolts, as the company wrote them, in kV. */
const kv = (v: unknown): string | undefined => { const n = Number(String(v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) && n > 0 ? `${Math.round((n >= 1000 ? n / 1000 : n) * 100) / 100} kV` : undefined; };

interface Line {
  id: string; title: string; url: string; box: BBox;
  circuit?: string; volt?: string; substation?: string;
  /** Other columns shown: [source field, label]. */
  more?: [string, string][];
  /** Placement only where the company's own record says so. */
  place?: (a: Attrs) => 'Overhead' | 'Underground' | undefined;
  noun?: string;
  ask?: string[];
}
const layer = (l: Line): RefLayer => ({
  id: l.id, title: l.title, layer: 'electric', noun: l.noun ?? 'Electric distribution line', geometry: 'line', adapter: 'arcgis', url: l.url, tileZoom: 16, minZoom: 15.5, coverage: l.box,
  fields: [...(l.place ? [['__place', 'Placement'] as [string, string]] : []), ...(l.circuit ? [[l.circuit, 'Circuit'] as [string, string]] : []), ...(l.volt ? [[l.volt, 'Voltage (as published)'] as [string, string]] : []), ...(l.substation ? [[l.substation, 'Substation'] as [string, string]] : []), ...(l.more ?? [])],
  noStore: true, ask: l.ask,
  derive: l.place ? (a) => ({ __place: l.place!(a) }) : undefined,
  describe: (a) => ({ name: join('Electric line', l.circuit && s(a[l.circuit])), label: join(l.volt && kv(a[l.volt]), l.place?.(a)?.toLowerCase(), 'electric line') }),
});

interface Company { id: string; provider: string; homepage: string; area: string; updated: string; note?: string; lines: Line[] }
const source = (c: Company): RefSource => ({
  id: c.id, provider: c.provider, name: `${c.provider} electric distribution lines`, homepage: c.homepage, class: 'regional_dataset', confidence: 'estimated',
  contents: 'Primary electric distribution circuits from the company’s own public capacity map.', coverageLabel: c.area, geometry: 'Lines',
  license: 'Published by the company for public use on its capacity map; no license text is stated.', attribution: c.provider, updated: c.updated, crs: 'Served in WGS 84',
  accuracy: 'Planning map. The company does not guarantee positions.',
  limitations: c.note ?? 'Most records do not say whether the line is overhead or underground. No depths, and no service wires to buildings.',
  access: 'Public ArcGIS service; no key.', layers: c.lines.map(layer),
});

const CA_N: BBox = [-124.5, 34.4, -118.3, 41.45], CA_S: BBox = [-120.7, 33.35, -114.3, 38.35], NY: BBox = [-79.8, 41.95, -73.2, 45.05], NYSEG: BBox = [-79.8, 41.1, -73.2, 45.05];
const MA: BBox = [-73.55, 41.2, -69.9, 43.1], RI: BBox = [-71.9, 41.1, -71.1, 42.05], ME: BBox = [-71.1, 42.95, -68.6, 45.75];
const PHI: BBox[] = [[-77.5, 38.6, -76.65, 39.3], [-76.5, 37.9, -75, 39.9], [-75.6, 38.9, -74.05, 39.95]];
const ohug = (f: string) => (a: Attrs) => { const t = String(a[f] ?? ''); return /overhead|\bOH\b/i.test(t) ? 'Overhead' as const : /cable|underground|\bUG\b/i.test(t) ? 'Underground' as const : undefined; };

export const ELECTRIC_SOURCES: RefSource[] = [
  { id: 'pge-lines', provider: 'Pacific Gas and Electric', homepage: 'https://grip.pge.com/', area: 'Northern and central California', updated: 'Monthly',
    lines: [{ id: 'pge-line', title: 'PG&E distribution lines', url: agol('2', 'mJaJSax0KPHoCNB6', 'LGP_API', 0), box: CA_N, circuit: 'FeederName', volt: 'voltage_kv', more: [['phase_cnt', 'Phases'], ['Division', 'Division']] }] },
  { id: 'sce-lines', provider: 'Southern California Edison', homepage: 'https://drpep.sce.com/', area: 'Southern and eastern California', updated: 'As posted by the company',
    lines: [{ id: 'sce-3ph', title: 'SCE distribution lines (3-phase)', url: agol('5', 'z6hI6KRjKHvhNO0r', 'ICA_Layer', 2), box: CA_S, circuit: 'circuit_name', volt: 'circuit_voltage', substation: 'substation_name', more: [['phase', 'Phases']] },
      { id: 'sce-1ph', title: 'SCE distribution lines (1 and 2-phase)', url: agol('5', 'z6hI6KRjKHvhNO0r', 'ICA_Layer', 3), box: CA_S, circuit: 'circuit_name', volt: 'circuit_voltage', substation: 'substation_name', more: [['phase', 'Phases']] }] },
  { id: 'ngrid-ny', provider: 'National Grid (New York)', homepage: 'https://systemdataportal.nationalgrid.com/NY/', area: 'Upstate New York', updated: 'Yearly, with monthly updates',
    lines: [{ id: 'ngny-3ph', title: 'National Grid NY lines (3-phase)', url: ngrid('NYSDP/Hosting_Capacity_Data', 2), box: NY, circuit: 'feeder_cdf', volt: 'primary_voltage' }, { id: 'ngny-1ph', title: 'National Grid NY lines (1 and 2-phase)', url: ngrid('NYSDP/Hosting_Capacity_Data', 3), box: NY, circuit: 'Master_CDF', volt: 'feeder_voltage', substation: 'substation_bank_name' }] },
  { id: 'ngrid-ma', provider: 'National Grid (Massachusetts)', homepage: 'https://systemdataportal.nationalgrid.com/MA/', area: 'National Grid’s towns in Massachusetts', updated: 'Yearly, with monthly updates',
    lines: [{ id: 'ngma-3ph', title: 'National Grid MA lines (3-phase)', url: ngrid('MASDP/Nodal_Hosting_Capacity_MA', 2), box: MA, circuit: 'feeder_cdf', volt: 'primary_voltage' }, { id: 'ngma-1ph', title: 'National Grid MA lines (1 and 2-phase)', url: ngrid('MASDP/Nodal_Hosting_Capacity_MA', 3), box: MA, circuit: 'Master_CDF' }] },
  { id: 'eversource', provider: 'Eversource', homepage: 'https://www.eversource.com/', area: 'Connecticut, Massachusetts and New Hampshire', updated: 'About monthly', note: 'Records do not say whether the line is overhead or underground. No depths or service wires.',
    lines: ([['CT', [-73.75, 40.95, -71.75, 42.1]], ['WMA', [-73.5, 41.95, -71.3, 42.8]], ['EMA', [-71.75, 41.2, -69.9, 42.75]], ['NH', [-72.6, 42.65, -70.65, 45.35]]] as [string, BBox][]).map(([st, box]) => ({ id: `eversource-${st.toLowerCase()}`, title: `Eversource lines (${{ CT: 'Connecticut', WMA: 'western Massachusetts', EMA: 'eastern Massachusetts', NH: 'New Hampshire' }[st]})`, url: eversource(st), box, circuit: { WMA: 'CIRCUIT_NAME', EMA: 'NSTAR_CIRCUITID' }[st] ?? 'CIRCUITID', volt: 'SECTION_OPERATING_VOLTAGE', substation: 'DIST_SUB_NAME',
      // Their DATE_UPDATED column makes the Massachusetts servers answer nothing at all.
      ask: [...(st === 'WMA' ? ['ID', 'CIRCUIT_NAME'] : st === 'EMA' ? ['TAG', 'NSTAR_CIRCUITID'] : ['OBJECTID', 'CIRCUITID']), 'SECTION_OPERATING_VOLTAGE', 'DIST_SUB_NAME'] })) },
  { id: 'nyseg-rge', provider: 'NYSEG and RG&E', homepage: 'https://www.nyseg.com/', area: 'Central, western and southern New York', updated: '2022',
    lines: [{ id: 'nyseg-3ph', title: 'NYSEG and RG&E lines (3-phase)', url: agol('', 'c0HK6TaWF3mGiNhc', 'NY_Nodal_HC_HFS', 0), box: NYSEG, circuit: 'circuit_1', volt: 'VOLTAGE' }, { id: 'nyseg-1ph', title: 'NYSEG and RG&E lines (1 and 2-phase)', url: agol('', 'c0HK6TaWF3mGiNhc', 'NY_Nodal_HC_Sup_HFS', 2), box: NYSEG, circuit: 'circuit_1', volt: 'VOLTAGE' },
      { id: 'nyseg-other', title: 'NYSEG and RG&E lines (capacity not studied)', url: agol('', 'c0HK6TaWF3mGiNhc', 'NY_Nodal_HC_Sup_HFS', 3), box: NYSEG, circuit: 'CIRCUIT' }] },
  { id: 'cenhud', provider: 'Central Hudson', homepage: 'https://www.cenhud.com/', area: 'Mid-Hudson Valley, New York', updated: 'As posted by the company',
    lines: [{ id: 'cenhud-line', title: 'Central Hudson lines', url: agol('1', 'CEN9MBRF2dIzEmKF', 'Hosting_Capacity_Stage3', 0), box: [-74.65, 41.3, -73.45, 42.6], circuit: 'Feeder', volt: 'Voltage_kV', substation: 'Substation', more: [['Phases', 'Phases']] }] },
  { id: 'cmp', provider: 'Central Maine Power', homepage: 'https://www.cmpco.com/', area: 'Central and southern Maine', updated: 'Yearly', note: 'Overhead or underground comes from the company’s own circuit model. No depths or service wires.',
    lines: [{ id: 'cmp-3ph', title: 'Central Maine Power lines (3-phase)', url: agol('', 'c0HK6TaWF3mGiNhc', 'CMP_HC_EV', 0), box: ME, circuit: 'Circuit', volt: 'Operating_Voltage', place: ohug('FolderPath') }, { id: 'cmp-1ph', title: 'Central Maine Power lines (1 and 2-phase)', url: agol('', 'c0HK6TaWF3mGiNhc', 'CMP_HC_EV', 1), box: ME, circuit: 'Circuit', volt: 'Operating_Voltage', place: ohug('FolderPath') }] },
  { id: 'ri-energy', provider: 'Rhode Island Energy', homepage: 'https://www.rienergy.com/', area: 'Rhode Island', updated: 'Yearly',
    lines: [{ id: 'rie-3ph', title: 'Rhode Island Energy lines (3-phase)', url: agol('', 'NTSXKyJwdnK9ffCb', 'RI_Hosting_Capacity_2025', 0), box: RI, circuit: 'Network_ID', volt: 'Voltage', substation: 'Substation' }, { id: 'rie-1ph', title: 'Rhode Island Energy lines (1 and 2-phase)', url: agol('', 'NTSXKyJwdnK9ffCb', 'RI_Hosting_Capacity_2025', 4), box: RI, circuit: 'Network_ID', volt: 'Voltage', substation: 'Substation' }] },
  { id: 'avista', provider: 'Avista', homepage: 'https://www.myavista.com/', area: 'Eastern Washington and northern Idaho', updated: 'As posted by the company',
    lines: [{ id: 'avista-line', title: 'Avista lines', url: agol('3', 'WlYQgAChrqj0tuQi', 'DER_Hosting_Capacity_PRD', 0), box: [-119.45, 45.45, -115.25, 49.05] }] },
  { id: 'liberty-nh', provider: 'Liberty Utilities (New Hampshire)', homepage: 'https://new-hampshire.libertyutilities.com/', area: 'Salem, Lebanon and other Liberty towns in New Hampshire', updated: '2024',
    lines: [{ id: 'liberty-3ph', title: 'Liberty lines (3-phase)', url: agol('5', 'YAfU4W3mlwAI585a', 'Three_Phase_HCA_Sections_2024', 1), box: [-72.5, 42.65, -71.05, 44.3], circuit: 'HCA_Update_2024_csv_FeederID' }, { id: 'liberty-1ph', title: 'Liberty lines (1 and 2-phase)', url: agol('5', 'YAfU4W3mlwAI585a', 'Single_and_Dual_Phase_HCA_Sections_101823', 1), box: [-72.5, 42.65, -71.05, 44.3], circuit: 'Sheet1__FeederID' }] },
  { id: 'smeco', provider: 'Southern Maryland Electric Cooperative', homepage: 'https://www.smeco.coop/', area: 'Southern Maryland', updated: '2021',
    lines: [{ id: 'smeco-line', title: 'SMECO lines', url: agol('3', 'x1bcT7boxsEGsJym', 'SMECO_CIRCUITS', 0), box: [-77.3, 38, -76.28, 38.8], circuit: 'FeederId', substation: 'SubId' }] },
  { id: 'phi', provider: 'Pepco, Delmarva Power and Atlantic City Electric', homepage: 'https://www.pepco.com/', area: 'Washington DC, Maryland suburbs, Delaware, the Delmarva Peninsula and southern New Jersey', updated: 'Monthly', note: 'Main circuits do not say whether they are overhead or underground. In downtown Washington the low-voltage network and its service cables are included and are underground. No depths.',
    lines: [...(['Pepco', 'Delmarva Power', 'Atlantic City Electric'].flatMap((co, i) => [['3-phase', i * 2], ['1 and 2-phase', i * 2 + 1]].map(([ph, n]): Line => ({ id: `phi-${n}`, title: `${co} lines (${ph})`, url: agol('3', 'agWTKEK7X5K1Bx7o', 'PHI_Hosting_Capacity10_2_2026', Number(n)), box: PHI[i], circuit: 'FeederID', volt: 'Voltage', substation: 'Substation' })))),
      { id: 'pepco-net', title: 'Pepco underground network (Washington DC)', noun: 'Underground electric cable', url: agol('3', 'agWTKEK7X5K1Bx7o', 'DC_UG_Secondary_Network', 1), box: [-77.15, 38.75, -76.85, 39.05], circuit: 'FEEDERID', place: () => 'Underground', more: [['LABELTEXTDESIGN', 'Cable'], ['INSTALLATIONDATE', 'Installed']] },
      { id: 'pepco-svc', title: 'Pepco underground service cables (Washington DC)', noun: 'Underground electric service cable', url: agol('3', 'agWTKEK7X5K1Bx7o', 'DC_UG_Secondary_Network', 0), box: [-77.15, 38.75, -76.85, 39.05], circuit: 'FEEDERID', place: () => 'Underground', more: [['LABELTEXTDESIGN', 'Cable'], ['INSTALLATIONDATE', 'Installed']] }] },
  { id: 'dominion', provider: 'Dominion Energy Virginia', homepage: 'https://www.dominionenergy.com/', area: 'Dominion’s area in Virginia and northeastern North Carolina', updated: 'As posted by the company', note: '3-phase main lines only, without circuit names. Records do not say whether the line is overhead or underground. No depths or service wires.',
    lines: [{ id: 'dominion-line', title: 'Dominion lines (3-phase)', url: agol('', 'DmE6Z8jKWf8lv84J', 'Primary_Hosting_Capacity_Available_EB', 6), box: [-80.35, 35.5, -75.4, 39.35], volt: 'OPERATINGVOLTAGE' }] },
  // Added 2026-12-20, each from the company's own account.
  { id: 'luma', provider: 'LUMA Energy', homepage: 'https://lumapr.com/', area: 'Puerto Rico, with Vieques and Culebra', updated: 'Monthly',
    lines: [{ id: 'luma-line', title: 'LUMA distribution circuits (Puerto Rico)', url: agol('3', '0n3sEGhALDkUSwc5', 'Feeder_Level_Dic26', 64), box: [-67.3, 17.9, -65.2, 18.55], circuit: 'CircuitID', volt: 'Primary_Voltage', substation: 'SubsName' }] },
  { id: 'naperville-electric', provider: 'City of Naperville', homepage: 'https://www.naperville.il.us/', area: 'Naperville, Illinois', updated: 'As posted by the city',
    lines: [{ id: 'nap-primary', title: 'Naperville primary lines', url: agol('1', 'rXJ6QApc2sOtl1Pd', 'HostingCapacity', 3), box: [-88.24, 41.66, -88.08, 41.83] }, { id: 'nap-secondary', title: 'Naperville secondary lines', noun: 'Electric secondary line', url: agol('1', 'rXJ6QApc2sOtl1Pd', 'HostingCapacity', 2), box: [-88.24, 41.66, -88.08, 41.83] }] },
  { id: 'unitil', provider: 'Unitil', homepage: 'https://unitil.com/', area: 'Concord and the seacoast in New Hampshire; Fitchburg, Massachusetts', updated: 'As posted by the company',
    lines: [{ id: 'unitil-nh', title: 'Unitil lines (New Hampshire)', url: agol('7', 'TlTHaqj12dc3XKZt', 'NH_Hosting_Capacity', 0), box: [-71.82, 42.78, -70.76, 43.45], circuit: 'Circuit', volt: 'VoltageAtSubstation', substation: 'Substation' },
      { id: 'unitil-ma', title: 'Unitil lines (Massachusetts)', url: agol('7', 'TlTHaqj12dc3XKZt', 'MA_HostingCapacity', 0), box: [-71.91, 42.51, -71.63, 42.73], circuit: 'Circuit', volt: 'VoltageAtSubstation', substation: 'Substation' }] },
  { id: 'vec', provider: 'Vermont Electric Cooperative', homepage: 'https://vermontelectric.coop/', area: 'Northern Vermont', updated: 'As posted by the cooperative',
    lines: [{ id: 'vec-span', title: 'Vermont Electric Co-op lines', url: agol('6', 'xcyrEMQ4nxKC9P7Y', 'DG_Hosting_Capacity', 10), box: [-73.4, 44.1, -71.45, 45.03], circuit: 'gs_feeder_number', substation: 'gs_substation', more: [['gs_phase', 'Phases']] }] },
  { id: 'gmp', provider: 'Green Mountain Power', homepage: 'https://greenmountainpower.com/maps/', area: 'Most of Vermont', updated: 'As posted by the company',
    lines: [{ id: 'gmp-circuit', title: 'Green Mountain Power circuits', url: 'https://maps.gmpvt.com/arcgis/rest/services/CapacityPlanningMap/MapServer/2', box: [-73.43, 42.72, -71.59, 44.95], circuit: 'FEEDER_ID', substation: 'LOCATION' }] },
  { id: 'ui', provider: 'United Illuminating', homepage: 'https://www.uinet.com/', area: 'New Haven and Bridgeport, Connecticut', updated: 'As posted by the company',
    lines: [{ id: 'ui-3ph', title: 'United Illuminating lines (3-phase)', url: agol('1', 'KUQsV0ju95o9UMmS', 'UI_DG_HC', 0), box: [-73.35, 41.11, -72.74, 41.46], circuit: 'Circuit', volt: 'Operating_Voltage', substation: 'Substation', more: [['Phase', 'Phases']], place: ohug('SegementID') },
      { id: 'ui-1ph', title: 'United Illuminating lines (1 and 2-phase)', url: agol('1', 'KUQsV0ju95o9UMmS', 'UI_DG_HC', 1), box: [-73.35, 41.11, -72.74, 41.46], circuit: 'Circuit', volt: 'Operating_Voltage', substation: 'Substation', more: [['Phase', 'Phases']], place: ohug('SegementID') }] },
].map((c) => source(c as Company));
