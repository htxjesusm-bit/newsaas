import type { LatLng } from './types';

/** The report on one address, as the server writes it: sections of short rows, ready to show. */
export type NearKind = 'water' | 'sewer' | 'storm' | 'gas' | 'electric' | 'telecom' | 'well' | 'septic';
export interface ReportRow {
  label: string; value: string; note?: string; phone?: string; url?: string;
  /** Closest-record rows: the utility, what the record is, a line or a structure, its id, distance, direction and the spot on it that is closest. */
  kind?: NearKind; what?: string; line?: true; record?: string; distanceM?: number; way?: string; at?: LatLng;
}
export interface ReportSection { id: 'summary' | 'records' | 'serves' | 'property' | 'ground' | 'dig'; title: string; rows: ReportRow[]; note?: string }
export interface AddressReport { at: LatLng; address?: string; asOf: string; sections: ReportSection[]; /** Parts whose source did not answer, in plain words. */ silent: string[];
  /** Who supplied the facts besides the pipes and lines, whose publisher stands beside each record. */ providers?: string[] }
