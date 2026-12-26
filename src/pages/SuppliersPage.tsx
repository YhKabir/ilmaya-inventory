import React, { useState } from 'react';
import { useApp } from '../AppContext';
import { DataTable, Modal, NameAutocomplete, PageHead, StatCard, type NameAutocompleteOption } from '../components/ui';
import type { Supplier } from '../types';
import { calcSupplierDue, dateFmt, money, num, today } from '../utils';

export function SuppliersPage() {
  const { T, lang, suppliers, purchases, supplierPayments, returns, saveSupplier, addSupplierPayment, toast } = useApp();
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null);
  const [paying, setPaying] = useState<Supplier | null>(null);
  const [ledger, setLedger] = useState<Supplier | null>(null);

  const dueOf = (sid: string) => calcSupplierDue(sid, suppliers, purchases, supplierPayments, returns);
  const totalDue = suppliers.reduce((a, s) => a + dueOf(s.id), 0);

  return (
    <div>
      <PageHead
        title={T('সাপ্লায়ার লেজার', 'Supplier ledger')}
        sub={T('ক্রয়, পরিশোধ ও বকেয়া হিসাব', 'Purchases, payments and outstanding dues')}
        action={
          <button type="button" className="btn" onClick={() => setEditing('new')}>
            + {T('সাপ্লায়ার যোগ', 'Add supplier')}
          </button>
        }
      />

      <div className="stats">
        <StatCard label={T('সাপ্লায়ার সংখ্যা', 'Suppliers')} value={suppliers.length} />
        <StatCard label={T('মোট বকেয়া', 'Total due')} value={money(totalDue)} />
      </div>

      <DataTable
        headers={[T('নাম', 'Name'), T('ফোন', 'Phone'), T('ঠিকানা', 'Address'), T('বকেয়া', 'Due'), T('কাজ', 'Actions')]}
        isEmpty={suppliers.length === 0}
        emptyText={T('এখনো কোনো তথ্য নেই', 'No records yet')}
      >
        {suppliers.map((s) => (
          <tr key={s.id}>
            <td><b>{s.name}</b></td>
            <td>{s.phone || '—'}</td>
            <td>{s.address || '—'}</td>
            <td>{money(dueOf(s.id))}</td>
            <td>
              <div className="actions">
                <button type="button" className="icon-btn" onClick={() => setEditing(s)}>✎</button>
                <button type="button" className="icon-btn" onClick={() => setPaying(s)}>{T('পেমেন্ট', 'Pay')}</button>
                <button type="button" className="icon-btn" onClick={() => setLedger(s)}>{T('লেজার', 'Ledger')}</button>
              </div>
            </td>
          </tr>
        ))}
      </DataTable>

      {editing ? (
        <SupplierModal
          existing={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            await saveSupplier(input);
            toast(T('সংরক্ষণ হয়েছে', 'Saved successfully'));
            setEditing(null);
          }}
        />
      ) : null}

      {paying ? (
        <SupplierPayModal
          supplier={paying}
          due={dueOf(paying.id)}
          onClose={() => setPaying(null)}
          onSave={async (input) => {
            await addSupplierPayment(input);
            toast(T('পেমেন্ট সংরক্ষণ হয়েছে', 'Payment recorded'));
            setPaying(null);
          }}
        />
      ) : null}

      {ledger ? (
        <Modal title={`${ledger.name} — ${T('লেজার', 'Ledger')}`} onClose={() => setLedger(null)}>
          <div className="summary-row" style={{ marginBottom: 12 }}>
            <span>{T('বর্তমান বকেয়া', 'Current due')}</span>
            <b>{money(dueOf(ledger.id))}</b>
          </div>
          {(() => {
            const entries = [
              ...purchases
                .filter((x) => x.supplierId === ledger.id)
                .map((x) => ({ date: x.date, type: T('ক্রয়', 'Purchase'), ref: x.invoice, debit: x.total, credit: x.paid })),
              ...supplierPayments
                .filter((x) => x.supplierId === ledger.id)
                .map((x) => ({ date: x.date, type: T('পেমেন্ট', 'Payment'), ref: x.ref || '—', debit: 0, credit: x.amount })),
              ...returns
                .filter((x) => x.type === 'purchase' && x.supplierId === ledger.id)
                .map((x) => ({ date: x.date, type: T('ক্রয় রিটার্ন', 'Purchase return'), ref: x.ref, debit: 0, credit: x.amount })),
            ].sort((a, b) => a.date.localeCompare(b.date));
            return (
              <DataTable
                headers={[T('তারিখ', 'Date'), T('ধরন', 'Type'), T('রেফারেন্স', 'Reference'), T('ক্রয়/ডেবিট', 'Debit'), T('পেমেন্ট/ক্রেডিট', 'Credit')]}
                isEmpty={entries.length === 0}
                emptyText={T('এখনো কোনো লেনদেন নেই', 'No ledger entries yet')}
              >
                {entries.map((r, i) => (
                  <tr key={i}>
                    <td>{dateFmt(r.date, lang)}</td>
                    <td>{r.type}</td>
                    <td>{r.ref}</td>
                    <td>{money(r.debit)}</td>
                    <td>{money(r.credit)}</td>
                  </tr>
                ))}
              </DataTable>
            );
          })()}
          <div className="modal-foot">
            <button type="button" className="btn" onClick={() => setLedger(null)}>
              {T('বন্ধ করুন', 'Close')}
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function SupplierModal({
  existing,
  onClose,
  onSave,
}: {
  existing: Supplier | null;
  onClose: () => void;
  onSave: (input: { id?: string; name: string; phone: string; address: string; openingDue: number }) => Promise<void>;
}) {
  const { T, suppliers, purchases, supplierPayments, returns, toast } = useApp();
  const [name, setName] = useState(existing?.name || '');
  const [phone, setPhone] = useState(existing?.phone || '');
  const [address, setAddress] = useState(existing?.address || '');
  const [openingDue, setOpeningDue] = useState(existing?.openingDue || 0);
  const [saving, setSaving] = useState(false);

  const supplierOptions: NameAutocompleteOption[] = suppliers.map((s) => {
    const due = calcSupplierDue(s.id, suppliers, purchases, supplierPayments, returns);
    return {
      id: s.id,
      name: s.name,
      sub: s.phone || undefined,
      meta: due > 0 ? `${T('বকেয়া', 'Due')} ${money(due)}` : T('পুরাতন', 'Existing'),
      tone: due > 0 ? 'danger' : 'success',
    };
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast(T('সাপ্লায়ারের নাম আবশ্যক', 'Supplier name required'));
      return;
    }
    setSaving(true);
    try {
      await onSave({ id: existing?.id, name, phone, address, openingDue: num(openingDue) });
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={existing ? T('সাপ্লায়ার সম্পাদনা', 'Edit supplier') : T('সাপ্লায়ার যোগ', 'Add supplier')} onClose={onClose} maxWidth={540}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <div className="field-wrap">
            <label>{T('সাপ্লায়ারের নাম', 'Supplier name')} *</label>
            <NameAutocomplete
              required
              value={name}
              options={supplierOptions}
              placeholder={T('নাম লিখুন বা আগের তালিকা দেখুন', 'Type new or see existing')}
              newHintLabel={T('নতুন সাপ্লায়ার হিসেবে যোগ হবে:', 'Will add as new supplier:')}
              onChange={setName}
              onSelectOption={(opt) => {
                const matched = suppliers.find((s) => s.id === opt.id);
                if (matched) {
                  setName(matched.name);
                  if (matched.phone && !phone) setPhone(matched.phone);
                  if (matched.address && !address) setAddress(matched.address);
                }
              }}
            />
          </div>
          <div className="field-wrap">
            <label>{T('ফোন', 'Phone')}</label>
            <input className="field" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="field-wrap">
            <label>{T('ঠিকানা', 'Address')}</label>
            <input className="field" value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <div className="field-wrap">
            <label>{T('প্রারম্ভিক বকেয়া', 'Opening due')}</label>
            <input className="field" type="number" min="0" step="0.01" value={openingDue} onChange={(e) => setOpeningDue(num(e.target.value))} />
          </div>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn secondary" onClick={onClose}>{T('বাতিল', 'Cancel')}</button>
          <button type="submit" className="btn" disabled={saving}>{T('সংরক্ষণ করুন', 'Save')}</button>
        </div>
      </form>
    </Modal>
  );
}

function SupplierPayModal({
  supplier,
  due,
  onClose,
  onSave,
}: {
  supplier: Supplier;
  due: number;
  onClose: () => void;
  onSave: (input: { supplierId: string; date: string; amount: number; method: string; ref: string }) => Promise<void>;
}) {
  const { T, toast } = useApp();
  const [date, setDate] = useState(today());
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('Cash');
  const [ref, setRef] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = num(amount);
    if (!val || val > due) {
      toast(T('বকেয়ার চেয়ে বেশি পেমেন্ট দেওয়া যাবে না', 'Payment cannot exceed due'));
      return;
    }
    setSaving(true);
    try {
      await onSave({ supplierId: supplier.id, date, amount: val, method, ref });
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={T('সাপ্লায়ার পেমেন্ট', 'Supplier payment')} onClose={onClose} maxWidth={500}>
      <p><b>{supplier.name}</b> · {T('বর্তমান বকেয়া', 'Current due')}: {money(due)}</p>
      <form onSubmit={submit}>
        <div className="form-grid">
          <div className="field-wrap">
            <label>{T('তারিখ', 'Date')} *</label>
            <input className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <div className="field-wrap">
            <label>{T('পরিশোধের পরিমাণ', 'Payment amount')} *</label>
            <input className="field" type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </div>
          <div className="field-wrap">
            <label>{T('পেমেন্ট মাধ্যম', 'Payment method')}</label>
            <input className="field" value={method} onChange={(e) => setMethod(e.target.value)} />
          </div>
          <div className="field-wrap">
            <label>{T('রেফারেন্স', 'Reference')}</label>
            <input className="field" value={ref} onChange={(e) => setRef(e.target.value)} />
          </div>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn secondary" onClick={onClose}>{T('বাতিল', 'Cancel')}</button>
          <button type="submit" className="btn" disabled={saving}>{T('সংরক্ষণ করুন', 'Save')}</button>
        </div>
      </form>
    </Modal>
  );
}
