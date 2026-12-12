import { describe, expect, it } from 'vitest';
import { caseForLabel, smartCase, type TextCase } from './case';

const cases: Array<[TextCase, string, string]> = [
  // people
  ['person', 'john smith', 'John Smith'],
  ['person', '  mary-jane o\'neil ', '  Mary-Jane O\'Neil '],
  ['person', 'patrick mcdonald jr', 'Patrick McDonald Jr'],
  ['person', 'ludwig van beethoven', 'Ludwig van Beethoven'],
  ['person', 'DeShawn McAllister', 'DeShawn McAllister'],
  ['person', 'JOHN SMITH', 'JOHN SMITH'],
  ['person', 'john, mike and sara', 'John, Mike and Sara'],
  ['person', 'd\'angelo russell iii', 'D\'Angelo Russell III'],
  ['person', 'John Mcdonald', 'John McDonald'],
  ['person', "O'neil", "O'Neil"],
  ['person', 'Mary-jane', 'Mary-Jane'],
  ['person', 'Macy Smith', 'Macy Smith'],
  ['person', 'Ludwig Van Beethoven', 'Ludwig Van Beethoven'],
  // companies
  ['company', 'american communications', 'American Communications'],
  ['company', 'lone star fiber llc', 'Lone Star Fiber LLC'],
  ['company', 'bank of the west', 'Bank of the West'],
  ['company', 'at&t', 'AT&T'],
  ['company', 'eBay', 'eBay'],
  ['company', 'ExxonMobil corp', 'ExxonMobil Corp'],
  ['company', 'smith & sons construction, inc.', 'Smith & Sons Construction, Inc.'],
  // places
  ['place', 'houston, tx', 'Houston, TX'],
  ['place', '1200 n main st, san antonio, tx 78205', '1200 N Main St, San Antonio, TX 78205'],
  ['place', 'fm 1960 and nw loop', 'FM 1960 and NW Loop'],
  ['place', 'po box 44, austin tx', 'PO Box 44, Austin TX'],
  ['place', 'tx', 'TX'],
  ['place', 'i-45 at us 59', 'i-45 at US 59'],
  // titles
  ['title', 'downtown ftth build phase 2', 'Downtown FTTH Build Phase 2'],
  ['title', 'splice closure f-102 at the bridge', 'Splice Closure f-102 at the Bridge'],
  ['title', 'project manager', 'Project Manager'],
  ['title', 'iPhone app rollout', 'iPhone App Rollout'],
  ['title', 'what to look for', 'What to Look For'],
  ['title', 'set up your company', 'Set Up Your Company'],
  // sentences
  ['sentence', 'crew arrived late. i called the gc at 9am.', 'Crew arrived late. I called the gc at 9am.'],
  ['sentence', 'see https://example.com/a and email bob@x.co', 'See https://example.com/a and email bob@x.co'],
  ['sentence', 'Already Fine.', 'Already Fine.'],
];

describe('smartCase', () => {
  it.each(cases)('%s: %j → %j', (kind, input, out) => expect(smartCase(input, kind)).toBe(out));
  it('is idempotent', () => { for (const [k, i] of cases) { const once = smartCase(i, k); expect(smartCase(once, k)).toBe(once); } });
  it('leaves emails, URLs, codes, empty and non-strings alone', () => {
    for (const k of ['person', 'company', 'place', 'title'] as TextCase[]) {
      expect(smartCase('bob@example.com', k)).toBe('bob@example.com');
      expect(smartCase('https://ractify.app/x', k)).toBe('https://ractify.app/x');
      expect(smartCase('sku-1002b', k)).toBe('sku-1002b');
      expect(smartCase('', k)).toBe('');
      expect(smartCase(42 as unknown as string, k)).toBe(42);
    }
  });
});

describe('caseForLabel', () => {
  it('maps clear labels and ignores technical or ambiguous ones', () => {
    expect(caseForLabel('Full name')).toBe('person');
    expect(caseForLabel('Customer *')).toBe('company');
    expect(caseForLabel('City, State *')).toBe('place');
    expect(caseForLabel('Project name *')).toBe('title');
    expect(caseForLabel('Description (optional)')).toBe('sentence');
    for (const l of ['Work email', 'Password', 'SKU', 'Cable ID *', 'Name', 'Owner', 'License plate', 'Phone', 'Asset code', 'Model']) expect(caseForLabel(l)).toBeNull();
  });
});
