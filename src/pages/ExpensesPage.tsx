import React, { useState } from 'react';
import { useApp } from '../AppContext';
import { DataTable, Modal, PageHead, StatCard } from '../components/ui';
import { CHARITY_CATEGORY, dateFmt, isCharityExpense, money, num, today, wholeMoney } from '../utils';

export function ExpensesPage() {
  const { T, lang, expenses, isOwner, addExpense, deleteExpense, toast } = useApp();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(today());
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const total = expenses.reduce((a, x) => a + num(x.amount), 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await addExpense({ date, category, amount: num(amount), note });
      toast(T('খরচ সংরক্ষণ হয়েছে', 'Expense saved'));
      setOpen(false);
      setCategory('');
      setAmount('');
      setNote('');
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!isOwner) return;
    setDeletingId(id);
    try {
      await deleteExpense(id);
      setConfirmDeleteId(null);
      toast(T('মুছে ফেলা হয়েছে · টাকা ক্যাশে ফেরত যুক্ত হয়েছে', 'Deleted · amount returned to cash'));
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div>
      <PageHead
        title={T('পরিচালন খরচ', 'Operating expenses')}
        sub={T('ক্রয়মূল্যের বাইরে ব্যবসা পরিচালনার খরচ', 'Business operating costs outside inventory purchases')}
        action={
          <button type="button" className="btn" onClick={() => setOpen(true)}>
            + {T('নতুন খরচ', 'Add expense')}
          </button>
        }
      />

      <div className="stats">
        <StatCard label={T('মোট পরিচালন খরচ', 'Total operating expenses')} value={money(total)} />
      </div>

      <DataTable
        headers={
          isOwner
            ? [T('তারিখ', 'Date'), T('খাত', 'Category'), T('বিবরণ', 'Description'), T('পরিমাণ', 'Amount'), T('কাজ', 'Action')]
            : [T('তারিখ', 'Date'), T('খাত', 'Category'), T('বিবরণ', 'Description'), T('পরিমাণ', 'Amount')]
        }
        isEmpty={expenses.length === 0}
        emptyText={T('এখনো কোনো তথ্য নেই', 'No records yet')}
      >
        {expenses.slice().reverse().map((x) => {
          const charity = isCharityExpense(x);
          return (
            <tr key={x.id} style={charity ? { background: '#fdf6e4' } : undefined}>
              <td>{dateFmt(x.date, lang)}</td>
              <td>
                <b style={charity ? { color: '#650b2c' } : undefined}>{x.category}</b>
              </td>
              <td>{String(x.note || '').replace(/\s*\[charity:\d{4}-\d{2}\]/g, '') || '—'}</td>
              <td><b>{charity && Number.isInteger(num(x.amount)) ? wholeMoney(x.amount) : money(x.amount)}</b></td>
              {isOwner ? (
                <td>
                  {confirmDeleteId === x.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        className="btn danger"
                        disabled={deletingId === x.id}
                        style={{ minHeight: 26, padding: '2px 9px', fontSize: 11.5 }}
                        onClick={() => void handleDelete(x.id)}
                      >
                        {deletingId === x.id ? T('মুছছে...', '...') : T('মুছুন', 'Delete')}
                      </button>
                      <button
                        type="button"
                        className="btn secondary"
                        style={{ minHeight: 26, padding: '2px 8px', fontSize: 11.5 }}
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        {T('না', 'No')}
                      </button>
                    </div>
                  ) : (
                    <button type="button" className="icon-btn" onClick={() => setConfirmDeleteId(x.id)}>×</button>
                  )}
                </td>
              ) : null}
            </tr>
          );
        })}
      </DataTable>

      {open ? (
        <Modal title={T('নতুন খরচ যোগ', 'Add expense')} onClose={() => setOpen(false)} maxWidth={500}>
          <form onSubmit={submit}>
            <div className="form-grid">
              <div className="field-wrap">
                <label>{T('তারিখ', 'Date')} *</label>
                <input className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              </div>
              <div className="field-wrap">
                <label>{T('খরচের খাত', 'Category')} *</label>
                <input
                  className="field"
                  list="ilmaya-expense-categories"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  required
                />
                <datalist id="ilmaya-expense-categories">
                  <option value={CHARITY_CATEGORY} />
                  <option value={T('ডেলিভারি', 'Delivery')} />
                  <option value={T('প্যাকেজিং', 'Packaging')} />
                  <option value={T('বিজ্ঞাপন', 'Marketing')} />
                  <option value={T('যাতায়াত', 'Transport')} />
                </datalist>
              </div>
              <div className="field-wrap">
                <label>{T('পরিমাণ', 'Amount')} *</label>
                <input className="field" type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
              </div>
              <div className="field-wrap full">
                <label>{T('বিবরণ', 'Description')}</label>
                <textarea className="field" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn secondary" onClick={() => setOpen(false)}>{T('বাতিল', 'Cancel')}</button>
              <button type="submit" className="btn" disabled={saving}>{T('সংরক্ষণ করুন', 'Save')}</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
