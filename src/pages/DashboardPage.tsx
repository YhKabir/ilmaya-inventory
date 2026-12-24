import React from 'react';
import { useApp } from '../AppContext';
import { DataTable, PageHead, StatCard } from '../components/ui';
import type { ModuleKey } from '../types';
import {
  buildMonthlySummaries,
  calcSupplierDue,
  CHARITY_CATEGORY,
  charityTag,
  dateFmt,
  money,
  monthLabel,
  num,
  productAvgCost,
  productMinStock,
  productStock,
  today,
  wholeMoney,
  type MonthlySummary,
} from '../utils';

export function DashboardPage({
  onGo,
  onOpenPurchase,
  onOpenSale,
}: {
  onGo: (page: ModuleKey | 'dues' | 'loans') => void;
  onOpenPurchase: () => void;
  onOpenSale: () => void;
}) {
  const {
    T,
    lang,
    products,
    suppliers,
    purchases,
    supplierPayments,
    sales,
    returns,
    expenses,
    customerDues,
    loans,
    settings,
    isOwner,
    importJuneSummary,
    toast,
    firebaseUser,
    currentProfile,
    hasPerm,
    addExpense,
  } = useApp();

  const totalPurchases = purchases.reduce((a, x) => a + num(x.total), 0);
  const netSales =
    sales.reduce((a, x) => a + num(x.net), 0) -
    returns.filter((x) => x.type === 'sale').reduce((a, x) => a + num(x.amount), 0);
  const cogs =
    sales.reduce((a, x) => a + num(x.cogs), 0) -
    returns.filter((x) => x.type === 'sale' && x.restock).reduce((a, x) => a + num(x.cost), 0);
  const gross = netSales - cogs;
  const totalExpenses = expenses.reduce((a, x) => a + num(x.amount), 0);
  const totalStockUnits = products.reduce((a, p) => a + productStock(p), 0);
  const totalPurchasedQty = Math.max(
    0,
    purchases.reduce(
      (a, p) => a + (Array.isArray(p.lines) ? p.lines.reduce((s, l) => s + num(l.qty), 0) : 0),
      0
    ) - returns.filter((r) => r.type === 'purchase').reduce((a, r) => a + num(r.qty), 0)
  );
  const totalSoldQty = Math.max(
    0,
    sales.reduce(
      (a, s) =>
        a +
        (Array.isArray(s.lines) && s.lines.length
          ? s.lines.reduce((sum, l) => sum + num(l.qty), 0)
          : num(s.qty)),
      0
    ) - returns.filter((r) => r.type === 'sale').reduce((a, r) => a + num(r.qty), 0)
  );
  const totalStockVal = products.reduce((a, p) => a + productStock(p) * productAvgCost(p), 0);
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
  const initialCapital =
    num(settings.initialCapital) || (suppliers.some((s) => s.id === 'sup_shafiq_cloth') ? 8150 : 0);
  const cashInHand =
    initialCapital +
    netSales -
    totalPurchases +
    totalSupplierDue -
    totalCustomerDue -
    totalExpenses +
    remainingLoansTaken -
    remainingLoansGiven;
  const totalAssets = cashInHand + totalCustomerDue + remainingLoansGiven + totalStockVal;
  const canImportJune =
    (isOwner || (hasPerm('products') && hasPerm('purchases') && hasPerm('sales'))) &&
    !suppliers.some((s) => s.id === 'sup_shafiq_cloth');
  const [importing, setImporting] = React.useState(false);
  const [donatingMonth, setDonatingMonth] = React.useState<string | null>(null);

  const isAdminOrManager = isOwner || currentProfile?.role === 'Manager';
  const monthlySummaries = buildMonthlySummaries({ purchases, sales, returns, expenses });
  const pendingCharity = isAdminOrManager
    ? monthlySummaries.filter((m) => m.charityTarget > 0 && !m.charityDone)
    : [];
  const [selectedMonth, setSelectedMonth] = React.useState<string>('');
  const activeMonth =
    monthlySummaries.find((m) => m.month === selectedMonth) || monthlySummaries[0] || null;

  const handleMarkCharityPaid = async (row: MonthlySummary) => {
    const label = monthLabel(row.month, lang);
    const amt = row.charityRemaining;
    if (
      !window.confirm(
        T(
          `${label} মাসের লাভের ১০% দান হিসেবে ${wholeMoney(amt)} খরচের খাতায় যোগ করবেন?`,
          `Record ${wholeMoney(amt)} as 10% charity expense for ${label}?`
        )
      )
    ) {
      return;
    }
    setDonatingMonth(row.month);
    try {
      await addExpense({
        date: today(),
        category: CHARITY_CATEGORY,
        amount: amt,
        note: `${label} মাসের লাভের ১০% দান ${charityTag(row.month)}`,
      });
      toast(
        T(
          `${label}-এর দান (${wholeMoney(amt)}) খরচের খাতায় যুক্ত হয়েছে`,
          `Charity (${wholeMoney(amt)}) added to expenses for ${label}`
        )
      );
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setDonatingMonth(null);
    }
  };

  const handleImportJune = async () => {
    if (!window.confirm(T('জুন মাসের কনফার্ম করা পুরো হিসাব (৩ সাপ্লায়ার, ৪ চালান, ৫ পিস স্টক, ৪ কাস্টমার বাকি ৳১০,৯০০ ও পুঁজি ৳৮,১৫০) যোগ করবেন?', 'Import the verified June summary?'))) return;
    setImporting(true);
    try {
      const res = await importJuneSummary();
      toast(
        res.capitalSaved
          ? T('জুন মাসের পুরো হিসাব সফলভাবে যুক্ত হয়েছে!', 'June summary imported successfully!')
          : T('হিসাব যুক্ত হয়েছে! পুঁজি ৳৮,১৫০ হিসেবে হিসাব হচ্ছে।', 'Summary imported! Capital set to ৳8,150.')
      );
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setImporting(false);
    }
  };

  const activeVariantsCount = products
    .filter((p) => p.active)
    .reduce((a, p) => a + (p.variants?.length || 0), 0);

  const lowItems: Array<{ label: string; stock: number }> = [];
  products
    .filter((p) => p.active)
    .forEach((p) => {
      if (p.variants && p.variants.length) {
        p.variants
          .filter((v) => num(v.stock) <= num(v.minStock))
          .forEach((v) => lowItems.push({ label: `${p.name} · ${v.color}/${v.size}`, stock: num(v.stock) }));
      } else if (productStock(p) <= productMinStock(p)) {
        lowItems.push({ label: p.name, stock: productStock(p) });
      }
    });

  const recent = [
    ...sales.map((x) => ({ id: x.id, kind: 'sale' as const, date: x.date, ref: x.invoice, amount: x.net })),
    ...purchases.map((x) => ({ id: x.id, kind: 'purchase' as const, date: x.date, ref: x.invoice, amount: x.total })),
    ...returns.map((x) => ({ id: x.id, kind: 'return' as const, date: x.date, ref: x.ref, amount: x.amount })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 7);

  const displayName = currentProfile?.name || firebaseUser?.displayName || firebaseUser?.email?.split('@')[0] || '';

  return (
    <div>
      <PageHead
        title={`Welcome to ILMAYA! ${displayName}`.trim()}
        sub={T('আপনার ব্যবসার সার্বিক অবস্থা', 'Your business overview')}
      />

      {pendingCharity.length > 0 ? (
        <div className="mb-3 flex flex-col gap-2">
          {pendingCharity.map((row) => (
            <div
              key={row.month}
              className="rounded-xl border border-[#d8b66a] bg-[#f5e8c9]/65 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="text-[13.5px] leading-snug text-[#30232a]">
                <b className="text-[#650b2c]">{monthLabel(row.month, lang)}</b>
                {' — '}
                {T('লাভের', 'profit')}{' '}
                <b>{money(row.profitBeforeCharity)}</b>{' '}
                {T('এর ১০% দান:', '→ 10% charity:')}{' '}
                <b className="text-[#650b2c] text-[15px]">{wholeMoney(row.charityRemaining)}</b>
                {row.charityPaid > 0 ? (
                  <span className="ml-1.5 text-[12px] text-[#52794b]">
                    ({T(`আগে দেওয়া: ${wholeMoney(row.charityPaid)}`, `paid: ${wholeMoney(row.charityPaid)}`)})
                  </span>
                ) : null}
              </div>
              {isOwner || hasPerm('expenses') ? (
                <button
                  type="button"
                  className="btn"
                  disabled={donatingMonth === row.month}
                  style={{ minHeight: 32, padding: '4px 12px', fontSize: 12 }}
                  onClick={() => void handleMarkCharityPaid(row)}
                >
                  {donatingMonth === row.month
                    ? T('যুক্ত হচ্ছে...', 'Saving...')
                    : T('দান সম্পন্ন', 'Mark donated')}
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      <div className="dashboard-quick-actions">
        <button
          type="button"
          className="quick-action purchase"
          onClick={onOpenPurchase}
          disabled={!hasPerm('purchases')}
          style={{ opacity: hasPerm('purchases') ? 1 : 0.5 }}
        >
          <span>＋</span>
          <b>{T('ক্রয়', 'Purchase')}</b>
        </button>
        <button
          type="button"
          className="quick-action sale"
          onClick={onOpenSale}
          disabled={!hasPerm('sales')}
          style={{ opacity: hasPerm('sales') ? 1 : 0.5 }}
        >
          <span>＋</span>
          <b>{T('বিক্রি', 'Sale')}</b>
        </button>
      </div>

      {canImportJune ? (
        <div className="panel" style={{ borderColor: '#d8b66a', background: '#fffaf0' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div>
              <h3 style={{ margin: '0 0 4px' }}>{T('জুন মাসের কনফার্ম করা হিসাব একবারেই যোগ করুন', 'Import verified June summary')}</h3>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                {T(
                  'পুঁজি ৳৮,১৫০ · ক্রয় ৳২১,৬৫০ · বিক্রি ৳২৫,৩০০ · স্টক ৫ পিস (৳২,৩৯৮) · বাকি ৳১০,৯০০ · ক্যাশ ৳৯০০ · লাভ ৳৬,০৪৮',
                  'Capital ৳8,150 · Purchases ৳21,650 · Sales ৳25,300 · Stock 5 pcs · Dues ৳10,900 · Cash ৳900 · Profit ৳6,048'
                )}
              </p>
            </div>
            <button type="button" className="btn" disabled={importing} onClick={() => void handleImportJune()}>
              {importing ? T('যোগ হচ্ছে...', 'Importing...') : T('হিসাব যোগ করুন', 'Import summary')}
            </button>
          </div>
        </div>
      ) : null}

      <div className="panel" style={{ padding: '14px 16px' }}>
        <h3 style={{ margin: '0 0 10px', fontSize: 14 }}>
          {T('পণ্য পিস হিসাব (শুরু থেকে এখন পর্যন্ত)', 'Piece summary (all time)')}
        </h3>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-[#fff8f0] border border-[#650b2c]/12 px-2 py-2.5">
            <div className="text-[11px] text-[#6d4e5a]">{T('মোট আনা', 'Brought in')}</div>
            <div className="mt-0.5 text-[17px] font-bold text-[#3a071b]">{totalPurchasedQty} <span className="text-[12px] font-medium">{T('পিস', 'pcs')}</span></div>
          </div>
          <div className="rounded-xl bg-[#fff8f0] border border-[#650b2c]/12 px-2 py-2.5">
            <div className="text-[11px] text-[#6d4e5a]">{T('মোট সেল', 'Sold')}</div>
            <div className="mt-0.5 text-[17px] font-bold text-[#650b2c]">{totalSoldQty} <span className="text-[12px] font-medium">{T('পিস', 'pcs')}</span></div>
          </div>
          <div className="rounded-xl bg-[#fff8f0] border border-[#d8b66a]/60 px-2 py-2.5">
            <div className="text-[11px] text-[#6d4e5a]">{T('বাকি আছে', 'Remaining')}</div>
            <div className="mt-0.5 text-[17px] font-bold text-[#2e7d32]">{totalStockUnits} <span className="text-[12px] font-medium">{T('পিস', 'pcs')}</span></div>
          </div>
        </div>
      </div>

      {activeMonth ? (
        <div className="panel" style={{ padding: '14px 16px' }}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <h3 style={{ margin: 0, fontSize: 14 }}>
              {T('মাসিক হিসাব ও ১০% দান', 'Monthly summary & 10% charity')}
            </h3>
            <div className="flex items-center gap-2">
              <select
                className="field"
                value={activeMonth.month}
                onChange={(e) => setSelectedMonth(e.target.value)}
                style={{ minHeight: 32, padding: '3px 8px', fontSize: 12.5, width: 'auto' }}
              >
                {monthlySummaries.map((m) => (
                  <option key={m.month} value={m.month}>
                    {monthLabel(m.month, lang)}
                  </option>
                ))}
              </select>
              {hasPerm('reports') ? (
                <button
                  type="button"
                  className="btn secondary"
                  style={{ minHeight: 32, padding: '3px 10px', fontSize: 12 }}
                  onClick={() => onGo('reports')}
                >
                  {T('সব মাস', 'All months')}
                </button>
              ) : null}
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
            <div className="rounded-xl bg-[#fff8f0] border border-[#eadfe0] px-2 py-2">
              <div className="text-[11px] text-[#897b7e]">{T('মাল কিনা', 'Purchases')}</div>
              <div className="mt-0.5 text-[14px] font-bold text-[#30232a]">{money(activeMonth.purchases)}</div>
              <div className="text-[11px] text-[#897b7e]">{activeMonth.purchasedQty} {T('পিস', 'pcs')}</div>
            </div>
            <div className="rounded-xl bg-[#fff8f0] border border-[#eadfe0] px-2 py-2">
              <div className="text-[11px] text-[#897b7e]">{T('মোট সেল', 'Net sales')}</div>
              <div className="mt-0.5 text-[14px] font-bold text-[#650b2c]">{money(activeMonth.netSales)}</div>
              <div className="text-[11px] text-[#897b7e]">{activeMonth.soldQty} {T('পিস', 'pcs')}</div>
            </div>
            <div className="rounded-xl bg-[#fff8f0] border border-[#eadfe0] px-2 py-2">
              <div className="text-[11px] text-[#897b7e]">{T('মাসিক খরচ', 'Expenses')}</div>
              <div className="mt-0.5 text-[14px] font-bold text-[#b33b4c]">{money(activeMonth.operatingExpenses)}</div>
              <div className="text-[11px] text-[#897b7e]">{T('দান বাদে', 'Excl. charity')}</div>
            </div>
            <div className="rounded-xl bg-[#fff8f0] border border-[#eadfe0] px-2 py-2">
              <div className="text-[11px] text-[#897b7e]">{T('মাসিক লাভ', 'Profit')}</div>
              <div className={`mt-0.5 text-[14px] font-bold ${activeMonth.profitBeforeCharity >= 0 ? 'text-[#52794b]' : 'text-[#b33b4c]'}`}>
                {money(activeMonth.profitBeforeCharity)}
              </div>
              <div className="text-[11px] text-[#897b7e]">{T('দানের আগে', 'Before charity')}</div>
            </div>
            <div className="col-span-2 sm:col-span-1 rounded-xl bg-[#f5e8c9]/55 border border-[#d8b66a] px-2 py-2">
              <div className="text-[11px] text-[#650b2c]">{T('১০% দান', '10% charity')}</div>
              <div className="mt-0.5 text-[14px] font-bold text-[#650b2c]">{wholeMoney(activeMonth.charityTarget)}</div>
              <div className={`text-[11px] font-semibold ${activeMonth.charityDone ? 'text-[#52794b]' : 'text-[#b33b4c]'}`}>
                {activeMonth.charityTarget <= 0
                  ? T('লাভ নেই', 'No profit')
                  : activeMonth.charityDone
                  ? T('সম্পন্ন', 'Donated')
                  : T(`বাকি ${wholeMoney(activeMonth.charityRemaining)}`, `Due ${wholeMoney(activeMonth.charityRemaining)}`)}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <div className="stats">
        <StatCard label={T('মোট ক্রয়', 'Total purchases')} value={money(totalPurchases)} note={T('সকল ক্রয় ইনভয়েস', 'All purchase invoices')} />
        <StatCard label={T('মোট বিক্রয়', 'Net sales')} value={money(netSales)} note={T('রিটার্ন বাদে', 'After returns')} />
        <StatCard label={T('বর্তমান স্টকের মূল্য', 'Current stock value')} value={money(totalStockVal)} note="Weighted average cost" />
        <StatCard label={T('নেট লাভ', 'Net profit')} value={money(gross - totalExpenses)} note="Gross profit − expenses" />
      </div>

      <div className="stats">
        <StatCard label={T('হাতে ক্যাশ', 'Cash in hand')} value={money(cashInHand)} note={T(`পুঁজি ${money(initialCapital)}`, `Capital ${money(initialCapital)}`)} />
        <StatCard label={T('কাস্টমার বাকি', 'Customer due')} value={money(totalCustomerDue)} note={T('বাকি পাওনা', 'Receivables')} />
        <StatCard label={T('সাপ্লায়ার বকেয়া', 'Supplier due')} value={money(totalSupplierDue)} note={T('সাপ্লায়ারকে দেয়', 'Payables')} />
        <StatCard label={T('মোট বর্তমান সম্পদ', 'Total assets')} value={money(totalAssets)} note={T('ক্যাশ + বাকি + স্টক', 'Cash + dues + stock')} />
      </div>

      <div className="stats">
        <StatCard label={T('মোট স্টক ইউনিট', 'Stock units')} value={totalStockUnits} note={T('সব পণ্য ও ভ্যারিয়েন্ট', 'All products & variants')} />
        <StatCard label={T('গ্রস লাভ', 'Gross profit')} value={money(gross)} />
        <StatCard label={T('পরিচালন খরচ', 'Operating expenses')} value={money(totalExpenses)} />
        <StatCard label={T('শুরুর পুঁজি', 'Opening capital')} value={money(initialCapital)} />
      </div>

      <div className="grid-2">
        <div className="panel">
          <h3>{T('স্টকের সারাংশ', 'Stock summary')}</h3>
          <div className="summary-row">
            <span>{T('মোট পণ্য ডিজাইন', 'Product designs')}</span>
            <b>{products.length}</b>
          </div>
          <div className="summary-row">
            <span>{T('বিক্রয়যোগ্য ভ্যারিয়েন্ট', 'Active variants')}</span>
            <b>{activeVariantsCount}</b>
          </div>
          <div className="summary-row">
            <span>{T('কম স্টক / শেষ', 'Low stock')}</span>
            <b className={lowItems.length ? 'danger-text' : ''}>{lowItems.length}</b>
          </div>
          <div className="summary-row">
            <span>{T('মোট সাপ্লায়ার', 'Suppliers')}</span>
            <b>{suppliers.length}</b>
          </div>
          <div className="quick-actions" style={{ marginTop: 12 }}>
            {hasPerm('products') ? (
              <button type="button" className="btn secondary" onClick={() => onGo('products')}>
                {T('স্টক দেখুন', 'View stock')}
              </button>
            ) : null}
            {(hasPerm('sales') || hasPerm('dashboard') || hasPerm('reports')) ? (
              <button type="button" className="btn" onClick={() => onGo('dues')}>
                {T('বাকি ও ক্যাশ দেখুন', 'View dues & cash')}
              </button>
            ) : null}
          </div>
        </div>

        <div className="panel">
          <h3>{T('কম স্টকের সতর্কতা', 'Low stock alerts')}</h3>
          {lowItems.length ? (
            lowItems.slice(0, 6).map((item, i) => (
              <div className="summary-row" key={i}>
                <span>{item.label}</span>
                <b className="danger-text">{item.stock}</b>
              </div>
            ))
          ) : (
            <p className="muted">{T('সব পণ্যের স্টক ঠিক আছে।', 'All stock levels look good.')}</p>
          )}
        </div>
      </div>

      <div className="panel">
        <h3>{T('সাম্প্রতিক কার্যক্রম', 'Recent activity')}</h3>
        <DataTable
          headers={[T('ধরন', 'Type'), T('তারিখ', 'Date'), T('রেফারেন্স', 'Reference'), T('পরিমাণ', 'Amount')]}
          isEmpty={recent.length === 0}
          emptyText={T('এখনো কোনো তথ্য নেই', 'No records yet')}
        >
          {recent.map((x) => (
            <tr key={`${x.kind}-${x.id}`}>
              <td>{x.kind === 'sale' ? T('বিক্রয়', 'Sale') : x.kind === 'purchase' ? T('ক্রয়', 'Purchase') : T('রিটার্ন', 'Return')}</td>
              <td>{dateFmt(x.date, lang)}</td>
              <td>{x.ref || '—'}</td>
              <td>{money(x.amount)}</td>
            </tr>
          ))}
        </DataTable>
      </div>
    </div>
  );
}
