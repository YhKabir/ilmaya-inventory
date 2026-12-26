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
  onGo: (page: ModuleKey | 'dues' | 'loans' | 'charity') => void;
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
  const [activeCharityMonth, setActiveCharityMonth] = React.useState<string | null>(null);
  const [charityInput, setCharityInput] = React.useState('');
  const [selectedMonth, setSelectedMonth] = React.useState<string>('all');

  const isAdminOrManager = isOwner || currentProfile?.role === 'Manager';
  const monthlySummaries = buildMonthlySummaries({ purchases, sales, returns, expenses });
  const activeFilter =
    selectedMonth === 'all' || monthlySummaries.some((m) => m.month === selectedMonth)
      ? selectedMonth
      : 'all';
  const isAll = activeFilter === 'all';
  const activeSummary = !isAll ? monthlySummaries.find((m) => m.month === activeFilter) || null : null;
  const scopeLabel = isAll ? T('সব মাস', 'All months') : monthLabel(activeFilter, lang);

  const viewPurchases = isAll ? totalPurchases : activeSummary?.purchases || 0;
  const viewPurchasedQty = isAll ? totalPurchasedQty : activeSummary?.purchasedQty || 0;
  const viewNetSales = isAll ? netSales : activeSummary?.netSales || 0;
  const viewSoldQty = isAll ? totalSoldQty : activeSummary?.soldQty || 0;
  const viewCogs = isAll ? cogs : activeSummary?.cogs || 0;
  const viewGross = viewNetSales - viewCogs;
  const viewExpenses = isAll
    ? totalExpenses
    : (activeSummary?.operatingExpenses || 0) + (activeSummary?.charityPaid || 0);
  const viewNetProfit = viewGross - viewExpenses;
  const viewPieceDiff = viewPurchasedQty - viewSoldQty;
  const pendingCharity = isAdminOrManager
    ? monthlySummaries.filter((m) => m.charityTarget > 0 && !m.charityDone)
    : [];

  const handleMarkCharityPaid = async (e: React.FormEvent, row: MonthlySummary) => {
    e.preventDefault();
    const label = monthLabel(row.month, lang);
    const amt = num(charityInput);
    if (amt <= 0) {
      toast(T('সঠিক দানের পরিমাণ লিখুন', 'Enter a valid donation amount'));
      return;
    }
    const afterRemaining = Math.max(0, Math.round(row.charityRemaining - amt));
    setDonatingMonth(row.month);
    try {
      await addExpense({
        date: today(),
        category: CHARITY_CATEGORY,
        amount: amt,
        note: `${label} মাসের লাভের ১০% দান ${charityTag(row.month)}`,
      });
      setActiveCharityMonth(null);
      setCharityInput('');
      toast(
        afterRemaining > 0
          ? T(
              `${label}-এর দান (${wholeMoney(amt)}) যুক্ত হয়েছে · বাকি ${wholeMoney(afterRemaining)}`,
              `Donated ${wholeMoney(amt)} for ${label} · ${wholeMoney(afterRemaining)} remaining`
            )
          : T(
              `${label}-এর সম্পূর্ণ দান (${wholeMoney(amt)}) সম্পন্ন হয়েছে`,
              `Full charity (${wholeMoney(amt)}) completed for ${label}`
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
    .filter((x) => isAll || String(x.date || '').slice(0, 7) === activeFilter)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 7);

  const displayName = currentProfile?.name || firebaseUser?.displayName || firebaseUser?.email?.split('@')[0] || '';

  return (
    <div>
      <PageHead
        title={`Welcome to ILMAYA! ${displayName}`.trim()}
        sub={isAll ? T('আপনার ব্যবসার সার্বিক অবস্থা', 'Your business overview') : T(`${scopeLabel} মাসের হিসাব`, `${scopeLabel} overview`)}
        action={
          monthlySummaries.length > 0 ? (
            <select
              className="field"
              value={activeFilter}
              onChange={(e) => setSelectedMonth(e.target.value)}
              style={{ width: 'auto', minWidth: 148, minHeight: 38, fontWeight: 600 }}
            >
              <option value="all">{T('সব মাস (মোট)', 'All months')}</option>
              {monthlySummaries.map((m) => (
                <option key={m.month} value={m.month}>
                  {monthLabel(m.month, lang)}
                </option>
              ))}
            </select>
          ) : undefined
        }
      />

      {pendingCharity.length > 0 ? (
        <div className="mb-3 flex flex-col gap-2">
          {pendingCharity.map((row) => {
            const isEditingCharity = activeCharityMonth === row.month;
            const typedAmt = num(charityInput);
            const previewRemaining = Math.max(0, Math.round(row.charityRemaining - typedAmt));
            return (
              <div
                key={row.month}
                className="rounded-xl border border-[#d8b66a] bg-[#f5e8c9]/65 px-3.5 py-2.5 flex flex-col gap-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[13.5px] leading-snug text-[#30232a]">
                    <b className="text-[#650b2c]">{monthLabel(row.month, lang)}</b>
                    {' — '}
                    {T('লাভের', 'profit')}{' '}
                    <b>{money(row.profitBeforeCharity)}</b>{' '}
                    {T('এর ১০% দান বাকি:', '→ 10% charity due:')}{' '}
                    <b className="text-[#650b2c] text-[15px]">{wholeMoney(row.charityRemaining)}</b>
                    {row.charityPaid > 0 ? (
                      <span className="ml-1.5 text-[12px] text-[#52794b]">
                        ({T(`দেওয়া হয়েছে: ${wholeMoney(row.charityPaid)}`, `donated: ${wholeMoney(row.charityPaid)}`)})
                      </span>
                    ) : null}
                  </div>
                  {!isEditingCharity ? (
                    <div className="flex items-center gap-1.5">
                      {isOwner || hasPerm('expenses') ? (
                        <button
                          type="button"
                          className="btn"
                          style={{ minHeight: 32, padding: '4px 12px', fontSize: 12 }}
                          onClick={() => {
                            setActiveCharityMonth(row.month);
                            setCharityInput(String(row.charityRemaining));
                          }}
                        >
                          {T('দান সম্পন্ন', 'Mark donated')}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="btn secondary"
                        style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                        onClick={() => onGo('charity')}
                      >
                        {T('বিস্তারিত', 'Details')}
                      </button>
                    </div>
                  ) : null}
                </div>

                {isEditingCharity ? (
                  <form
                    onSubmit={(e) => void handleMarkCharityPaid(e, row)}
                    className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#d8b66a]/55"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        className="field"
                        type="number"
                        min="1"
                        step="1"
                        required
                        autoFocus
                        value={charityInput}
                        onChange={(e) => setCharityInput(e.target.value)}
                        placeholder={T('কত টাকা দান?', 'Amount?')}
                        style={{ width: 120, minHeight: 32, padding: '3px 8px', fontSize: 13 }}
                      />
                      <button
                        type="submit"
                        className="btn"
                        disabled={donatingMonth === row.month}
                        style={{ minHeight: 32, padding: '3px 12px', fontSize: 12 }}
                      >
                        {donatingMonth === row.month ? T('সেভ হচ্ছে...', 'Saving...') : T('ওকে', 'OK')}
                      </button>
                      <button
                        type="button"
                        className="btn secondary"
                        style={{ minHeight: 32, padding: '3px 10px', fontSize: 12 }}
                        onClick={() => {
                          setActiveCharityMonth(null);
                          setCharityInput('');
                        }}
                      >
                        {T('বাতিল', 'Cancel')}
                      </button>
                    </div>
                    <div className="text-[12px] text-[#30232a] whitespace-nowrap">
                      {T('বাকি থাকবে:', 'Remaining:')}{' '}
                      <b className={previewRemaining > 0 ? 'text-[#b33b4c]' : 'text-[#52794b]'}>
                        {previewRemaining > 0 ? wholeMoney(previewRemaining) : T('৳0 (সম্পন্ন)', '৳0 (Done)')}
                      </b>
                    </div>
                  </form>
                ) : null}
              </div>
            );
          })}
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

      <div className="stats">
        <StatCard
          label={T('মোট ক্রয়', 'Total purchases')}
          value={money(viewPurchases)}
          note={isAll ? T(`${viewPurchasedQty} পিস · সকল ইনভয়েস`, `${viewPurchasedQty} pcs · All invoices`) : T(`${viewPurchasedQty} পিস · ${scopeLabel}`, `${viewPurchasedQty} pcs · ${scopeLabel}`)}
        />
        <StatCard
          label={T('মোট বিক্রয়', 'Net sales')}
          value={money(viewNetSales)}
          note={isAll ? T(`${viewSoldQty} পিস · রিটার্ন বাদে`, `${viewSoldQty} pcs · After returns`) : T(`${viewSoldQty} পিস · ${scopeLabel}`, `${viewSoldQty} pcs · ${scopeLabel}`)}
        />
        <StatCard label={T('বর্তমান স্টকের মূল্য', 'Current stock value')} value={money(totalStockVal)} note="Weighted average cost" />
        <StatCard
          label={T('নেট লাভ', 'Net profit')}
          value={money(viewNetProfit)}
          note={isAll ? 'Gross profit − expenses' : scopeLabel}
        />
      </div>

      <div className="stats">
        <StatCard label={T('হাতে ক্যাশ', 'Cash in hand')} value={money(cashInHand)} note={T(`পুঁজি ${money(initialCapital)}`, `Capital ${money(initialCapital)}`)} />
        <StatCard label={T('কাস্টমার বাকি', 'Customer due')} value={money(totalCustomerDue)} note={T('বাকি পাওনা', 'Receivables')} />
        <StatCard label={T('সাপ্লায়ার বকেয়া', 'Supplier due')} value={money(totalSupplierDue)} note={T('সাপ্লায়ারকে দেয়', 'Payables')} />
        <StatCard label={T('মোট বর্তমান সম্পদ', 'Total assets')} value={money(totalAssets)} note={T('ক্যাশ + বাকি + স্টক', 'Cash + dues + stock')} />
      </div>

      <div className="stats">
        <StatCard label={T('মোট স্টক ইউনিট', 'Stock units')} value={totalStockUnits} note={T('সব পণ্য ও ভ্যারিয়েন্ট', 'All products & variants')} />
        <StatCard label={T('গ্রস লাভ', 'Gross profit')} value={money(viewGross)} note={scopeLabel} />
        <StatCard label={T('পরিচালন খরচ', 'Operating expenses')} value={money(viewExpenses)} note={scopeLabel} />
        <StatCard label={T('শুরুর পুঁজি', 'Opening capital')} value={money(initialCapital)} />
      </div>

      <div className="panel" style={{ padding: '14px 16px' }}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <h3 style={{ margin: 0, fontSize: 14 }}>
            {isAll
              ? T('পণ্য পিস হিসাব', 'Piece summary')
              : T(`পণ্য পিস হিসাব — ${scopeLabel}`, `Piece summary — ${scopeLabel}`)}
          </h3>
          {!isAll ? (
            <button
              type="button"
              className="text-link"
              style={{ fontSize: 12 }}
              onClick={() => setSelectedMonth('all')}
            >
              {T('সব মাস দেখুন', 'Show all months')}
            </button>
          ) : null}
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-[#fff8f0] border border-[#650b2c]/12 px-2 py-2.5">
            <div className="text-[11px] text-[#6d4e5a]">{T('মোট আনা', 'Brought in')}</div>
            <div className="mt-0.5 text-[17px] font-bold text-[#3a071b]">
              {viewPurchasedQty} <span className="text-[12px] font-medium">{T('পিস', 'pcs')}</span>
            </div>
            <div className="mt-0.5 text-[11px] text-[#897b7e]">{money(viewPurchases)}</div>
          </div>
          <div className="rounded-xl bg-[#fff8f0] border border-[#650b2c]/12 px-2 py-2.5">
            <div className="text-[11px] text-[#6d4e5a]">{T('মোট সেল', 'Sold')}</div>
            <div className="mt-0.5 text-[17px] font-bold text-[#650b2c]">
              {viewSoldQty} <span className="text-[12px] font-medium">{T('পিস', 'pcs')}</span>
            </div>
            <div className="mt-0.5 text-[11px] text-[#897b7e]">{money(viewNetSales)}</div>
          </div>
          <div className="rounded-xl bg-[#fff8f0] border border-[#d8b66a]/60 px-2 py-2.5">
            <div className="text-[11px] text-[#6d4e5a]">
              {isAll ? T('বাকি আছে', 'Remaining') : T('আনা − সেল', 'In − Sold')}
            </div>
            <div className={`mt-0.5 text-[17px] font-bold ${!isAll && viewPieceDiff < 0 ? 'text-[#b33b4c]' : 'text-[#2e7d32]'}`}>
              {isAll ? totalStockUnits : `${viewPieceDiff >= 0 ? '+' : ''}${viewPieceDiff}`}{' '}
              <span className="text-[12px] font-medium">{T('পিস', 'pcs')}</span>
            </div>
            <div className="mt-0.5 text-[11px] text-[#897b7e]">
              {isAll ? money(totalStockVal) : T(`স্টক: ${totalStockUnits} পিস`, `Stock: ${totalStockUnits}`)}
            </div>
          </div>
        </div>
      </div>

      {monthlySummaries.length > 0 ? (
        <div className="panel" style={{ padding: '14px 16px' }}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 style={{ margin: 0, fontSize: 15 }}>
              {T('প্রতি মাসের হিসাব', 'Monthly breakdown')}
            </h3>
            <span className="text-[12px] text-[#897b7e]">
              {T('মাসে ক্লিক করে আলাদা হিসাব দেখুন', 'Tap a month to filter')}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {monthlySummaries.map((m) => {
              const selected = activeFilter === m.month;
              const mExpenses = m.operatingExpenses + m.charityPaid;
              return (
                <button
                  key={m.month}
                  type="button"
                  onClick={() => setSelectedMonth(selected ? 'all' : m.month)}
                  className={`text-left rounded-xl border p-3 transition cursor-pointer ${
                    selected
                      ? 'border-[#650b2c] bg-[#f5e8c9]/45 shadow-sm'
                      : 'border-[#eadfe0] bg-[#fffdf9] hover:border-[#d8b66a]'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2 mb-2">
                    <b className="text-[14.5px] text-[#650b2c]">{monthLabel(m.month, lang)}</b>
                    <b className={`text-[13px] whitespace-nowrap ${m.netProfitAfterCharity >= 0 ? 'text-[#52794b]' : 'text-[#b33b4c]'}`}>
                      {T('লাভ:', 'Profit:')} {money(m.netProfitAfterCharity)}
                    </b>
                  </div>

                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[12.5px]">
                    <div className="flex justify-between gap-1.5">
                      <span className="text-[#897b7e]">{T('পণ্য আনা', 'In')}</span>
                      <b className="text-[#30232a] whitespace-nowrap">
                        {m.purchasedQty} {T('পিস', 'pcs')}
                      </b>
                    </div>
                    <div className="flex justify-between gap-1.5">
                      <span className="text-[#897b7e]">{T('বিক্রি', 'Sold')}</span>
                      <b className="text-[#650b2c] whitespace-nowrap">
                        {m.soldQty} {T('পিস', 'pcs')}
                      </b>
                    </div>
                    <div className="flex justify-between gap-1.5">
                      <span className="text-[#897b7e]">{T('ক্রয় টাকা', 'Purchase')}</span>
                      <b className="text-[#30232a] whitespace-nowrap">{money(m.purchases)}</b>
                    </div>
                    <div className="flex justify-between gap-1.5">
                      <span className="text-[#897b7e]">{T('বিক্রয় টাকা', 'Sales')}</span>
                      <b className="text-[#650b2c] whitespace-nowrap">{money(m.netSales)}</b>
                    </div>
                    <div className="flex justify-between gap-1.5">
                      <span className="text-[#897b7e]">{T('খরচ', 'Expenses')}</span>
                      <b className="text-[#b33b4c] whitespace-nowrap">{money(mExpenses)}</b>
                    </div>
                    <div className="flex justify-between gap-1.5">
                      <span className="text-[#897b7e]">{T('১০% দান', '10% charity')}</span>
                      <b className={`whitespace-nowrap ${m.charityDone ? 'text-[#52794b]' : 'text-[#b33b4c]'}`}>
                        {wholeMoney(m.charityTarget)}
                      </b>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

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
