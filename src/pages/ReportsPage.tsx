import React from 'react';
import { useApp } from '../AppContext';
import { DataTable, PageHead, StatCard } from '../components/ui';
import { calcSupplierDue, exportCSV, money, num, productAvgCost, productStock } from '../utils';

export function ReportsPage() {
  const { T, products, suppliers, purchases, supplierPayments, sales, returns, expenses } = useApp();

  const netSales =
    sales.reduce((a, x) => a + num(x.net), 0) -
    returns.filter((x) => x.type === 'sale').reduce((a, x) => a + num(x.amount), 0);
  const cogs =
    sales.reduce((a, x) => a + num(x.cogs), 0) -
    returns.filter((x) => x.type === 'sale' && x.restock).reduce((a, x) => a + num(x.cost), 0);
  const gross = netSales - cogs;
  const totalExp = expenses.reduce((a, x) => a + num(x.amount), 0);
  const netProfit = gross - totalExp;

  const stockRows: Array<{ name: string; variant: string; stock: number; avg: number; value: number }> = [];
  products.forEach((p) => {
    if (p.variants?.length) {
      p.variants.forEach((v) =>
        stockRows.push({
          name: p.name,
          variant: `${v.color} / ${v.size}`,
          stock: num(v.stock),
          avg: num(v.avgCost),
          value: num(v.stock) * num(v.avgCost),
        })
      );
    } else {
      const st = productStock(p);
      const avg = productAvgCost(p);
      stockRows.push({ name: p.name, variant: '—', stock: st, avg, value: st * avg });
    }
  });

  const handleExportSales = () =>
    exportCSV('ilmaya-sales.csv', [
      ['Invoice', 'Date', 'Customer', 'Product', 'Variant', 'Qty', 'Sales', 'COGS', 'Profit'],
      ...sales.map((s) => [s.invoice, s.date, s.customer, s.productName, s.variantName, s.qty, s.net, s.cogs, s.net - s.cogs]),
    ]);

  const handleExportStock = () =>
    exportCSV('ilmaya-stock.csv', [
      ['Product', 'Variant', 'Stock', 'Average cost', 'Value'],
      ...stockRows.map((r) => [r.name, r.variant, r.stock, r.avg, r.value]),
    ]);

  const handleExportSuppliers = () =>
    exportCSV('ilmaya-suppliers.csv', [
      ['Supplier', 'Phone', 'Due'],
      ...suppliers.map((s) => [
        s.name,
        s.phone,
        calcSupplierDue(s.id, suppliers, purchases, supplierPayments, returns),
      ]),
    ]);

  return (
    <div>
      <PageHead
        title={T('রিপোর্ট', 'Reports')}
        sub={T('স্টক, বিক্রয়, ক্রয়, লাভ-ক্ষতি ও CSV এক্সপোর্ট', 'Stock, sales, purchases, profit & loss and CSV export')}
      />

      <div className="stats">
        <StatCard label={T('নেট বিক্রয়', 'Net sales')} value={money(netSales)} />
        <StatCard label={T('বিক্রিত পণ্যের খরচ', 'COGS')} value={money(cogs)} />
        <StatCard label={T('গ্রস লাভ', 'Gross profit')} value={money(gross)} />
        <StatCard label={T('নেট লাভ', 'Net profit')} value={money(netProfit)} />
      </div>

      <div className="grid-2">
        <div className="panel">
          <h3>{T('লাভ-ক্ষতির হিসাব', 'Profit & loss')}</h3>
          <div className="summary-row"><span>{T('নেট বিক্রয়', 'Net sales')}</span><b>{money(netSales)}</b></div>
          <div className="summary-row"><span>{T('বিক্রিত পণ্যের খরচ (COGS)', 'Cost of goods sold')}</span><b>{money(cogs)}</b></div>
          <div className="summary-row"><span>{T('গ্রস লাভ', 'Gross profit')}</span><b>{money(gross)}</b></div>
          <div className="summary-row"><span>{T('পরিচালন খরচ', 'Operating expenses')}</span><b>{money(totalExp)}</b></div>
          <div className="summary-row"><b>{T('নেট লাভ', 'Net profit')}</b><b>{money(netProfit)}</b></div>
        </div>

        <div className="panel">
          <h3>{T('রিপোর্ট এক্সপোর্ট', 'Export reports')}</h3>
          <div className="quick-actions">
            <button type="button" className="btn" onClick={handleExportSales}>{T('বিক্রয় CSV', 'Sales CSV')}</button>
            <button type="button" className="btn secondary" onClick={handleExportStock}>{T('স্টক CSV', 'Stock CSV')}</button>
            <button type="button" className="btn secondary" onClick={handleExportSuppliers}>{T('সাপ্লায়ার CSV', 'Supplier CSV')}</button>
          </div>
        </div>
      </div>

      <div className="panel">
        <h3>{T('বর্তমান স্টক মূল্যায়ন', 'Current stock valuation')}</h3>
        <DataTable
          headers={[T('পণ্য', 'Product'), T('ভ্যারিয়েন্ট', 'Variant'), T('স্টক', 'Stock'), T('গড় ক্রয়মূল্য', 'Avg cost'), T('স্টক মূল্য', 'Stock value')]}
          isEmpty={stockRows.length === 0}
          emptyText={T('এখনো কোনো তথ্য নেই', 'No records yet')}
        >
          {stockRows.map((r, i) => (
            <tr key={i}>
              <td>{r.name}</td>
              <td>{r.variant}</td>
              <td>{r.stock}</td>
              <td>{money(r.avg)}</td>
              <td>{money(r.value)}</td>
            </tr>
          ))}
        </DataTable>
      </div>
    </div>
  );
}
