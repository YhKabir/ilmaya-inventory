import React, { useState } from 'react';
import { useApp } from '../AppContext';
import { Modal, NameAutocomplete, PageHead, StatCard, type NameAutocompleteOption } from '../components/ui';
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
  const [filter, setFilter] = useState<'all' | 'taken' | 'given'>('all');
  const [form, setForm] = useState<{
    direction: 'taken' | 'given';
    lender: string;
    phone: string;
    date: string;
    totalAmount: string;
    paidAmount: string;
    note: string;
  }>({
    direction: 'taken',
    lender: '',
    phone: '',
    date: today(),
    totalAmount: '',
    paidAmount: '0',
    note: '',
  });

  const isGiven = (l: Loan) => l.direction === 'given';

  const takenLoans = loans.filter((l) => !isGiven(l));
  const givenLoans = loans.filter((l) => isGiven(l));

  const remainingLoansTaken = takenLoans.reduce((a, l) => a + Math.max(0, num(l.totalAmount) - num(l.paidAmount)), 0);
  const activeTakenCount = takenLoans.filter((l) => num(l.totalAmount) - num(l.paidAmount) > 0).length;

  const remainingLoansGiven = givenLoans.reduce((a, l) => a + Math.max(0, num(l.totalAmount) - num(l.paidAmount)), 0);
  const activeGivenCount = givenLoans.filter((l) => num(l.totalAmount) - num(l.paidAmount) > 0).length;

  const totalRepaid = takenLoans.reduce((a, l) => a + num(l.paidAmount), 0);
  const totalCollected = givenLoans.reduce((a, l) => a + num(l.paidAmount), 0);
  const totalSettled = totalRepaid + totalCollected;

  const visibleLoans = filter === 'all' ? loans : filter === 'given' ? givenLoans : takenLoans;

  const hasIlmaLoan = loans.some((l) => !isGiven(l) && l.lender.includes('ইলমা'));

  const loanPersonMap = new Map<
    string,
    { name: string; phone: string; takenRem: number; givenRem: number; hasTaken: boolean; hasGiven: boolean }
  >();
  loans.forEach((l) => {
    const name = (l.lender || '').trim();
    if (!name) return;
    const key = name.toLowerCase();
    const rem = Math.max(0, num(l.totalAmount) - num(l.paidAmount));
    const entry = loanPersonMap.get(key) || {
      name,
      phone: '',
      takenRem: 0,
      givenRem: 0,
      hasTaken: false,
      hasGiven: false,
    };
    if (!entry.phone && l.phone) entry.phone = l.phone.trim();
    if (isGiven(l)) {
      entry.hasGiven = true;
      entry.givenRem += rem;
    } else {
      entry.hasTaken = true;
      entry.takenRem += rem;
    }
    loanPersonMap.set(key, entry);
  });

  const loanPersonOptions: NameAutocompleteOption[] = [...loanPersonMap.values()]
    .sort((a, b) => {
      const aMatch = form.direction === 'given' ? a.hasGiven : a.hasTaken;
      const bMatch = form.direction === 'given' ? b.hasGiven : b.hasTaken;
      if (aMatch !== bMatch) return aMatch ? -1 : 1;
      return a.name.localeCompare(b.name);
    })
    .map((p) => {
      let meta = T('পুরাতন', 'Existing');
      let tone: NameAutocompleteOption['tone'] = 'success';
      if (form.direction === 'taken') {
        if (p.takenRem > 0) {
          meta = `${T('বাকি', 'Payable')} ${money(p.takenRem)}`;
          tone = 'danger';
        } else if (p.givenRem > 0) {
          meta = `${T('পাওনা', 'Receivable')} ${money(p.givenRem)}`;
          tone = 'neutral';
        }
      } else {
        if (p.givenRem > 0) {
          meta = `${T('পাওনা', 'Receivable')} ${money(p.givenRem)}`;
          tone = 'danger';
        } else if (p.takenRem > 0) {
          meta = `${T('বাকি', 'Payable')} ${money(p.takenRem)}`;
          tone = 'neutral';
        }
      }
      return {
        id: p.name.toLowerCase(),
        name: p.name,
        sub: p.phone || undefined,
        meta,
        tone,
      };
    });

  const openNew = (direction: 'taken' | 'given') => {
    setEditing(null);
    setForm({ direction, lender: '', phone: '', date: today(), totalAmount: '', paidAmount: '0', note: '' });
    setShowAdd(true);
  };

  const openEdit = (l: Loan) => {
    setEditing(l);
    setForm({
      direction: isGiven(l) ? 'given' : 'taken',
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
        direction: form.direction,
        lender: form.lender,
        phone: form.phone,
        date: form.date,
        totalAmount: num(form.totalAmount),
        paidAmount: num(form.paidAmount),
        note: form.note,
      });
      setShowAdd(false);
      toast(
        form.direction === 'given'
          ? T('ঋণ দেওয়ার হিসাব সংরক্ষিত হয়েছে', 'Given loan saved')
          : T('ঋণ নেওয়ার হিসাব সংরক্ষিত হয়েছে', 'Taken loan saved')
      );
    } catch (err) {
      toast((err as Error).message);
    }
  };

  const handleRepay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repaying) return;
    const given = isGiven(repaying);
    try {
      await repayLoan(repaying, num(repayAmt));
      setRepaying(null);
      setRepayAmt('');
      toast(
        given
          ? T('টাকা আদায় যুক্ত হয়েছে', 'Collection recorded')
          : T('ঋণ পরিশোধ যুক্ত হয়েছে', 'Repayment recorded')
      );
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
        direction: 'taken',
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
        sub={T('ঋণ নেওয়া ও ব্যবসার টাকা থেকে কাউকে ঋণ দেওয়ার আলাদা হিসাব (লাভ বা কাস্টমার বাকির সাথে মেশে না)', 'Track borrowed and lent funds separately from profit and customer dues')}
        action={
          canEdit ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn" onClick={() => openNew('taken')}>
                {T('+ ঋণ নিলাম', '+ Borrowed')}
              </button>
              <button type="button" className="btn secondary" onClick={() => openNew('given')}>
                {T('+ ঋণ দিলাম', '+ Lent out')}
              </button>
            </div>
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
        <StatCard
          label={T('বাকি ঋণ (দিতে হবে)', 'Payable (taken)')}
          value={money(remainingLoansTaken)}
          note={T(`${activeTakenCount} টি সক্রিয় ঋণ`, `${activeTakenCount} active`)}
        />
        <StatCard
          label={T('পাওনা ঋণ (পাবেন)', 'Receivable (given)')}
          value={money(remainingLoansGiven)}
          note={T(`${activeGivenCount} জনের কাছে পাওনা`, `${activeGivenCount} active`)}
        />
        <StatCard
          label={T('মোট পরিশোধ / আদায়', 'Total repaid / collected')}
          value={money(totalSettled)}
          note={T(`পরিশোধ: ${money(totalRepaid)} · আদায়: ${money(totalCollected)}`, `Repaid: ${money(totalRepaid)} · Collected: ${money(totalCollected)}`)}
        />
      </div>

      <div className="panel">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 style={{ margin: 0 }}>{T('ঋণের তালিকা', 'Loan list')}</h3>
          <div className="inline-flex rounded-lg border border-[#650b2c]/20 p-0.5 bg-[#faf4f6]">
            {([
              { id: 'all', label: T('সব', 'All') },
              { id: 'taken', label: T('ঋণ নেওয়া', 'Taken') },
              { id: 'given', label: T('ঋণ দেওয়া', 'Given') },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1 text-[12px] font-semibold rounded-md transition-colors cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[#650b2c] text-white'
                    : 'text-[#5b3341] hover:bg-[#650b2c]/10'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {visibleLoans.length === 0 ? (
          <div className="empty" style={{ padding: '24px 0', textAlign: 'center' }}>
            {filter === 'given'
              ? T('কাউকে ঋণ দেওয়ার কোনো হিসাব নেই', 'No given loans recorded yet')
              : filter === 'taken'
              ? T('কারো কাছ থেকে ঋণ নেওয়ার হিসাব নেই', 'No taken loans recorded yet')
              : T('এখনো কোনো ঋণের হিসাব নেই', 'No loans recorded yet')}
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-[#650b2c]/12">
            {visibleLoans.map((l) => {
              const given = isGiven(l);
              const rem = Math.max(0, num(l.totalAmount) - num(l.paidAmount));
              const settled = rem <= 0;
              const isRepayingRow = repaying?.id === l.id;
              return (
                <div key={l.id} className="py-3 first:pt-1 last:pb-1">
                  {/* Line 1: Date + Person + Direction tag + Remaining balance */}
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                      <span className="text-[12px] text-[#7a5865] whitespace-nowrap">
                        {dateFmt(l.date, lang)}
                      </span>
                      <b className="text-[15px] text-[#3a071b] break-words">
                        {l.lender}
                      </b>
                      <span
                        className={`text-[11px] font-semibold whitespace-nowrap ${
                          given ? 'text-[#1d4ed8]' : 'text-[#9a3412]'
                        }`}
                      >
                        [{given ? T('দেওয়া', 'Given') : T('নেওয়া', 'Taken')}]
                      </span>
                    </div>
                    <b
                      className={`text-[15px] whitespace-nowrap shrink-0 ${
                        settled ? 'text-[#2e7d32]' : given ? 'text-[#1d4ed8]' : 'text-[#b42318]'
                      }`}
                    >
                      {settled
                        ? given
                          ? T('আদায়কৃত', 'Collected')
                          : T('পরিশোধিত', 'Settled')
                        : money(rem)}
                    </b>
                  </div>

                  {/* Line 2: Actions (or inline Repay/Collect input) + Paid/Collected amount */}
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
                          placeholder={given ? T('কত আদায়?', 'Collected?') : T('কত পরিশোধ?', 'Amount?')}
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
                            {given ? T('আদায়', 'Collect') : T('পরিশোধ', 'Repay')}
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
                      {given ? T('আদায়:', 'Collected:') : T('পরিশোধ:', 'Paid:')}{' '}
                      <b className="text-[#3a071b]">{money(l.paidAmount)}</b>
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
            'কারো কাছ থেকে ঋণ নিলে হাতের ক্যাশ বেড়ে যায় এবং পরিশোধ করলে কমে যায়। আবার ব্যবসার টাকা থেকে কাউকে ঋণ দিলে হাতের ক্যাশ কমে পাওনা ঋণে যোগ হয় এবং টাকা ফেরত পেলে ("আদায়") আবার ক্যাশে যোগ হয়। কোনো ঋণই আপনার লাভ বা কাস্টমার বাকির সাথে মেশে না।',
            'Borrowing adds to cash in hand and repaying reduces it. Lending business cash moves money from cash into receivable loans, and collecting brings it back to cash. Neither affects your profit or customer dues.'
          )}
        </p>
      </div>

      {showAdd ? (
        <Modal
          title={
            editing
              ? T('ঋণ হিসাব আপডেট', 'Edit loan')
              : form.direction === 'given'
              ? T('ব্যবসার টাকা থেকে ঋণ দিন', 'Record loan given')
              : T('নতুন ঋণ নেওয়া যোগ করুন', 'Record loan taken')
          }
          onClose={() => setShowAdd(false)}
          maxWidth={520}
        >
          <form onSubmit={(e) => void handleSave(e)}>
            <div className="field-wrap" style={{ marginBottom: 12 }}>
              <label>{T('ধরন *', 'Type *')}</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setForm({ ...form, direction: 'taken' })}
                  className={`py-2 px-3 rounded-lg border text-[13px] font-semibold cursor-pointer transition-colors ${
                    form.direction === 'taken'
                      ? 'border-[#650b2c] bg-[#650b2c] text-white'
                      : 'border-[#650b2c]/25 bg-white text-[#4b2331]'
                  }`}
                >
                  {T('ঋণ নেওয়া (আমি নিলাম)', 'Taken (I borrowed)')}
                </button>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, direction: 'given' })}
                  className={`py-2 px-3 rounded-lg border text-[13px] font-semibold cursor-pointer transition-colors ${
                    form.direction === 'given'
                      ? 'border-[#650b2c] bg-[#650b2c] text-white'
                      : 'border-[#650b2c]/25 bg-white text-[#4b2331]'
                  }`}
                >
                  {T('ঋণ দেওয়া (ক্যাশ থেকে দিলাম)', 'Given (from cash)')}
                </button>
              </div>
            </div>

            <div className="form-grid">
              <div className="field-wrap">
                <label>
                  {form.direction === 'given'
                    ? T('যাকে ঋণ দিচ্ছেন *', 'Borrower name *')
                    : T('যার কাছ থেকে ঋণ নেওয়া হয়েছে *', 'Lender name *')}
                </label>
                <NameAutocomplete
                  required
                  value={form.lender}
                  options={loanPersonOptions}
                  placeholder={T('নাম লিখুন বা আগের তালিকা থেকে বাছাই করুন', 'Type new or pick existing')}
                  newHintLabel={T('নতুন নাম হিসেবে যোগ হবে:', 'Will add as new:')}
                  onChange={(val) => setForm({ ...form, lender: val })}
                  onSelectOption={(opt) => {
                    const savedPhone = loanPersonMap.get(opt.name.toLowerCase())?.phone;
                    setForm((prev) => ({
                      ...prev,
                      lender: opt.name,
                      phone: savedPhone || prev.phone,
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
                <label>
                  {form.direction === 'given'
                    ? T('ইতিমধ্যে আদায় (৳)', 'Already collected (৳)')
                    : T('ইতিমধ্যে পরিশোধিত (৳)', 'Already repaid (৳)')}
                </label>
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
                  placeholder={
                    form.direction === 'given'
                      ? T('যেমন: ব্যক্তিগত প্রয়োজনে ধার', 'e.g. Personal short-term loan')
                      : T('যেমন: পণ্য কেনার জন্য', 'e.g. For buying stock')
                  }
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
