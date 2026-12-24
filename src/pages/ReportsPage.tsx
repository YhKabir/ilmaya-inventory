import React from 'react';
import { useApp } from '../AppContext';
import { DataTable, PageHead, StatCard } from '../components/ui';
import { buildMonthlySummaries, calcSupplierDue, exportCSV, money, monthLabel, num, productAvgCost, productStock, wholeMoney } from '../utils';

export function ReportsPage() {
  const { T, lang, products, suppliers, purchases, supplierPayments, sales, returns, expenses, customerDues, loans, settings } = useApp();
  const monthlySummaries = buildMonthlySummaries({ purchases, sales, returns, expenses });

  const totalPurchases = purchases.reduce((a, x) => a + num(x.total), 0);
  const netSales =
    sales.reduce((a, x) => a + num(x.net), 0) -
    returns.filter((x) => x.type === 'sale').reduce((a, x) => a + num(x.amount), 0);
  const cogs =
    sales.reduce((a, x) => a + num(x.cogs), 0) -
    returns.filter((x) => x.type === 'sale' && x.restock).reduce((a, x) => a + num(x.cost), 0);
  const gross = netSales - cogs;
  const totalExp = expenses.reduce((a, x) => a + num(x.amount), 0);
  const netProfit = gross - totalExp;
  const totalSupplierDue = suppliers.reduce(
    (a, s) => a + calcSupplierDue(s.id, suppliers, purchases, supplierPayments, returns),
    0
  );
  const totalCustomerDue = customerDues.reduce(
    (a, d) => a + Math.max(0, num(d.totalAmount) - num(d.paidAmount)),
    0
  );
  const remainingLoansTaken = loans
    .filter((l) => l.direction !== 'given')
    .reduce((a, l) => a + Math.max(0, num(l.totalAmount) - num(l.paidAmount)), 0);
  const remainingLoansGiven = loans
    .filter((l) => l.direction === 'given')
    .reduce((a, l) => a + Math.max(0, num(l.totalAmount) - num(l.paidAmount)), 0);
  const totalStockVal = products.reduce((a, p) => a + productStock(p) * productAvgCost(p), 0);
  const initialCapital =
    num(settings.initialCapital) || (suppliers.some((s) => s.id === 'sup_shafiq_cloth') ? 8150 : 0);
  const cashInHand =
    initialCapital +
    netSales -
    totalPurchases +
    totalSupplierDue -
    totalCustomerDue -
    totalExp +
    remainingLoansTaken -
    remainingLoansGiven;
  const totalAssets = cashInHand + totalCustomerDue + remainingLoansGiven + totalStockVal;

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

  const handleExportDues = () =>
    exportCSV('ilmaya-customer-dues.csv', [
      ['Customer', 'Phone', 'Date', 'Total', 'Paid', 'Remaining', 'Status', 'Note'],
      ...customerDues.map((d) => [
        d.customer,
        d.phone,
        d.date,
        d.totalAmount,
        d.paidAmount,
        Math.max(0, num(d.totalAmount) - num(d.paidAmount)),
        d.status,
        d.note,
      ]),
    ]);

  const handleExportLoans = () =>
    exportCSV('ilmaya-loans.csv', [
      ['Type', 'Person', 'Phone', 'Date', 'Total', 'Paid/Collected', 'Remaining', 'Status', 'Note'],
      ...loans.map((l) => [
        l.direction === 'given' ? 'Given' : 'Taken',
        l.lender,
        l.phone,
        l.date,
        l.totalAmount,
        l.paidAmount,
        Math.max(0, num(l.totalAmount) - num(l.paidAmount)),
        l.status,
        l.note,
      ]),
    ]);

  const handleExportMonthly = () =>
    exportCSV('ilmaya-monthly-summary.csv', [
      ['Month', 'Purchases', 'Purchased Pcs', 'Net Sales', 'Sold Pcs', 'COGS', 'Operating Expenses', 'Profit (Before Charity)', '10% Charity', 'Charity Paid', 'Status'],
      ...monthlySummaries.map((m) => [
        m.month,
        m.purchases,
        m.purchasedQty,
        m.netSales,
        m.soldQty,
        m.cogs,
        m.operatingExpenses,
        m.profitBeforeCharity,
        m.charityTarget,
        m.charityPaid,
        m.charityTarget <= 0 ? 'No profit' : m.charityDone ? 'Donated' : 'Pending',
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
          <h3>{T('লাভ-ক্ষতি ও ব্যালেন্স হিসাব', 'Profit, loss & balance')}</h3>
          <div className="summary-row"><span>{T('নেট বিক্রয়', 'Net sales')}</span><b>{money(netSales)}</b></div>
          <div className="summary-row"><span>{T('বিক্রিত পণ্যের খরচ (COGS)', 'Cost of goods sold')}</span><b>{money(cogs)}</b></div>
          <div className="summary-row"><span>{T('গ্রস লাভ', 'Gross profit')}</span><b>{money(gross)}</b></div>
          <div className="summary-row"><span>{T('পরিচালন খরচ', 'Operating expenses')}</span><b>{money(totalExp)}</b></div>
          <div className="summary-row"><b>{T('নেট লাভ', 'Net profit')}</b><b>{money(netProfit)}</b></div>
          <hr style={{ border: 0, borderTop: '1px solid rgba(101,11,44,.12)', margin: '10px 0' }} />
          <div className="summary-row"><span>{T('শুরুর পুঁজি', 'Opening capital')}</span><b>{money(initialCapital)}</b></div>
          <div className="summary-row"><span>{T('হাতে ক্যাশ', 'Cash in hand')}</span><b>{money(cashInHand)}</b></div>
          <div className="summary-row"><span>{T('কাস্টমার বাকি', 'Customer due')}</span><b>{money(totalCustomerDue)}</b></div>
          <div className="summary-row"><span>{T('স্টকের ক্রয়মূল্য', 'Stock value')}</span><b>{money(totalStockVal)}</b></div>
          <div className="summary-row"><span>{T('সাপ্লায়ার বকেয়া', 'Supplier due')}</span><b>{money(totalSupplierDue)}</b></div>
          <div className="summary-row"><span>{T('বাকি ঋণ (দিতে হবে)', 'Loans taken (payable)')}</span><b>{money(remainingLoansTaken)}</b></div>
          <div className="summary-row"><span>{T('পাওনা ঋণ (পাবেন)', 'Loans given (receivable)')}</span><b>{money(remainingLoansGiven)}</b></div>
          <div className="summary-row"><b>{T('মোট বর্তমান সম্পদ', 'Total current assets')}</b><b>{money(totalAssets)}</b></div>
          <div className="summary-row"><b>{T('নিট সম্পদ (দায় বাদে)', 'Net business equity')}</b><b>{money(totalAssets - totalSupplierDue - remainingLoansTaken)}</b></div>
        </div>

        <div className="panel">
          <h3>{T('রিপোর্ট এক্সপোর্ট', 'Export reports')}</h3>
          <div className="quick-actions">
            <button type="button" className="btn" onClick={handleExportSales}>{T('বিক্রয় CSV', 'Sales CSV')}</button>
            <button type="button" className="btn secondary" onClick={handleExportStock}>{T('স্টক CSV', 'Stock CSV')}</button>
            <button type="button" className="btn secondary" onClick={handleExportSuppliers}>{T('সাপ্লায়ার CSV', 'Supplier CSV')}</button>
            <button type="button" className="btn secondary" onClick={handleExportDues}>{T('বাকি কাস্টমার CSV', 'Customer Dues CSV')}</button>
            <button type="button" className="btn secondary" onClick={handleExportLoans}>{T('ঋণ CSV', 'Loans CSV')}</button>
            <button type="button" className="btn secondary" onClick={handleExportMonthly}>{T('মাসিক রিপোর্ট CSV', 'Monthly CSV')}</button>
          </div>
        </div>
      </div>

      <div className="panel">
        <h3>{T('মাসিক হিসাব ও ১০% দান', 'Monthly breakdown & 10% charity')}</h3>
        <DataTable
          headers={[
            T('মাস', 'Month'),
            T('ক্রয়', 'Purchases'),
            T('বিক্রয়', 'Sales'),
            T('খরচ (দান বাদে)', 'Expenses'),
            T('লাভ', 'Profit'),
            T('১০% দান', '10% charity'),
            T('অবস্থা', 'Status'),
          ]}
          isEmpty={monthlySummaries.length === 0}
          emptyText={T('এখনো কোনো তথ্য নেই', 'No records yet')}
        >
          {monthlySummaries.map((m) => (
            <tr key={m.month}>
              <td><b>{monthLabel(m.month, lang)}</b></td>
              <td>{money(m.purchases)}<div className="mini">{m.purchasedQty} {T('পিস', 'pcs')}</div></td>
              <td>{money(m.netSales)}<div className="mini">{m.soldQty} {T('পিস', 'pcs')}</div></td>
              <td>{money(m.operatingExpenses)}</td>
              <td className={m.profitBeforeCharity >= 0 ? '' : 'danger-text'}><b>{money(m.profitBeforeCharity)}</b></td>
              <td><b>{wholeMoney(m.charityTarget)}</b></td>
              <td>
                {m.charityTarget <= 0 ? (
                  <span className="mini">{T('লাভ নেই', 'No profit')}</span>
                ) : m.charityDone ? (
                  <b style={{ color: '#52794b' }}>{T('সম্পন্ন', 'Donated')}</b>
                ) : (
                  <b style={{ color: '#b33b4c' }}>{T(`বাকি ${wholeMoney(m.charityRemaining)}`, `Due ${wholeMoney(m.charityRemaining)}`)}</b>
                )}
              </td>
            </tr>
          ))}
        </DataTable>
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
