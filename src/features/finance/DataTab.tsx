import { Download } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useSession } from '@/core/company/SessionProvider';
import { download, toCsv } from '@/core/finance/csv';
import { projectFinances } from '@/core/finance/logic';

/** CSV exports for accounting and spreadsheets. Exports contain only this company's records. */
export function FinData() {
  const { data, company } = useSession();
  const f = data.finance;
  const pname = (id: string) => data.projects.find((p) => p.id === id)?.name ?? id;
  const stamp = new Date().toISOString().slice(0, 10);
  const slug = company.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  const exports = [
    { name: 'Job costs', count: f.costs.length, rows: () => [['Date', 'Project', 'Category', 'Description', 'Vendor', 'Hours', 'Rate USD', 'Amount USD', 'Status', 'Submitted by', 'Decided by'],
      ...f.costs.map((c) => [c.date, pname(c.projectId), c.category, c.description, c.vendor, c.hours ?? '', c.rateUsd ?? '', c.amountUsd, c.status, c.submittedBy, c.decidedBy ?? ''])] },
    { name: 'Budgets', count: f.budgets.length, rows: () => [['Project', 'Category', 'Budget USD'], ...f.budgets.map((b) => [pname(b.projectId), b.category, b.amountUsd])] },
    { name: 'Change orders', count: f.changeOrders.length, rows: () => [['Code', 'Project', 'Title', 'Reason', 'Cost USD (estimate)', 'Price USD', 'Days', 'Status'],
      ...f.changeOrders.map((c) => [c.code, pname(c.projectId), c.title, c.reason, c.costUsd, c.priceUsd, c.days, c.status])] },
    { name: 'Billings', count: f.billings.length, rows: () => [['Number', 'Project', 'Kind', 'Description', 'Billed date', 'Gross USD', 'Retainage USD', 'Status', 'Paid date'],
      ...f.billings.map((b) => [b.number, pname(b.projectId), b.kind, b.description, b.billedDate, b.grossUsd, b.retainageUsd, b.status, b.paidDate ?? ''])] },
    { name: 'Project profitability', count: projectFinances(data).length, rows: () => [['Project', 'Revised contract USD', 'Revised budget USD', 'Actual cost USD', 'Estimate at completion USD', 'Projected profit USD', 'Billed USD', 'Receivable USD'],
      ...projectFinances(data).map((p) => [p.project.name, p.revisedContractUsd, p.revisedBudgetUsd, p.actualUsd, Math.round(p.eacUsd), Math.round(p.projectedProfitUsd), p.billedUsd, p.receivableUsd])] },
  ];
  return (
    <Card title="Export to CSV" subtitle="Open in Excel or Google Sheets, or import into your accounting software.">
      <ul className="list">
        {exports.map((e) => (
          <li key={e.name} className="list__item">
            <div className="list__grow"><strong>{e.name}</strong><span className="sub">{e.count} record{e.count === 1 ? '' : 's'}</span></div>
            <Button size="sm" icon={<Download size={16} />} disabled={e.count === 0} onClick={() => download(`${slug}-${e.name.toLowerCase().replace(/\s+/g, '-')}-${stamp}.csv`, toCsv(e.rows()))}>Download</Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
