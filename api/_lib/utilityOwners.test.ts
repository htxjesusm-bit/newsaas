import { describe, expect, it } from 'vitest';
import { sewerSystems, territories, waterSystems, webLink } from './utilityOwners';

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
