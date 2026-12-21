import React, { useState } from 'react';
import { useApp } from '../AppContext';
import { DataTable, Modal, PageHead } from '../components/ui';
import { dateFmt, money, num, today } from '../utils';

export function ReturnsPage({ initialSaleId = '' }: { initialSaleId?: string }) {
  const { T, lang, returns, sales, purchases, createReturn, toast } = useApp();
  const [open, setOpen] = useState(Boolean(initialSaleId));
  const [type, setType] = useState<'sale' | 'purchase'>('sale');
  const [refKey, setRefKey] = useState(initialSaleId ? `sale|${initialSaleId}` : '');
  const [qty, setQty] = useState(1);
  const [restock, setRestock] = useState(true);
  const [date, setDate] = useState(today());
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const saleOptions = sales.filter((s) => s.qty > num(s.returned));
  const purchaseOptions = purchases.flatMap((p) =>
    p.lines.map((l, idx) => ({ p, l, idx })).filter(({ l }) => l.qty > num(l.returned))
  );

  const openModal = () => {
    setType('sale');
    setRefKey(saleOptions[0] ? `sale|${saleOptions[0].id}` : purchaseOptions[0] ? `purchase|${purchaseOptions[0].p.id}|${purchaseOptions[0].idx}` : '');
    setQty(1);
    setRestock(true);
    setDate(today());
    setReason('');
    setOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refKey) {
      toast(T('মূল ইনভয়েস নির্বাচন করুন', 'Select original invoice'));
      return;
    }
    setSaving(true);
    try {
      const parts = refKey.split('|');
      if (parts[0] === 'sale') {
        await createReturn({
          type: 'sale',
          saleId: parts[1],
          qty: num(qty),
          restock,
          date,
          reason,
        });
      } else {
        await createReturn({
          type: 'purchase',
          purchaseId: parts[1],
          purchaseLineIndex: Number(parts[2]),
          qty: num(qty),
          restock: false,
          date,
          reason,
        });
      }
      toast(T('রিটার্ন সংরক্ষণ হয়েছে', 'Return recorded'));
      setOpen(false);
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHead
        title={T('রিটার্ন ও এক্সচেঞ্জ', 'Returns & exchanges')}
        sub={T('মূল লেনদেনের ইতিহাস অক্ষত রেখে রিটার্ন রেকর্ড করুন', 'Record returns without deleting original transactions')}
        action={
          <button type="button" className="btn" onClick={openModal}>
            + {T('নতুন রিটার্ন', 'New return')}
          </button>
        }
      />

      <div className="notice" style={{ marginBottom: 15 }}>
        {T(
          'এক্সচেঞ্জ করতে প্রথমে পুরোনো বিক্রয়ের রিটার্ন নিন, এরপর নতুন বিক্রয় তৈরি করুন। দুই রেকর্ডেই মূল ইতিহাস থাকবে।',
          'For an exchange, return the original sale first, then create a new sale. Both records remain in history.'
        )}
      </div>

      <div className="panel">
        <h3>{T('রিটার্ন হিস্টোরি', 'Return history')}</h3>
        <DataTable
          headers={[T('রেফারেন্স', 'Reference'), T('তারিখ', 'Date'), T('ধরন', 'Type'), T('পণ্য', 'Product'), T('পরিমাণ', 'Qty'), T('মূল্য', 'Amount'), T('স্ট্যাটাস', 'Status')]}
          isEmpty={returns.length === 0}
          emptyText={T('এখনো কোনো তথ্য নেই', 'No records yet')}
        >
          {returns.slice().reverse().map((x) => (
            <tr key={x.id}>
              <td>{x.ref}</td>
              <td>{dateFmt(x.date, lang)}</td>
              <td>{x.type === 'sale' ? T('বিক্রয় রিটার্ন', 'Sales return') : T('ক্রয় রিটার্ন', 'Purchase return')}</td>
              <td>{x.productName || '—'}</td>
              <td>{x.qty}</td>
              <td>{money(x.amount)}</td>
              <td>{x.restock ? T('স্টকে ফিরেছে', 'Restocked') : T('ড্যামেজ', 'Damaged')}</td>
            </tr>
          ))}
        </DataTable>
      </div>

      {open ? (
        <Modal title={T('নতুন রিটার্ন', 'New return')} onClose={() => setOpen(false)} maxWidth={560}>
          <form onSubmit={submit}>
            <div className="form-grid">
              <div className="field-wrap">
                <label>{T('রিটার্নের ধরন', 'Return type')}</label>
                <select
                  className="field"
                  value={type}
                  onChange={(e) => {
                    const next = e.target.value as 'sale' | 'purchase';
                    setType(next);
                    if (next === 'sale' && saleOptions[0]) setRefKey(`sale|${saleOptions[0].id}`);
                    else if (next === 'purchase' && purchaseOptions[0]) setRefKey(`purchase|${purchaseOptions[0].p.id}|${purchaseOptions[0].idx}`);
                    else setRefKey('');
                  }}
                >
                  <option value="sale">{T('বিক্রয় রিটার্ন', 'Sales return')}</option>
                  <option value="purchase">{T('ক্রয় রিটার্ন', 'Purchase return')}</option>
                </select>
              </div>
              <div className="field-wrap">
                <label>{T('তারিখ', 'Date')} *</label>
                <input className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              </div>
              <div className="field-wrap full">
                <label>{T('মূল ইনভয়েস', 'Original invoice')} *</label>
                <select className="field" value={refKey} onChange={(e) => setRefKey(e.target.value)} required>
                  <option value="">{T('নির্বাচন করুন...', 'Select...')}</option>
                  {type === 'sale'
                    ? saleOptions.map((s) => (
                        <option key={s.id} value={`sale|${s.id}`}>
                          {s.invoice} · {s.productName} · {s.qty - num(s.returned)} {T('বাকি', 'left')}
                        </option>
                      ))
                    : purchaseOptions.map(({ p, l, idx }) => (
                        <option key={`${p.id}_${idx}`} value={`purchase|${p.id}|${idx}`}>
                          {p.invoice} · {l.productName} · {l.variantName} · {l.qty - num(l.returned)} {T('বাকি', 'left')}
                        </option>
                      ))}
                </select>
              </div>
              <div className="field-wrap">
                <label>{T('রিটার্ন পরিমাণ', 'Return quantity')} *</label>
                <input className="field" type="number" min="1" step="1" value={qty} onChange={(e) => setQty(num(e.target.value))} required />
              </div>
              {type === 'sale' ? (
                <div className="field-wrap">
                  <label>{T('বিক্রয় রিটার্নে স্টক?', 'Restock returned sale item?')}</label>
                  <select className="field" value={restock ? 'yes' : 'no'} onChange={(e) => setRestock(e.target.value === 'yes')}>
                    <option value="yes">{T('হ্যাঁ, বিক্রয়যোগ্য', 'Yes, saleable')}</option>
                    <option value="no">{T('না, ড্যামেজ', 'No, damaged')}</option>
                  </select>
                </div>
              ) : null}
              <div className="field-wrap full">
                <label>{T('কারণ', 'Reason')}</label>
                <textarea className="field" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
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
