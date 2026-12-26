import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useApp } from '../AppContext';
import { DataTable, Modal, NameAutocomplete, PageHead, StatCard, type NameAutocompleteOption } from '../components/ui';
import type { CustomerDue, Sale } from '../types';
import { calcSupplierDue, dateFmt, money, num, productAvgCost, productStock, today } from '../utils';

interface UnifiedCustomerRow {
  key: string;
  name: string;
  phone: string;
  totalQty: number;
  totalPurchased: number;
  orderCount: number;
  orders: Sale[];
  dueRecords: CustomerDue[];
  dueTotal: number;
  duePaid: number;
  dueRemaining: number;
  lastDate: string;
  isWalkIn: boolean;
}

export function CustomerDuesPage() {
  const {
    T,
    lang,
    customerDues,
    products,
    suppliers,
    purchases,
    supplierPayments,
    sales,
    returns,
    expenses,
    loans,
    settings,
    isOwner,
    hasPerm,
    saveCustomerDue,
    collectCustomerDue,
    deleteCustomerDue,
    saveInitialCapital,
    importJuneSummary,
    toast,
  } = useApp();

  const [editing, setEditing] = useState<CustomerDue | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [collecting, setCollecting] = useState<CustomerDue | null>(null);
  const [collectAmt, setCollectAmt] = useState('');
  const [importing, setImporting] = useState(false);
  const [capInput, setCapInput] = useState(String(num(settings.initialCapital || 0)));
  const [showCapModal, setShowCapModal] = useState(false);

  const [filter, setFilter] = useState<'all' | 'due' | 'paid'>('all');
  const [query, setQuery] = useState('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [saleDetail, setSaleDetail] = useState<Sale | null>(null);

  const [form, setForm] = useState({
    customer: '',
    phone: '',
    date: today(),
    totalAmount: '',
    paidAmount: '0',
    note: '',
  });

  const canImport = (isOwner || (hasPerm('products') && hasPerm('purchases') && hasPerm('sales'))) &&
    !suppliers.some((s) => s.id === 'sup_shafiq_cloth');

  const totalCustomerDue = customerDues.reduce((a, d) => a + Math.max(0, num(d.totalAmount) - num(d.paidAmount)), 0);
  const totalCollected = customerDues.reduce((a, d) => a + num(d.paidAmount), 0);
  const totalPurchases = purchases.reduce((a, x) => a + num(x.total), 0);
  const netSales =
    sales.reduce((a, x) => a + num(x.net), 0) -
    returns.filter((x) => x.type === 'sale').reduce((a, x) => a + num(x.amount), 0);
  const totalExpenses = expenses.reduce((a, x) => a + num(x.amount), 0);
  const totalSupplierDue = suppliers.reduce(
    (a, s) => a + calcSupplierDue(s.id, suppliers, purchases, supplierPayments, returns),
    0
  );
  const remainingLoansTaken = loans
    .filter((l) => l.direction !== 'given')
    .reduce((a, l) => a + Math.max(0, num(l.totalAmount) - num(l.paidAmount)), 0);
  const remainingLoansGiven = loans
    .filter((l) => l.direction === 'given')
    .reduce((a, l) => a + Math.max(0, num(l.totalAmount) - num(l.paidAmount)), 0);
  const totalStockVal = products.reduce((a, p) => a + productStock(p) * productAvgCost(p), 0);
  const initialCapital = num(settings.initialCapital) || (suppliers.some((s) => s.id === 'sup_shafiq_cloth') ? 8150 : 0);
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
  const activeDueRecordsCount = customerDues.filter((d) => num(d.totalAmount) - num(d.paidAmount) > 0).length;

  // Build unified customer directory merging sales (net of sale returns) and customerDues
  const allCustomers = useMemo<UnifiedCustomerRow[]>(() => {
    const map = new Map<string, UnifiedCustomerRow>();
    const walkInLabel = T('সাধারণ ক্রেতা', 'Walk-in customer');

    const getOrCreate = (rawName: string, isWalkIn = false): UnifiedCustomerRow => {
      const displayName = rawName || walkInLabel;
      const key = isWalkIn ? '__walk_in__' : displayName.toLowerCase();
      let row = map.get(key);
      if (!row) {
        row = {
          key,
          name: displayName,
          phone: '',
          totalQty: 0,
          totalPurchased: 0,
          orderCount: 0,
          orders: [],
          dueRecords: [],
          dueTotal: 0,
          duePaid: 0,
          dueRemaining: 0,
          lastDate: '',
          isWalkIn,
        };
        map.set(key, row);
      }
      return row;
    };

    sales.forEach((s) => {
      const rawName = (s.customer || '').trim();
      const row = getOrCreate(rawName, !rawName);
      const saleReturns = returns.filter((r) => r.type === 'sale' && r.saleId === s.id);
      const retQty = saleReturns.reduce((a, r) => a + num(r.qty), 0);
      const retAmt = saleReturns.reduce((a, r) => a + num(r.amount), 0);
      row.totalQty = Math.max(0, row.totalQty + num(s.qty) - retQty);
      row.totalPurchased = Math.max(0, row.totalPurchased + num(s.net) - retAmt);
      row.orderCount += 1;
      row.orders.push(s);
      if (s.date && s.date > row.lastDate) row.lastDate = s.date;
    });

    customerDues.forEach((d) => {
      const rawName = (d.customer || '').trim();
      if (!rawName) return;
      const row = getOrCreate(rawName, false);
      const total = num(d.totalAmount);
      const paid = num(d.paidAmount);
      const rem = Math.max(0, total - paid);
      row.dueRecords.push(d);
      row.dueTotal += total;
      row.duePaid += paid;
      row.dueRemaining += rem;
      if (!row.phone && d.phone) row.phone = d.phone.trim();
      if (d.date && d.date > row.lastDate) row.lastDate = d.date;
    });

    return [...map.values()].sort((a, b) => {
      if ((a.dueRemaining > 0) !== (b.dueRemaining > 0)) return a.dueRemaining > 0 ? -1 : 1;
      if (a.dueRemaining !== b.dueRemaining) return b.dueRemaining - a.dueRemaining;
      if (a.isWalkIn !== b.isWalkIn) return a.isWalkIn ? 1 : -1;
      return b.totalPurchased - a.totalPurchased || a.name.localeCompare(b.name);
    });
  }, [sales, returns, customerDues, T]);

  const dueCustomerCount = allCustomers.filter((c) => c.dueRemaining > 0).length;
  const paidCustomerCount = allCustomers.filter((c) => c.dueRemaining <= 0).length;
  const customerDueOptions: NameAutocompleteOption[] = allCustomers
    .filter((c) => !c.isWalkIn)
    .map((c) => ({
      id: c.key,
      name: c.name,
      sub: c.phone || undefined,
      meta: c.dueRemaining > 0 ? `${T('বাকি', 'Due')} ${money(c.dueRemaining)}` : T('পুরাতন', 'Existing'),
      tone: c.dueRemaining > 0 ? 'danger' : 'success',
    }));

  const visibleCustomers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allCustomers.filter((c) => {
      if (filter === 'due' && c.dueRemaining <= 0) return false;
      if (filter === 'paid' && c.dueRemaining > 0) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.dueRecords.some((d) => (d.note || '').toLowerCase().includes(q))
      );
    });
  }, [allCustomers, filter, query]);

  const openNew = () => {
    setEditing(null);
    setForm({ customer: '', phone: '', date: today(), totalAmount: '', paidAmount: '0', note: '' });
    setShowAdd(true);
  };

  const openNewForCustomer = (c: UnifiedCustomerRow) => {
    setEditing(null);
    setForm({
      customer: c.isWalkIn ? '' : c.name,
      phone: c.phone || '',
      date: today(),
      totalAmount: '',
      paidAmount: '0',
      note: '',
    });
    setShowAdd(true);
  };

  const openEdit = (d: CustomerDue) => {
    setEditing(d);
    setForm({
      customer: d.customer,
      phone: d.phone,
      date: d.date || today(),
      totalAmount: String(d.totalAmount),
      paidAmount: String(d.paidAmount),
      note: d.note,
    });
    setShowAdd(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveCustomerDue({
        id: editing?.id,
        customer: form.customer,
        phone: form.phone,
        date: form.date,
        totalAmount: num(form.totalAmount),
        paidAmount: num(form.paidAmount),
        note: form.note,
      });
      setShowAdd(false);
      toast(T('বাকি হিসাব সংরক্ষিত হয়েছে', 'Customer due saved'));
    } catch (err) {
      toast((err as Error).message);
    }
  };

  const handleCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collecting) return;
    try {
      await collectCustomerDue(collecting, num(collectAmt));
      setCollecting(null);
      setCollectAmt('');
      toast(T('টাকা আদায় যুক্ত হয়েছে', 'Payment recorded'));
    } catch (err) {
      toast((err as Error).message);
    }
  };

  const handleDelete = async (d: CustomerDue) => {
    if (!window.confirm(T(`${d.customer}-এর রেকর্ড মুছে ফেলবেন?`, `Delete due record for ${d.customer}?`))) return;
    try {
      await deleteCustomerDue(d.id);
      toast(T('রেকর্ড মুছে ফেলা হয়েছে', 'Record deleted'));
    } catch (err) {
      toast((err as Error).message);
    }
  };

  const handleImportJune = async () => {
    if (!window.confirm(T('জুন মাসের কনফার্ম করা পুরো হিসাব (৩ সাপ্লায়ার, ৪ চালান, ৫ পিস স্টক, ৪ কাস্টমার বাকি ৳১০,৯০০ ও পুঁজি ৳৮,১৫০) যোগ করবেন?', 'Import the verified June summary (3 suppliers, 4 lots, 5 pcs stock, ৳10,900 customer dues, ৳8,150 capital)?'))) return;
    setImporting(true);
    try {
      const res = await importJuneSummary();
      toast(
        res.capitalSaved
          ? T('জুন মাসের পুরো হিসাব সফলভাবে যুক্ত হয়েছে!', 'June summary imported successfully!')
          : T('হিসাব যুক্ত হয়েছে! (Owner লগিন করলে settings-এ ৳৮,১৫০ পুঁজি সেভ হবে)', 'Summary imported! Capital defaults to ৳8,150.')
      );
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setImporting(false);
    }
  };

  const handleSaveCapital = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveInitialCapital(num(capInput));
      setShowCapModal(false);
      toast(T('শুরুর পুঁজি আপডেট হয়েছে', 'Opening capital updated'));
    } catch (err) {
      toast((err as Error).message);
    }
  };

  return (
    <div>
      <PageHead
        title={T('কাস্টমার ও বাকি', 'Customers & dues')}
        sub={T('সকল কাস্টমারের তালিকা — কে কত পিস কিনেছে, কার কাছে বাকি আছে ও কার নেই', 'All customers — items bought, who has due, and who is fully paid')}
        action={
          <>
            {isOwner ? (
              <button
                type="button"
                className="btn secondary"
                onClick={() => {
                  setCapInput(String(initialCapital));
                  setShowCapModal(true);
                }}
              >
                {T('পুঁজি সেট করুন', 'Set capital')}
              </button>
            ) : null}
            {hasPerm('sales') ? (
              <button type="button" className="btn" onClick={openNew}>
                {T('+ নতুন বাকি যোগ', '+ Add due')}
              </button>
            ) : null}
          </>
        }
      />

      {canImport ? (
        <div className="panel" style={{ borderColor: '#d8b66a', background: '#fffaf0' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 14 }}>
            <div>
              <h3 style={{ margin: '0 0 6px' }}>{T('জুন মাসের কনফার্ম করা হিসাব একবারেই যোগ করুন', 'Import verified June business summary')}</h3>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                {T(
                  'পুঁজি ৳৮,১৫০ · ক্রয় ৳২১,৬৫০ (৪ চালান, পরিশোধ) · বিক্রি ৳২৫,৩০০ · স্টক ৫ পিস (৳২,৩৯৮) · কাস্টমার বাকি ৳১০,৯০০ · ক্যাশ ৳৯০০ · লাভ ৳৬,০৪৮',
                  'Capital ৳8,150 · Purchases ৳21,650 (4 lots, paid) · Sales ৳25,300 · Stock 5 pcs (৳2,398) · Dues ৳10,900 · Cash ৳900 · Profit ৳6,048'
                )}
              </p>
            </div>
            <button type="button" className="btn" disabled={importing} onClick={() => void handleImportJune()}>
              {importing ? T('যোগ হচ্ছে...', 'Importing...') : T('হিসাবটি অ্যাপে যোগ করুন', 'Import June summary')}
            </button>
          </div>
        </div>
      ) : null}

      <div className="stats">
        <StatCard
          label={T('মোট কাস্টমার বাকি', 'Total customer due')}
          value={money(totalCustomerDue)}
          note={T(`${dueCustomerCount} জন কাস্টমার (${activeDueRecordsCount} টি হিসাব)`, `${dueCustomerCount} customers (${activeDueRecordsCount} pending)`)}
        />
        <StatCard
          label={T('মোট বর্তমান সম্পদ', 'Total current assets')}
          value={money(totalAssets)}
          note={T('ক্যাশ + বাকি + স্টক', 'Cash + dues + stock')}
        />
      </div>

      <div className="panel">
        <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3">
          <h3 style={{ margin: 0 }}>
            {T('সকল কাস্টমার তালিকা', 'All customers')} ({allCustomers.length})
          </h3>
          <div className="relative flex-1 min-w-[190px] max-w-[320px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#897b7e] pointer-events-none" />
            <input
              className="field"
              placeholder={T('নাম বা ফোন দিয়ে খুঁজুন...', 'Search name or phone...')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ paddingLeft: 34, minHeight: 36, fontSize: 13 }}
            />
          </div>
        </div>

        <div className="inline-flex flex-wrap rounded-lg border border-[#eadfe0] p-0.5 bg-[#fff8f0] mb-3">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 text-[12.5px] font-semibold rounded-md transition-colors cursor-pointer ${
              filter === 'all' ? 'bg-[#650b2c] text-white' : 'text-[#5b3341] hover:bg-[#650b2c]/10'
            }`}
          >
            {T('সব', 'All')} ({allCustomers.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('due')}
            className={`px-3 py-1.5 text-[12.5px] font-semibold rounded-md transition-colors cursor-pointer ${
              filter === 'due' ? 'bg-[#b33b4c] text-white' : 'text-[#b33b4c] hover:bg-[#b33b4c]/10'
            }`}
          >
            {T('বাকি আছে', 'With due')} ({dueCustomerCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('paid')}
            className={`px-3 py-1.5 text-[12.5px] font-semibold rounded-md transition-colors cursor-pointer ${
              filter === 'paid' ? 'bg-[#52794b] text-white' : 'text-[#52794b] hover:bg-[#52794b]/10'
            }`}
          >
            {T('বাকি নেই', 'Paid')} ({paidCustomerCount})
          </button>
        </div>

        {visibleCustomers.length === 0 ? (
          <div className="empty" style={{ padding: '24px 0', textAlign: 'center' }}>
            {query.trim()
              ? T('মিলে যায় এমন কোনো কাস্টমার পাওয়া যায়নি', 'No matching customers found')
              : filter === 'due'
              ? T('বর্তমানে কোনো কাস্টমারের কাছে বাকি নেই', 'No customers with pending dues')
              : T('এখনো কোনো কাস্টমারের তথ্য নেই', 'No customer records yet')}
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-[#650b2c]/12">
            {visibleCustomers.map((c) => {
              const hasDue = c.dueRemaining > 0;
              const openDues = c.dueRecords.filter((d) => num(d.totalAmount) - num(d.paidAmount) > 0);
              const singleOpenDue = openDues.length === 1 ? openDues[0] : null;
              const isCollectingInline = Boolean(
                collecting && c.dueRecords.some((d) => d.id === collecting.id)
              );
              const isExpanded = expandedKey === c.key;
              const hasDetails = c.orders.length > 0 || c.dueRecords.length > 0;

              return (
                <div key={c.key} className="py-3 first:pt-1 last:pb-1">
                  {/* Line 1: Name + Phone + Pieces | Remaining Due / Paid status */}
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                      <b className="text-[15px] text-[#30232a] break-words">{c.name}</b>
                      {c.phone ? (
                        <span className="text-[12px] text-[#897b7e] whitespace-nowrap">{c.phone}</span>
                      ) : null}
                      {c.totalQty > 0 ? (
                        <span className="text-[12px] font-semibold text-[#650b2c] whitespace-nowrap">
                          {c.totalQty} {T('পিস', 'pcs')}
                        </span>
                      ) : null}
                    </div>
                    <b
                      className={`text-[15px] whitespace-nowrap shrink-0 ${
                        hasDue ? 'text-[#b33b4c]' : 'text-[#52794b]'
                      }`}
                    >
                      {hasDue ? `${T('বাকি', 'Due')} ${money(c.dueRemaining)}` : T('বাকি নেই', 'Paid')}
                    </b>
                  </div>

                  {/* Line 2: Summary figures + Actions */}
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-[#897b7e]">
                      {c.totalPurchased > 0 ? (
                        <span>
                          {T('কেনা:', 'Bought:')} <b className="text-[#30232a]">{money(c.totalPurchased)}</b>
                        </span>
                      ) : null}
                      {c.orderCount > 0 ? (
                        <span>{c.orderCount} {T('টি ইনভয়েস', 'order(s)')}</span>
                      ) : null}
                      {c.dueRecords.length > 0 && c.duePaid > 0 ? (
                        <span>
                          {T('পরিশোধ:', 'Paid:')} <b className="text-[#30232a]">{money(c.duePaid)}</b>
                        </span>
                      ) : null}
                      {c.lastDate ? <span>{dateFmt(c.lastDate, lang)}</span> : null}
                    </div>

                    {isCollectingInline && singleOpenDue && !isExpanded ? (
                      <form
                        onSubmit={(e) => void handleCollect(e)}
                        className="flex flex-wrap items-center gap-1.5"
                      >
                        <input
                          className="field"
                          type="number"
                          min="0.01"
                          max={Math.max(0, num(singleOpenDue.totalAmount) - num(singleOpenDue.paidAmount))}
                          step="0.01"
                          required
                          autoFocus
                          placeholder={T('কত টাকা আদায়?', 'Amount?')}
                          value={collectAmt}
                          onChange={(e) => setCollectAmt(e.target.value)}
                          style={{ width: 112, minHeight: 30, padding: '3px 8px', fontSize: 13 }}
                        />
                        <button
                          type="submit"
                          className="btn"
                          style={{ minHeight: 30, padding: '3px 11px', fontSize: 12 }}
                        >
                          {T('ওকে', 'OK')}
                        </button>
                        <button
                          type="button"
                          className="btn secondary"
                          style={{ minHeight: 30, padding: '3px 9px', fontSize: 12 }}
                          onClick={() => {
                            setCollecting(null);
                            setCollectAmt('');
                          }}
                        >
                          {T('বাতিল', 'Cancel')}
                        </button>
                      </form>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {hasDue && hasPerm('sales') ? (
                          <button
                            type="button"
                            className="btn"
                            style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
                            onClick={() => {
                              if (singleOpenDue) {
                                setCollecting(singleOpenDue);
                                setCollectAmt('');
                              } else {
                                setExpandedKey(c.key);
                              }
                            }}
                          >
                            {T('আদায়', 'Collect')}
                          </button>
                        ) : null}
                        {hasDetails ? (
                          <button
                            type="button"
                            className="btn secondary"
                            style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
                            onClick={() => setExpandedKey(isExpanded ? null : c.key)}
                          >
                            {isExpanded ? T('লুকান', 'Hide') : T('বিস্তারিত', 'Details')}
                          </button>
                        ) : null}
                      </div>
                    )}
                  </div>

                  {/* Expanded Details: Due records + Purchase orders */}
                  {isExpanded ? (
                    <div className="mt-2.5 rounded-xl bg-[#fff8f0] border border-[#eadfe0] p-3 space-y-3">
                      {c.dueRecords.length > 0 ? (
                        <div>
                          <div className="text-[12px] font-semibold text-[#650b2c] mb-1.5">
                            {T('বাকি ও আদায়ের হিসাব', 'Due records')}
                          </div>
                          <div className="divide-y divide-[#eadfe0]">
                            {c.dueRecords.map((d) => {
                              const rem = Math.max(0, num(d.totalAmount) - num(d.paidAmount));
                              const settled = rem <= 0;
                              const isCollectingRow = collecting?.id === d.id;
                              return (
                                <div key={d.id} className="py-2 first:pt-0 last:pb-0">
                                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-[12.5px]">
                                    <div className="min-w-0">
                                      <span className="text-[#897b7e]">{dateFmt(d.date, lang)}</span>
                                      {d.note ? <span className="text-[#30232a]"> · {d.note}</span> : null}
                                    </div>
                                    <div className="flex items-baseline gap-2 whitespace-nowrap">
                                      <span className="text-[#897b7e]">
                                        {T('মোট', 'Total')} {money(d.totalAmount)} · {T('জমা', 'Paid')} {money(d.paidAmount)}
                                      </span>
                                      <b className={settled ? 'text-[#52794b]' : 'text-[#b33b4c]'}>
                                        {settled ? T('পরিশোধিত', 'Settled') : money(rem)}
                                      </b>
                                    </div>
                                  </div>
                                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                    {isCollectingRow ? (
                                      <form
                                        onSubmit={(e) => void handleCollect(e)}
                                        className="flex flex-wrap items-center gap-1.5"
                                      >
                                        <input
                                          className="field"
                                          type="number"
                                          min="0.01"
                                          max={rem}
                                          step="0.01"
                                          required
                                          autoFocus
                                          placeholder={T('কত টাকা আদায়?', 'Amount?')}
                                          value={collectAmt}
                                          onChange={(e) => setCollectAmt(e.target.value)}
                                          style={{ width: 112, minHeight: 28, padding: '2px 8px', fontSize: 12.5 }}
                                        />
                                        <button
                                          type="submit"
                                          className="btn"
                                          style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
                                        >
                                          {T('ওকে', 'OK')}
                                        </button>
                                        <button
                                          type="button"
                                          className="btn secondary"
                                          style={{ minHeight: 28, padding: '2px 9px', fontSize: 12 }}
                                          onClick={() => {
                                            setCollecting(null);
                                            setCollectAmt('');
                                          }}
                                        >
                                          {T('বাতিল', 'Cancel')}
                                        </button>
                                      </form>
                                    ) : (
                                      <>
                                        {!settled && hasPerm('sales') ? (
                                          <button
                                            type="button"
                                            className="btn"
                                            style={{ minHeight: 26, padding: '2px 10px', fontSize: 11.5 }}
                                            onClick={() => {
                                              setCollecting(d);
                                              setCollectAmt('');
                                            }}
                                          >
                                            {T('আদায়', 'Collect')}
                                          </button>
                                        ) : null}
                                        {hasPerm('sales') ? (
                                          <button
                                            type="button"
                                            className="btn secondary"
                                            style={{ minHeight: 26, padding: '2px 10px', fontSize: 11.5 }}
                                            onClick={() => openEdit(d)}
                                          >
                                            {T('এডিট', 'Edit')}
                                          </button>
                                        ) : null}
                                        {isOwner ? (
                                          <button
                                            type="button"
                                            className="btn danger"
                                            style={{ minHeight: 26, padding: '2px 10px', fontSize: 11.5 }}
                                            onClick={() => void handleDelete(d)}
                                          >
                                            {T('ডিলিট', 'Delete')}
                                          </button>
                                        ) : null}
                                      </>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ) : null}

                      {c.orders.length > 0 ? (
                        <div>
                          <div className="text-[12px] font-semibold text-[#650b2c] mb-1.5">
                            {T('কেনা পণ্যের ইনভয়েসসমূহ', 'Purchase invoices')}
                          </div>
                          <div className="divide-y divide-[#eadfe0]">
                            {c.orders.slice().reverse().map((o) => (
                              <div key={o.id} className="py-1.5 flex items-baseline justify-between gap-2 text-[12px]">
                                <div className="min-w-0">
                                  <span className="text-[#897b7e]">{dateFmt(o.date, lang)}</span>
                                  {' · '}
                                  <button
                                    type="button"
                                    className="text-link"
                                    style={{ fontSize: 12 }}
                                    onClick={() => setSaleDetail(o)}
                                  >
                                    {o.lines.length > 1 ? `${o.lines.length} items (${o.invoice})` : o.productName}
                                  </button>
                                  <span className="text-[#897b7e]"> ({o.qty} {T('পিস', 'pcs')})</span>
                                </div>
                                <b className="text-[#30232a] whitespace-nowrap">{money(o.net)}</b>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {!c.isWalkIn && hasPerm('sales') ? (
                        <div className="pt-1 border-t border-[#eadfe0]">
                          <button
                            type="button"
                            className="btn secondary"
                            style={{ minHeight: 26, padding: '2px 10px', fontSize: 11.5 }}
                            onClick={() => openNewForCustomer(c)}
                          >
                            {T('+ এই কাস্টমারের নতুন বাকি যোগ', '+ Add due for this customer')}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid-2">
        <div className="panel">
          <h3>{T('ব্যবসার ব্যালেন্স সারাংশ', 'Balance summary')}</h3>
          <div className="summary-row"><span>{T('হাতে ক্যাশ', 'Cash in hand')}</span><b>{money(cashInHand)}</b></div>
          <div className="summary-row"><span>{T('কাস্টমারের কাছে পাওনা', 'Customer receivables')}</span><b>{money(totalCustomerDue)}</b></div>
          <div className="summary-row"><span>{T('অবিক্রিত স্টকের মূল্য', 'Unsold stock value')}</span><b>{money(totalStockVal)}</b></div>
          <div className="summary-row"><span>{T('সাপ্লায়ারকে দেয় (বকেয়া)', 'Supplier payables')}</span><b>{money(totalSupplierDue)}</b></div>
          <div className="summary-row"><span>{T('বাকি ঋণ (দিতে হবে)', 'Loans taken (payable)')}</span><b>{money(remainingLoansTaken)}</b></div>
          <div className="summary-row"><span>{T('পাওনা ঋণ (পাবেন)', 'Loans given (receivable)')}</span><b>{money(remainingLoansGiven)}</b></div>
          <div className="summary-row"><span>{T('মোট আদায়কৃত বাকি', 'Total collected dues')}</span><b>{money(totalCollected)}</b></div>
          <div className="summary-row"><b>{T('মোট নিট সম্পদ', 'Net business equity')}</b><b>{money(totalAssets - totalSupplierDue - remainingLoansTaken)}</b></div>
        </div>

        <div className="panel">
          <h3>{T('কাস্টমার ও বাকি নোট', 'Notes')}</h3>
          <p className="muted" style={{ marginTop: 0, lineHeight: 1.6 }}>
            {T(
              'এখানে বিক্রয় ও বাকি তালিকার সকল কাস্টমার একসাথে দেখা যায়। কার কাছে বাকি আছে তা দেখতে "বাকি আছে" এবং যারা সম্পূর্ণ পরিশোধ করেছেন তাদের দেখতে "বাকি নেই" ট্যাবে ক্লিক করুন। "বিস্তারিত" থেকে প্রতিটি অর্ডার ও বাকি আদায়/এডিট করা যাবে।',
              'All customers from sales and dues appear together here. Use "With due" to see who owes money and "Paid" for settled customers. Tap "Details" to view orders and collect or edit dues.'
            )}
          </p>
        </div>
      </div>

      {saleDetail ? (
        <Modal title={`${T('বিক্রয় ইনভয়েস', 'Sale invoice')} · ${saleDetail.invoice}`} onClose={() => setSaleDetail(null)}>
          <div className="summary-row"><span>{T('তারিখ', 'Date')}</span><b>{dateFmt(saleDetail.date, lang)}</b></div>
          <div className="summary-row"><span>{T('ক্রেতা', 'Customer')}</span><b>{saleDetail.customer || '—'}</b></div>
          <div className="summary-row"><span>{T('মোট পরিমাণ', 'Total quantity')}</span><b>{saleDetail.qty}</b></div>
          <div className="summary-row"><span>{T('রিটার্ন হয়েছে', 'Returned')}</span><b>{saleDetail.returned}</b></div>
          <h3 style={{ margin: '14px 0 8px', color: '#650b2c', fontSize: 15 }}>{T('বিক্রয়কৃত পণ্যের তালিকা', 'Sold items')}</h3>
          <DataTable
            headers={[T('পণ্য', 'Product'), T('ভ্যারিয়েন্ট', 'Variant'), T('পিস', 'Qty'), T('ইউনিট প্রাইস', 'Unit price'), T('ডিসকাউন্ট', 'Discount'), T('লাইন মোট', 'Line net')]}
            isEmpty={saleDetail.lines.length === 0}
          >
            {saleDetail.lines.map((l, i) => (
              <tr key={i}>
                <td>{l.productName}</td>
                <td>{l.variantName || '—'}</td>
                <td>{l.qty}</td>
                <td>{money(l.price)}</td>
                <td>{money(l.discount)}</td>
                <td>{money(Math.max(0, l.qty * l.price - l.discount))}</td>
              </tr>
            ))}
          </DataTable>
          <div className="summary-row" style={{ marginTop: 10 }}><span>{T('মোট ডিসকাউন্ট', 'Total discount')}</span><b>{money(saleDetail.discount)}</b></div>
          <div className="summary-row"><b>{T('নেট বিক্রয়', 'Net sale')}</b><b>{money(saleDetail.net)}</b></div>
          <div className="modal-foot">
            <button type="button" className="btn secondary" onClick={() => setSaleDetail(null)}>{T('বন্ধ করুন', 'Close')}</button>
          </div>
        </Modal>
      ) : null}

      {showAdd ? (
        <Modal
          title={editing ? T('বাকি হিসাব আপডেট', 'Edit customer due') : T('নতুন কাস্টমার বাকি', 'New customer due')}
          onClose={() => setShowAdd(false)}
          maxWidth={520}
        >
          <form onSubmit={(e) => void handleSave(e)}>
            <div className="form-grid">
              <div className="field-wrap">
                <label>{T('কাস্টমারের নাম *', 'Customer name *')}</label>
                <NameAutocomplete
                  required
                  value={form.customer}
                  options={customerDueOptions}
                  placeholder={T('নাম লিখুন বা আগের তালিকা থেকে বাছাই করুন', 'Type new or pick existing')}
                  newHintLabel={T('নতুন কাস্টমার হিসেবে যোগ হবে:', 'Will add as new customer:')}
                  onChange={(val) => setForm({ ...form, customer: val })}
                  onSelectOption={(opt) => {
                    const matched = allCustomers.find((c) => c.key === opt.id);
                    setForm((prev) => ({
                      ...prev,
                      customer: opt.name,
                      phone: matched?.phone || prev.phone,
                    }));
                  }}
                />
              </div>
              <div className="field-wrap">
                <label>{T('ফোন', 'Phone')}</label>
                <input
                  className="field"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
              <div className="field-wrap">
                <label>{T('তারিখ', 'Date')}</label>
                <input
                  className="field"
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                />
              </div>
              <div className="field-wrap">
                <label>{T('মোট টাকা *', 'Total amount *')}</label>
                <input
                  className="field"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={form.totalAmount}
                  onChange={(e) => setForm({ ...form, totalAmount: e.target.value })}
                />
              </div>
              <div className="field-wrap">
                <label>{T('পরিশোধিত টাকা', 'Paid amount')}</label>
                <input
                  className="field"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.paidAmount}
                  onChange={(e) => setForm({ ...form, paidAmount: e.target.value })}
                />
              </div>
              <div className="field-wrap">
                <label>{T('নোট', 'Note')}</label>
                <input
                  className="field"
                  value={form.note}
                  onChange={(e) => setForm({ ...form, note: e.target.value })}
                />
              </div>
            </div>
            <div className="quick-actions" style={{ marginTop: 14, justifyContent: 'flex-end' }}>
              <button type="button" className="btn secondary" onClick={() => setShowAdd(false)}>{T('বাতিল', 'Cancel')}</button>
              <button type="submit" className="btn">{T('সংরক্ষণ', 'Save')}</button>
            </div>
          </form>
        </Modal>
      ) : null}

      {showCapModal ? (
        <Modal title={T('শুরুর পুঁজি সেট করুন', 'Set opening capital')} onClose={() => setShowCapModal(false)} maxWidth={400}>
          <form onSubmit={(e) => void handleSaveCapital(e)}>
            <div className="field-wrap">
              <label>{T('শুরুর পুঁজি (৳)', 'Opening capital (৳)')}</label>
              <input
                className="field"
                type="number"
                min="0"
                step="0.01"
                required
                value={capInput}
                onChange={(e) => setCapInput(e.target.value)}
              />
            </div>
            <div className="quick-actions" style={{ marginTop: 14, justifyContent: 'flex-end' }}>
              <button type="button" className="btn secondary" onClick={() => setShowCapModal(false)}>{T('বাতিল', 'Cancel')}</button>
              <button type="submit" className="btn">{T('সেভ করুন', 'Save')}</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
