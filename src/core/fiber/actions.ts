import { useMemo } from 'react';
import { useSession } from '@/core/company/SessionProvider';
import { uid } from '@/core/ids';
import type { Cable, Entry, NetNode, RecordStatus, Splice, StrandRecord, TestRecord } from './types';

type NewCable = Omit<Cable, 'id' | 'companyId' | 'installRecords' | 'record' | 'recordNote' | 'specs'> & { specs?: Cable['specs'] };
type NewNode = Omit<NetNode, 'id' | 'companyId' | 'history' | 'photos' | 'record' | 'recordNote' | 'diagramRevision'>;

/** Fiber record changes. All of them are session-only: there is no backend yet. */
export function useFiberActions() {
  const { user, company, updateFiber } = useSession();
  return useMemo(() => {
    const now = () => new Date().toISOString();
    const mkEntry = (kind: Entry['kind'], text: string, photos?: string[]): Entry => ({ id: uid('fe'), at: now(), by: user.name, kind, text, photos });
    return {
      addCable: (c: NewCable) => {
        const id = uid('cb');
        updateFiber((f) => ({ ...f, cables: [{ ...c, specs: c.specs ?? {}, id, companyId: company.id, installRecords: [mkEntry('note', 'Cable record created in this session.')], record: 'incomplete', recordNote: 'Newly entered. Not yet verified.' }, ...f.cables] }));
        return id;
      },
      addNode: (n: NewNode) => {
        const id = uid('nd');
        updateFiber((f) => ({ ...f, nodes: [{ ...n, id, companyId: company.id, history: [mkEntry('note', 'Record created in this session.')], photos: [], record: 'incomplete', recordNote: 'Newly entered. Not yet verified.', diagramRevision: 'Rev A' }, ...f.nodes] }));
        return id;
      },
      setStrand: (cableId: string, strand: number, state: StrandRecord['state'], assignment: string, note: string) =>
        updateFiber((f) => ({ ...f, strands: [...f.strands.filter((s) => !(s.cableId === cableId && s.strand === strand)), { cableId, strand, state, assignment: assignment || undefined, note: note || undefined, by: user.name, at: now() }] })),
      clearStrand: (cableId: string, strand: number) => updateFiber((f) => ({ ...f, strands: f.strands.filter((s) => !(s.cableId === cableId && s.strand === strand)) })),
      addSplice: (s: Omit<Splice, 'id' | 'companyId' | 'by' | 'record'>) =>
        updateFiber((f) => ({ ...f, splices: [...f.splices, { ...s, id: uid('fs'), companyId: company.id, by: user.name, record: 'unconfirmed' }] })),
      removeSplice: (id: string) => updateFiber((f) => ({ ...f, splices: f.splices.filter((s) => s.id !== id) })),
      setSpliceRecord: (id: string, record: RecordStatus) => updateFiber((f) => ({ ...f, splices: f.splices.map((s) => (s.id === id ? { ...s, record } : s)) })),
      addEntry: (target: 'cable' | 'node', id: string, kind: Entry['kind'], text: string, photos?: string[]) =>
        updateFiber((f) => target === 'cable'
          ? { ...f, cables: f.cables.map((c) => (c.id === id ? { ...c, installRecords: [mkEntry(kind, text, photos), ...c.installRecords] } : c)) }
          : { ...f, nodes: f.nodes.map((n) => (n.id === id ? { ...n, history: [mkEntry(kind, text, photos), ...n.history], photos: [...(photos ?? []), ...n.photos] } : n)) }),
      setRecord: (target: 'cable' | 'node', id: string, record: RecordStatus, note: string) =>
        updateFiber((f) => target === 'cable'
          ? { ...f, cables: f.cables.map((c) => (c.id === id ? { ...c, record, recordNote: note, installRecords: [mkEntry('revision', `Record marked “${record}”. ${note}`), ...c.installRecords] } : c)) }
          : { ...f, nodes: f.nodes.map((n) => (n.id === id ? { ...n, record, recordNote: note, history: [mkEntry('revision', `Record marked “${record}”. ${note}`), ...n.history] } : n)) }),
      setCableStatus: (id: string, status: Cable['status']) =>
        updateFiber((f) => ({ ...f, cables: f.cables.map((c) => (c.id === id ? { ...c, status, installRecords: [mkEntry('revision', `Status changed to ${status.replace('_', ' ')}.`), ...c.installRecords] } : c)) })),
      addTest: (t: Omit<TestRecord, 'id' | 'companyId' | 'review'>) => updateFiber((f) => ({ ...f, tests: [{ ...t, id: uid('ft'), companyId: company.id, review: 'unreviewed' }, ...f.tests] })),
      reviewTest: (id: string) => updateFiber((f) => ({ ...f, tests: f.tests.map((t) => (t.id === id ? { ...t, review: 'reviewed', reviewedBy: user.name, reviewedAt: now() } : t)) })),
    };
  }, [user.name, company.id, updateFiber]);
}
