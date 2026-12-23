import React, { useState } from 'react';
import { useApp } from '../AppContext';
import { Modal, PageHead, StatCard } from '../components/ui';
import type { Loan } from '../types';
import { dateFmt, money, num, today } from '../utils';

export function LoansPage() {
  const {
    T,
    lang,
    loans,
    isOwner,
    hasPerm,
    saveLoan,
    repayLoan,
    deleteLoan,
    toast,
  } = useApp();

  const canEdit = hasPerm('purchases') || hasPerm('expenses') || hasPerm('sales');

  const [editing, setEditing] = useState<Loan | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [repaying, setRepaying] = useState<Loan | null>(null);
  const [repayAmt, setRepayAmt] = useState('');
  const [form, setForm] = useState({
    lender: '',
    phone: '',
    date: today(),
    totalAmount: '',
    paidAmount: '0',
    note: '',
  });

  const totalBorrowed = loans.reduce((a, l) => a + num(l.totalAmount), 0);
  const totalRepaid = loans.reduce((a, l) => a + num(l.paidAmount), 0);
  const remainingLoans = loans.reduce((a, l) => a + Math.max(0, num(l.totalAmount) - num(l.paidAmount)), 0);
  const activeCount = loans.filter((l) => num(l.totalAmount) - num(l.paidAmount) > 0).length;

  const hasIlmaLoan = loans.some((l) => l.lender.includes('ইলমা'));

  const openNew = () => {
    setEditing(null);
    setForm({ lender: '', phone: '', date: today(), totalAmount: '', paidAmount: '0', note: '' });
    setShowAdd(true);
  };

  const openEdit = (l: Loan) => {
    setEditing(l);
    setForm({
      lender: l.lender,
      phone: l.phone,
      date: l.date || today(),
      totalAmount: String(l.totalAmount),
      paidAmount: String(l.paidAmount),
      note: l.note,
    });
    setShowAdd(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveLoan({
        id: editing?.id,
        lender: form.lender,
        phone: form.phone,
        date: form.date,
        totalAmount: num(form.totalAmount),
        paidAmount: num(form.paidAmount),
        note: form.note,
      });
      setShowAdd(false);
      toast(T('ঋণের হিসাব সংরক্ষিত হয়েছে', 'Loan saved'));
    } catch (err) {
      toast((err as Error).message);
    }
  };

  const handleRepay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repaying) return;
    try {
      await repayLoan(repaying, num(repayAmt));
      setRepaying(null);
      setRepayAmt('');
      toast(T('ঋণ পরিশোধ যুক্ত হয়েছে', 'Repayment recorded'));
    } catch (err) {
      toast((err as Error).message);
    }
  };

  const handleDelete = async (l: Loan) => {
    if (!window.confirm(T(`${l.lender}-এর ঋণের রেকর্ড মুছে ফেলবেন?`, `Delete loan record for ${l.lender}?`))) return;
    try {
      await deleteLoan(l.id);
      toast(T('রেকর্ড মুছে ফেলা হয়েছে', 'Record deleted'));
    } catch (err) {
      toast((err as Error).message);
    }
  };

  const handleAddIlmaHistory = async () => {
    try {
      await saveLoan({
        lender: 'ইলমা',
        phone: '',
        date: '2026-06-01',
        totalAmount: 1500,
        paidAmount: 1500,
        note: 'পণ্য কেনার জন্য ঋণ — পরিশোধিত',
      });
      toast(T('ইলমার ৳১,৫০০ ঋণের ইতিহাস যুক্ত হয়েছে (বাকি ৳০)', 'Added Ilma ৳1,500 settled loan record'));
    } catch (err) {
      toast((err as Error).message);
    }
  };

  return (
    <div>
      <PageHead
        title={T('ঋণ ও পরিশোধ', 'Loans & repayments')}
        sub={T('পণ্য কেনা বা ব্যবসার প্রয়োজনে নেওয়া ঋণের আলাদা হিসাব (লাভ বা কাস্টমার বাকির সাথে মেশে না)', 'Track borrowed funds separately from profit and customer dues')}
        action={
          canEdit ? (
            <button type="button" className="btn" onClick={openNew}>
              {T('+ নতুন ঋণ যোগ', '+ Add loan')}
            </button>
          ) : null
        }
      />

      {!hasIlmaLoan && canEdit ? (
        <div className="panel" style={{ borderColor: '#d8b66a', background: '#fffaf0' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div>
              <h3 style={{ margin: '0 0 4px' }}>{T('ইলমার পরিশোধিত ঋণের ইতিহাস যোগ করুন', 'Record Ilma repaid loan history')}</h3>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                {T(
                  'ইলমার কাছ থেকে নেওয়া ৳১,৫০০ ঋণ (পরিশোধিত, বাকি ৳০) — এটি ক্যাশ, বাকি বা লাভে কোনো প্রভাব ফেলবে না।',
                  'Ilma ৳1,500 borrowed & repaid (৳0 remaining) — keeps history clean without changing cash, dues, or profit.'
                )}
              </p>
            </div>
            <button type="button" className="btn secondary" onClick={() => void handleAddIlmaHistory()}>
              {T('ইতিহাসে যোগ করুন', 'Add record')}
            </button>
          </div>
        </div>
      ) : null}

      <div className="stats">
        <StatCard label={T('মোট বাকি ঋণ', 'Remaining loan')} value={money(remainingLoans)} note={T(`${activeCount} টি সক্রিয় ঋণ`, `${activeCount} active loans`)} />
        <StatCard label={T('মোট পরিশোধিত', 'Total repaid')} value={money(totalRepaid)} />
        <StatCard label={T('মোট নেওয়া ঋণ', 'Total borrowed')} value={money(totalBorrowed)} />
      </div>

      <div className="panel">
        <h3>{T('ঋণের তালিকা', 'Loan list')}</h3>
        {loans.length === 0 ? (
          <div className="empty" style={{ padding: '24px 0', textAlign: 'center' }}>
            {T('এখনো কোনো ঋণের হিসাব নেই', 'No loans recorded yet')}
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-[#650b2c]/12">
            {loans.map((l) => {
              const rem = Math.max(0, num(l.totalAmount) - num(l.paidAmount));
              const settled = rem <= 0;
              const isRepayingRow = repaying?.id === l.id;
              return (
                <div key={l.id} className="py-3 first:pt-1 last:pb-1">
                  {/* Line 1: Date + Lender + Remaining balance */}
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                      <span className="text-[12px] text-[#7a5865] whitespace-nowrap">
                        {dateFmt(l.date, lang)}
                      </span>
                      <b className="text-[15px] text-[#3a071b] break-words">
                        {l.lender}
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

                  {/* Line 2: Actions (or inline Repay input) + Paid amount */}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    {isRepayingRow ? (
                      <form
                        onSubmit={(e) => void handleRepay(e)}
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
                          placeholder={T('কত পরিশোধ?', 'Amount?')}
                          value={repayAmt}
                          onChange={(e) => setRepayAmt(e.target.value)}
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
                            setRepaying(null);
                            setRepayAmt('');
                          }}
                        >
                          {T('বাতিল', 'Cancel')}
                        </button>
                      </form>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {!settled && canEdit ? (
                          <button
                            type="button"
                            className="btn"
                            style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
                            onClick={() => {
                              setRepaying(l);
                              setRepayAmt('');
                            }}
                          >
                            {T('পরিশোধ', 'Repay')}
                          </button>
                        ) : null}
                        {canEdit ? (
                          <button
                            type="button"
                            className="btn secondary"
                            style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
                            onClick={() => openEdit(l)}
                          >
                            {T('এডিট', 'Edit')}
                          </button>
                        ) : null}
                        {isOwner ? (
                          <button
                            type="button"
                            className="btn danger"
                            style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
                            onClick={() => void handleDelete(l)}
                          >
                            {T('ডিলিট', 'Delete')}
                          </button>
                        ) : null}
                      </div>
                    )}

                    <span className="text-[12px] text-[#6d4e5a] whitespace-nowrap">
                      {T('পরিশোধ:', 'Paid:')} <b className="text-[#3a071b]">{money(l.paidAmount)}</b>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="panel">
        <h3>{T('ঋণ হিসাব কীভাবে কাজ করে?', 'How loan accounting works')}</h3>
        <p className="muted" style={{ marginTop: 0, lineHeight: 1.65 }}>
          {T(
            'কারো কাছ থেকে ঋণ নিলে হাতের ক্যাশ সাথে সাথেই বেড়ে যায়, কিন্তু এটি আপনার লাভ বা কাস্টমার বাকির সাথে যোগ হয় না। পরে টাকা ফেরত দিলে "পরিশোধ" বাটনে ক্লিক করে পরিমাণ লিখে "ওকে" দিলে বাকি ঋণ ও হাতের ক্যাশ দুইটাই কমে যাবে।',
            'Borrowing funds increases your cash in hand without inflating profit or customer dues. Click "Repay", enter the amount, and press OK to reduce both remaining loan balance and live cash.'
          )}
        </p>
      </div>

      {showAdd ? (
        <Modal
          title={editing ? T('ঋণ হিসাব আপডেট', 'Edit loan') : T('নতুন ঋণ যোগ করুন', 'New loan')}
          onClose={() => setShowAdd(false)}
          maxWidth={520}
        >
          <form onSubmit={(e) => void handleSave(e)}>
            <div className="form-grid">
              <div className="field-wrap">
                <label>{T('যার কাছ থেকে ঋণ নেওয়া হয়েছে *', 'Lender name *')}</label>
                <input
                  className="field"
                  required
                  value={form.lender}
                  onChange={(e) => setForm({ ...form, lender: e.target.value })}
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
                <label>{T('মোট ঋণের পরিমাণ (৳) *', 'Loan amount (৳) *')}</label>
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
                <label>{T('ইতিমধ্যে পরিশোধিত (৳)', 'Already repaid (৳)')}</label>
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
                <label>{T('উদ্দেশ্য / নোট', 'Purpose / note')}</label>
                <input
                  className="field"
                  placeholder={T('যেমন: পণ্য কেনার জন্য', 'e.g. For buying stock')}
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
    </div>
  );
}
