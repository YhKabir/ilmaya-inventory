import React, { useState } from 'react';
import { useApp } from '../AppContext';
import { DataTable, PageHead, StatCard } from '../components/ui';
import {
  buildMonthlySummaries,
  calcSupplierDue,
  exportCSV,
  isCharityExpense,
  money,
  monthKey,
  monthLabel,
  num,
  productAvgCost,
  productStock,
  wholeMoney,
} from '../utils';

export function ReportsPage() {
  const { T, lang, products, suppliers, purchases, supplierPayments, sales, returns, expenses, customerDues, loans, settings } = useApp();
  const monthlySummaries = buildMonthlySummaries({ purchases, sales, returns, expenses });

  const [selectedMonth, setSelectedMonth] = useState<string>(() => monthlySummaries[0]?.month || 'all');
  const activeFilter =
    selectedMonth === 'all' || monthlySummaries.some((m) => m.month === selectedMonth)
      ? selectedMonth
      : monthlySummaries[0]?.month || 'all';
  const isAll = activeFilter === 'all';
  const activeSummary = !isAll ? monthlySummaries.find((m) => m.month === activeFilter) || null : null;

  // Month-scoped metrics (or all-time when 'all' is selected)
  const viewPurchases = isAll
    ? monthlySummaries.reduce((a, m) => a + m.purchases, 0)
    : activeSummary?.purchases || 0;
  const viewPurchasedQty = isAll
    ? monthlySummaries.reduce((a, m) => a + m.purchasedQty, 0)
    : activeSummary?.purchasedQty || 0;
  const viewNetSales = isAll
    ? monthlySummaries.reduce((a, m) => a + m.netSales, 0)
    : activeSummary?.netSales || 0;
  const viewSoldQty = isAll
    ? monthlySummaries.reduce((a, m) => a + m.soldQty, 0)
    : activeSummary?.soldQty || 0;
  const viewCogs = isAll
    ? monthlySummaries.reduce((a, m) => a + m.cogs, 0)
    : activeSummary?.cogs || 0;
  const viewGross = viewNetSales - viewCogs;
  const viewOpExp = isAll
    ? monthlySummaries.reduce((a, m) => a + m.operatingExpenses, 0)
    : activeSummary?.operatingExpenses || 0;
  const viewProfitBeforeCharity = viewGross - viewOpExp;
  const viewCharityTarget = isAll
    ? monthlySummaries.reduce((a, m) => a + m.charityTarget, 0)
    : activeSummary?.charityTarget || 0;
  const viewCharityPaid = isAll
    ? monthlySummaries.reduce((a, m) => a + m.charityPaid, 0)
    : activeSummary?.charityPaid || 0;
  const viewNetProfit = viewProfitBeforeCharity - viewCharityPaid;

  // Cumulative live balance sheet (always all-time)
  const allPurchases = purchases.reduce((a, x) => a + num(x.total), 0);
  const allNetSales =
    sales.reduce((a, x) => a + num(x.net), 0) -
    returns.filter((x) => x.type === 'sale').reduce((a, x) => a + num(x.amount), 0);
  const allExp = expenses.reduce((a, x) => a + num(x.amount), 0);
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
    allNetSales -
    allPurchases +
    totalSupplierDue -
    totalCustomerDue -
    allExp +
    remainingLoansTaken -
    remainingLoansGiven;
  const totalAssets = cashInHand + totalCustomerDue + remainingLoansGiven + totalStockVal;

  const filteredSales = isAll ? sales : sales.filter((s) => monthKey(s.date) === activeFilter);
  const filteredExpenses = isAll ? expenses : expenses.filter((e) => monthKey(e.date) === activeFilter);
  const scopeLabel = isAll ? T('সব মাস (সর্বমোট)', 'All months (total)') : monthLabel(activeFilter, lang);
  const scopeSuffix = isAll ? 'all' : activeFilter;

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
    exportCSV(`ilmaya-sales-${scopeSuffix}.csv`, [
      ['Invoice', 'Date', 'Customer', 'Product', 'Variant', 'Qty', 'Sales', 'COGS', 'Profit'],
      ...filteredSales.map((s) => [s.invoice, s.date, s.customer, s.productName, s.variantName, s.qty, s.net, s.cogs, s.net - s.cogs]),
    ]);

  const handleExportExpenses = () =>
    exportCSV(`ilmaya-expenses-${scopeSuffix}.csv`, [
      ['Date', 'Category', 'Note', 'Amount', 'Is Charity'],
      ...filteredExpenses.map((e) => [
        e.date,
        e.category,
        String(e.note || '').replace(/\s*\[charity:\d{4}-\d{2}\]/g, ''),
        e.amount,
        isCharityExpense(e) ? 'Yes' : 'No',
      ]),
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
      ['Month', 'Purchases', 'Purchased Pcs', 'Net Sales', 'Sold Pcs', 'COGS', 'Operating Expenses', 'Profit (Before Charity)', '10% Charity', 'Charity Paid', 'Net Profit (After Charity)', 'Status'],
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
        m.netProfitAfterCharity,
        m.charityTarget <= 0 ? 'No profit' : m.charityDone ? 'Donated' : 'Pending',
      ]),
    ]);

  return (
    <div>
      <PageHead
        title={T('রিপোর্ট', 'Reports')}
        sub={T('প্রতি মাসের আলাদা ক্রয়, বিক্রয়, খরচ, লাভ ও দান হিসাব', 'Month-by-month purchases, sales, expenses, profit & charity')}
        action={
          <select
            className="field"
            value={activeFilter}
            onChange={(e) => setSelectedMonth(e.target.value)}
            style={{ width: 'auto', minWidth: 160, minHeight: 38, fontWeight: 600 }}
          >
            <option value="all">{T('সব মাস (সর্বমোট)', 'All months (total)')}</option>
            {monthlySummaries.map((m) => (
              <option key={m.month} value={m.month}>
                {monthLabel(m.month, lang)}
              </option>
            ))}
          </select>
        }
      />

      <div className="stats">
        <StatCard
          label={T('পণ্য ক্রয়', 'Purchases')}
          value={money(viewPurchases)}
          note={T(`${viewPurchasedQty} পিস · ${scopeLabel}`, `${viewPurchasedQty} pcs · ${scopeLabel}`)}
        />
        <StatCard
          label={T('নেট বিক্রয়', 'Net sales')}
          value={money(viewNetSales)}
          note={T(`${viewSoldQty} পিস · ${scopeLabel}`, `${viewSoldQty} pcs · ${scopeLabel}`)}
        />
        <StatCard
          label={T('খরচ (দান বাদে)', 'Expenses')}
          value={money(viewOpExp)}
          note={T(`দান সম্পন্ন: ${wholeMoney(viewCharityPaid)}`, `Charity paid: ${wholeMoney(viewCharityPaid)}`)}
        />
        <StatCard
          label={T('নিট লাভ', 'Net profit')}
          value={money(viewNetProfit)}
          note={T(`দানের আগে: ${money(viewProfitBeforeCharity)}`, `Before charity: ${money(viewProfitBeforeCharity)}`)}
        />
      </div>

      <div className="grid-2">
        <div className="panel">
          <h3>{T(`লাভ-ক্ষতি হিসাব — ${scopeLabel}`, `Profit & loss — ${scopeLabel}`)}</h3>
          <div className="summary-row"><span>{T('পণ্য ক্রয়', 'Purchases')}</span><b>{money(viewPurchases)} <small className="muted">({viewPurchasedQty} {T('পিস', 'pcs')})</small></b></div>
          <div className="summary-row"><span>{T('নেট বিক্রয়', 'Net sales')}</span><b>{money(viewNetSales)} <small className="muted">({viewSoldQty} {T('পিস', 'pcs')})</small></b></div>
          <div className="summary-row"><span>{T('বিক্রিত পণ্যের খরচ (COGS)', 'Cost of goods sold')}</span><b>{money(viewCogs)}</b></div>
          <div className="summary-row"><span>{T('গ্রস লাভ', 'Gross profit')}</span><b>{money(viewGross)}</b></div>
          <div className="summary-row"><span>{T('পরিচালন খরচ (দান বাদে)', 'Operating expenses')}</span><b>{money(viewOpExp)}</b></div>
          <div className="summary-row"><span>{T('লাভ (দানের আগে)', 'Profit (before charity)')}</span><b>{money(viewProfitBeforeCharity)}</b></div>
          <div className="summary-row"><span>{T('১০% দান (নির্ধারিত)', '10% charity target')}</span><b style={{ color: '#650b2c' }}>{wholeMoney(viewCharityTarget)}</b></div>
          <div className="summary-row"><span>{T('সম্পন্ন দান', 'Charity donated')}</span><b style={{ color: '#52794b' }}>{wholeMoney(viewCharityPaid)}</b></div>
          <div className="summary-row"><b>{T('নিট লাভ (দান বাদে)', 'Net profit (after charity)')}</b><b>{money(viewNetProfit)}</b></div>
        </div>

        <div className="panel">
          <h3>{T('বর্তমান ব্যালেন্স (সব মিলিয়ে)', 'Live balance (all-time)')}</h3>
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
      </div>

      {/* Month-by-month separate summary cards */}
      <div className="panel">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 style={{ margin: 0 }}>{T('প্রতি মাসের আলাদা হিসাব', 'Month-by-month breakdown')}</h3>
          <span className="text-[12px] text-[#897b7e]">
            {T('যেকোনো মাসে ক্লিক করলে উপরের হিসাব বদলে যাবে', 'Tap any month to filter above')}
          </span>
        </div>

        {monthlySummaries.length === 0 ? (
          <div className="empty" style={{ padding: '24px 0', textAlign: 'center' }}>
            {T('এখনো কোনো মাসের তথ্য নেই', 'No monthly records yet')}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {monthlySummaries.map((m) => {
              const selected = activeFilter === m.month;
              return (
                <button
                  key={m.month}
                  type="button"
                  onClick={() => setSelectedMonth(m.month)}
                  className={`text-left rounded-xl border p-3.5 transition cursor-pointer ${
                    selected
                      ? 'border-[#650b2c] bg-[#f5e8c9]/45 shadow-sm'
                      : 'border-[#eadfe0] bg-[#fffdf9] hover:border-[#d8b66a]'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2 mb-2.5">
                    <b className="text-[15px] text-[#650b2c]">{monthLabel(m.month, lang)}</b>
                    <span
                      className={`text-[12px] font-semibold whitespace-nowrap ${
                        m.charityTarget <= 0
                          ? 'text-[#897b7e]'
                          : m.charityDone
                          ? 'text-[#52794b]'
                          : 'text-[#b33b4c]'
                      }`}
                    >
                      {T('১০% দান:', '10% charity:')} {wholeMoney(m.charityTarget)}{' '}
                      {m.charityTarget > 0
                        ? m.charityDone
                          ? `(${T('সম্পন্ন', 'Done')})`
                          : `(${T(`বাকি ${wholeMoney(m.charityRemaining)}`, `Due ${wholeMoney(m.charityRemaining)}`)})`
                        : ''}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12.5px]">
                    <div className="flex justify-between gap-2">
                      <span className="text-[#897b7e]">{T('ক্রয়', 'Purchases')}</span>
                      <b className="text-[#30232a] whitespace-nowrap">
                        {money(m.purchases)} <small className="font-normal text-[#897b7e]">({m.purchasedQty})</small>
                      </b>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#897b7e]">{T('বিক্রয়', 'Sales')}</span>
                      <b className="text-[#650b2c] whitespace-nowrap">
                        {money(m.netSales)} <small className="font-normal text-[#897b7e]">({m.soldQty})</small>
                      </b>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#897b7e]">{T('খরচ', 'Expenses')}</span>
                      <b className="text-[#b33b4c] whitespace-nowrap">{money(m.operatingExpenses)}</b>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#897b7e]">{T('লাভ', 'Profit')}</span>
                      <b className={`whitespace-nowrap ${m.profitBeforeCharity >= 0 ? 'text-[#52794b]' : 'text-[#b33b4c]'}`}>
                        {money(m.profitBeforeCharity)}
                      </b>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#897b7e]">COGS</span>
                      <b className="text-[#30232a] whitespace-nowrap">{money(m.cogs)}</b>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#897b7e]">{T('নিট লাভ', 'Net profit')}</span>
                      <b className={`whitespace-nowrap ${m.netProfitAfterCharity >= 0 ? 'text-[#52794b]' : 'text-[#b33b4c]'}`}>
                        {money(m.netProfitAfterCharity)}
                      </b>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="panel">
        <h3>{T('রিপোর্ট এক্সপোর্ট', 'Export reports')}</h3>
        <div className="quick-actions">
          <button type="button" className="btn" onClick={handleExportMonthly}>{T('মাসিক রিপোর্ট CSV', 'Monthly CSV')}</button>
          <button type="button" className="btn secondary" onClick={handleExportSales}>
            {isAll ? T('বিক্রয় CSV (সব)', 'Sales CSV (all)') : T(`বিক্রয় CSV (${monthLabel(activeFilter, lang)})`, `Sales CSV (${activeFilter})`)}
          </button>
          <button type="button" className="btn secondary" onClick={handleExportExpenses}>
            {isAll ? T('খরচ CSV (সব)', 'Expenses CSV (all)') : T(`খরচ CSV (${monthLabel(activeFilter, lang)})`, `Expenses CSV (${activeFilter})`)}
          </button>
          <button type="button" className="btn secondary" onClick={handleExportStock}>{T('স্টক CSV', 'Stock CSV')}</button>
          <button type="button" className="btn secondary" onClick={handleExportSuppliers}>{T('সাপ্লায়ার CSV', 'Supplier CSV')}</button>
          <button type="button" className="btn secondary" onClick={handleExportDues}>{T('বাকি কাস্টমার CSV', 'Customer Dues CSV')}</button>
          <button type="button" className="btn secondary" onClick={handleExportLoans}>{T('ঋণ CSV', 'Loans CSV')}</button>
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
