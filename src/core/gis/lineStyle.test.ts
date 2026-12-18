import { describe, expect, it } from 'vitest';
import { pipeWidth, publicDash } from './lineStyle';
import type { GisFeature } from './types';

const line = (layer: GisFeature['layer'], details: Record<string, string>, ref?: Partial<NonNullable<GisFeature['reference']>>, confidence: GisFeature['confidence'] = 'unknown'): GisFeature => ({
  id: 'x', companyId: 'public', layer, label: '', name: 'x', confidence, source: '', status: '', connectedTo: [], documents: [], history: [], details,
  geometry: { kind: 'line', path: [[29.7, -95.4], [29.7001, -95.4]] }, reference: ref as GisFeature['reference'],
});

describe('published utility lines', () => {
  it('draws an agency record as a solid pipe whatever its confidence, community mapping dashed, a company record by confidence', () => {
    expect(publicDash(line('water', {}, { class: 'discovered' }))).toBe('solid');
    expect(publicDash(line('pipeline', {}, { class: 'official_record' }, 'estimated'))).toBe('solid');
    expect(publicDash(line('water', {}, { class: 'community' }))).toBe('dash');
    expect(publicDash(line('storm', {}, { class: 'discovered' }, 'proposed'))).toBe('dash');
    expect(publicDash(line('water', {}))).toBeUndefined();
  });
  it('widens a line by its own recorded diameter, never by a guess', () => {
    expect(pipeWidth(line('water', { Diameter: '8' }))).toBe(1.15);
    expect(pipeWidth(line('water', { Diameter: '36 in' }))).toBe(1.8);
    expect(pipeWidth(line('water', { Diameter: '1' }))).toBe(0.7);
    expect(pipeWidth(line('water', {}))).toBe(1);
    expect(pipeWidth(line('electric', { Diameter: '36' }))).toBe(1);
  });
});
