import { describe, expect, it } from 'vitest';
import { sewerSystems, territories, waterFacts, waterSystems, webLink } from './utilityOwners';

describe('who serves a place', () => {
  it('lists each company once, largest first, without placeholder contacts', () => {
    expect(territories([
      { NAME: 'SMALL COOP', TELEPHONE: 'NOT AVAILABLE', WEBSITE: 'NOT AVAILABLE', RETAIL_MWH: 10 },
      { NAME: 'ONCOR', TELEPHONE: '(888) 875-6279', WEBSITE: 'www.oncor.com', RETAIL_MWH: 900 },
      { NAME: 'ONCOR', RETAIL_MWH: 900 }, { NAME: null },
    ])).toEqual([{ name: 'ONCOR', phone: '(888) 875-6279', website: 'https://www.oncor.com/' }, { name: 'SMALL COOP', phone: undefined, website: undefined }]);
  });
  it('marks sewer areas EPA modeled as estimates', () => expect(sewerSystems([{ FACILITY_NAME: 'A', Method: 'Sourced', NPDES_ID: 'X' }, { FACILITY_NAME: 'B', Method: 'Modeled' }]).map((o) => o.note)).toEqual([undefined, 'area estimated by EPA']));
  it('keeps the water system id', () => expect(waterSystems([{ PWS_Name: 'CHICAGO', PWSID: 'IL0316000' }, { PWS_Name: '' }])).toEqual([{ name: 'CHICAGO', id: 'IL0316000', report: undefined }]));
  it('never passes on an address that is not a web page', () => { for (const x of ['javascript:alert(1)', 'n/a', '', null, 'data:text/html,x']) expect(webLink(x)).toBeUndefined(); });
});

describe('a water system in plain words (EPA record)', () => {
  const rec = { pwsid: 'TX1010013', population_served_count: 2241804, service_connections_count: 465010, primary_source_code: 'SW', phone_number: '832-395-3710', admin_name: 'A PERSON', email_addr: 'x@y.z' };
  it('gives size, source and phone, and never the name or email of a person', () => {
    const f = waterFacts([rec]);
    expect(f).toEqual({ phone: '832-395-3710', people: 2241804, connections: 465010, from: 'rivers or lakes' });
  });
  it('leaves the phone out for small systems, where it is often someone at home', () => {
    expect(waterFacts([{ ...rec, population_served_count: 180, primary_source_code: 'GW' }])).toEqual({ people: 180, connections: 465010, from: 'wells' });
    expect(waterFacts([])).toBeNull();
  });
});
