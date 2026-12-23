import React, { useState } from 'react';
import { useApp } from '../AppContext';
import { Modal, PageHead, StatCard } from '../components/ui';
import type { CustomerDue } from '../types';
import { calcSupplierDue, dateFmt, money, num, productAvgCost, productStock, today } from '../utils';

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
  const activeCount = customerDues.filter((d) => num(d.totalAmount) - num(d.paidAmount) > 0).length;

  const openNew = () => {
    setEditing(null);
    setForm({ customer: '', phone: '', date: today(), totalAmount: '', paidAmount: '0', note: '' });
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
        title={T('বাকি কাস্টমার ও ক্যাশ', 'Customer dues & cash')}
        sub={T('কাস্টমারের কাছে পাওনা, টাকা আদায়, ক্যাশ ও পুঁজির হিসাব', 'Receivables, payment collection, cash in hand and capital')}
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
        <StatCard label={T('মোট কাস্টমার বাকি', 'Total customer due')} value={money(totalCustomerDue)} note={T(`${activeCount} জনের কাছে বাকি`, `${activeCount} pending accounts`)} />
        <StatCard label={T('মোট বর্তমান সম্পদ', 'Total current assets')} value={money(totalAssets)} note={T('ক্যাশ + বাকি + স্টক', 'Cash + dues + stock')} />
      </div>

      <div className="panel">
        <h3>{T('কাস্টমার বাকি তালিকা', 'Customer due list')}</h3>
        {customerDues.length === 0 ? (
          <div className="empty" style={{ padding: '24px 0', textAlign: 'center' }}>
            {T('এখনো কোনো বাকি হিসাব নেই', 'No customer dues yet')}
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-[#650b2c]/12">
            {customerDues.map((d) => {
              const rem = Math.max(0, num(d.totalAmount) - num(d.paidAmount));
              const settled = rem <= 0;
              const isCollectingRow = collecting?.id === d.id;
              return (
                <div key={d.id} className="py-3 first:pt-1 last:pb-1">
                  {/* Line 1: Date + Name + Remaining due */}
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                      <span className="text-[12px] text-[#7a5865] whitespace-nowrap">
                        {dateFmt(d.date, lang)}
                      </span>
                      <b className="text-[15px] text-[#3a071b] break-words">
                        {d.customer}
                      </b>
                    </div>
                    <b
                      className={`text-[15px] whitespace-nowrap shrink-0 ${
                        settled ? 'text-[#2e7d32]' : 'text-[#b42318]'
                      }`}
                    >
                      {settled ? T('পরিশোধিত', 'Settled') : money(rem)}
                    </b>
                  </div>

                  {/* Line 2: Actions (or inline Collect input) + Paid amount */}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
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
                        {!settled && hasPerm('sales') ? (
                          <button
                            type="button"
                            className="btn"
                            style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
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
                            style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
                            onClick={() => openEdit(d)}
                          >
                            {T('এডিট', 'Edit')}
                          </button>
                        ) : null}
                        {isOwner ? (
                          <button
                            type="button"
                            className="btn danger"
                            style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
                            onClick={() => void handleDelete(d)}
                          >
                            {T('ডিলিট', 'Delete')}
                          </button>
                        ) : null}
                      </div>
                    )}

                    <span className="text-[12px] text-[#6d4e5a] whitespace-nowrap">
                      {T('পরিশোধ:', 'Paid:')} <b className="text-[#3a071b]">{money(d.paidAmount)}</b>
                    </span>
                  </div>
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
          <h3>{T('বাকি ও আদায় নোট', 'Notes')}</h3>
          <p className="muted" style={{ marginTop: 0, lineHeight: 1.6 }}>
            {T(
              'কোনো কাস্টমার টাকা পরিশোধ করলে উপরের "আদায়" বাটনে ক্লিক করে পরিমাণ লিখুন। এতে কাস্টমার বাকি কমে যাবে এবং হাতের ক্যাশ সাথে সাথেই আপডেট হয়ে যাবে।',
              'Click "Collect" on any customer row above when they pay. Their remaining balance decreases and your live cash balance updates automatically.'
            )}
          </p>
        </div>
      </div>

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
                <input
                  className="field"
                  required
                  value={form.customer}
                  onChange={(e) => setForm({ ...form, customer: e.target.value })}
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
