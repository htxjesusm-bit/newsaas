import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useSession } from '@/core/company/SessionProvider';
import { useFinanceActions } from '@/core/finance/actions';
import { COST_CATEGORIES, type CostCategory, type LibraryItem } from '@/core/finance/types';
import { formatUsd } from '@/core/format';

type Draft = Omit<LibraryItem, 'companyId' | 'id'> & { id?: string };
const BLANK: Draft = { name: '', category: 'Labor', unit: 'ft', unitCostUsd: 0, laborHoursPerUnit: 0, productionPerCrewDay: 0, notes: '' };

export function Library() {
  const { data } = useSession();
  const a = useFinanceActions();
  const [q, setQ] = useState(''); const [edit, setEdit] = useState<Draft | null>(null); const [err, setErr] = useState<Record<string, string>>({});
  const rows = data.finance.library.filter((l) => `${l.name} ${l.category}`.toLowerCase().includes(q.toLowerCase()));
  function save(e: FormEvent) {
    e.preventDefault(); if (!edit) return;
    const er: Record<string, string> = {};
    if (!edit.name.trim()) er.name = 'Enter a name.'; if (!edit.unit.trim()) er.unit = 'Enter a unit.';
    if (!(edit.unitCostUsd >= 0)) er.cost = 'Cost cannot be negative.';
    setErr(er); if (Object.keys(er).length) return;
    a.saveLibraryItem({ ...edit, name: edit.name.trim(), unit: edit.unit.trim() }); setEdit(null);
  }
  return (
    <div className="stack">
      <p className="notice" role="note">Enter your own unit costs. They drive estimates, so keep them current before relying on estimates.</p>
      <div className="toolbar"><input type="search" aria-label="Search library" placeholder="Search library…" value={q} onChange={(e) => setQ(e.target.value)} /><Button variant="primary" onClick={() => { setEdit(BLANK); setErr({}); }}>Add item</Button></div>
      <Card flush>{rows.length === 0 ? <p className="empty" style={{ padding: 16 }}>No library items.</p> : <div className="table-wrap"><table className="table"><thead><tr><th>Work item</th><th>Category</th><th>Unit cost</th><th>Labor hrs / unit</th><th>Production / crew-day</th><th /></tr></thead><tbody>
        {rows.map((l) => <tr key={l.id}><td><strong>{l.name}</strong><div className="sub">{l.notes}</div></td><td>{l.category}</td><td>{formatUsd(l.unitCostUsd)} / {l.unit}</td><td>{l.laborHoursPerUnit}</td><td>{l.productionPerCrewDay.toLocaleString()} {l.unit}</td><td><Button size="sm" onClick={() => { setEdit(l); setErr({}); }}>Edit</Button> <Button size="sm" variant="ghost" onClick={() => a.deleteLibraryItem(l.id)}>Delete</Button></td></tr>)}
      </tbody></table></div>}</Card>
      {edit && <Modal title={edit.id ? 'Edit library item' : 'Add library item'} onClose={() => setEdit(null)} footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" onClick={(e) => save(e as unknown as FormEvent)}>Save item</Button></>}>
        <form className="form" onSubmit={save}><div className="form__grid">
          <Field label="Name" error={err.name} wide><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
          <Field label="Category"><select value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value as CostCategory })}>{COST_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Unit (ft, ea, sq ft…)" error={err.unit}><input value={edit.unit} onChange={(e) => setEdit({ ...edit, unit: e.target.value })} /></Field>
          <Field label="Unit cost (USD)" error={err.cost}><input type="number" min="0" step="0.01" value={edit.unitCostUsd} onChange={(e) => setEdit({ ...edit, unitCostUsd: Number(e.target.value) })} /></Field>
          <Field label="Labor hours per unit"><input type="number" min="0" step="0.001" value={edit.laborHoursPerUnit} onChange={(e) => setEdit({ ...edit, laborHoursPerUnit: Number(e.target.value) })} /></Field>
          <Field label="Production per crew-day (units)"><input type="number" min="0" value={edit.productionPerCrewDay} onChange={(e) => setEdit({ ...edit, productionPerCrewDay: Number(e.target.value) })} /></Field>
          <Field label="Notes" wide><input value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>
        </div><button type="submit" hidden /></form></Modal>}
    </div>
  );
}
