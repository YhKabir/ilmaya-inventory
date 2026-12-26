import React, { useState } from 'react';
import { useApp } from '../AppContext';
import { DataTable, Modal, NameAutocomplete, PageHead, StatCard, type NameAutocompleteOption } from '../components/ui';
import type { Purchase } from '../types';
import { calcSupplierDue, dateFmt, money, num, productStock, today } from '../utils';

interface DraftLine {
  key: string;
  variantId: string;
  qty: number;
  unit: number;
  newProductName: string;
  newCode: string;
  newColor: string;
  newSize: string;
  newSku: string;
}

export function PurchaseModal({
  existing,
  onClose,
}: {
  existing?: Purchase | null;
  onClose: () => void;
}) {
  const { T, suppliers, purchases, supplierPayments, returns, products, createPurchase, updatePurchase, toast } = useApp();

  const variantOptions: Array<{ value: string; label: string }> = [];
  products
    .filter((p) => p.active)
    .forEach((p) => {
      if (p.variants?.length) {
        p.variants.forEach((v) =>
          variantOptions.push({
            value: v.id,
            label: `${p.name} · ${v.color}/${v.size} · ${T('স্টক', 'Stock')} ${v.stock}`,
          })
        );
      } else {
        variantOptions.push({
          value: `prod:${p.id}`,
          label: `${p.name} · ${T('স্টক', 'Stock')} ${productStock(p)}`,
        });
      }
    });

  const existingSup = existing?.supplierId ? suppliers.find((s) => s.id === existing.supplierId) : null;
  const [supplierId, setSupplierId] = useState(
    existing?.supplierId || '__new__'
  );
  const [newSupplierName, setNewSupplierName] = useState(
    existingSup?.name || existing?.supplierName || ''
  );
  const [date, setDate] = useState(existing?.date || today());
  const [extra, setExtra] = useState(existing?.extra || 0);
  const [discount, setDiscount] = useState(existing?.discount || 0);
  const [paid, setPaid] = useState(existing?.paid || 0);
  const [saving, setSaving] = useState(false);

  const supplierOptions: NameAutocompleteOption[] = suppliers.map((s) => {
    const supDue = calcSupplierDue(s.id, suppliers, purchases, supplierPayments, returns);
    return {
      id: s.id,
      name: s.name,
      sub: s.phone || undefined,
      meta: supDue > 0 ? `${T('বকেয়া', 'Due')} ${money(supDue)}` : T('পুরাতন', 'Existing'),
      tone: supDue > 0 ? 'danger' : 'success',
    };
  });

  const [lines, setLines] = useState<DraftLine[]>(() => {
    if (existing?.lines?.length) {
      return existing.lines.map((l, i) => ({
        key: `e_${i}`,
        variantId: l.variantId,
        qty: num(l.qty) || 1,
        unit: num(l.unitCost),
        newProductName: '',
        newCode: '',
        newColor: '',
        newSize: '',
        newSku: '',
      }));
    }
    return [
      {
        key: `n_${Date.now()}`,
        variantId: variantOptions[0]?.value || '__new__',
        qty: 1,
        unit: 0,
        newProductName: '',
        newCode: '',
        newColor: '',
        newSize: '',
        newSku: '',
      },
    ];
  });

  const updateLine = (key: string, patch: Partial<DraftLine>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };

  const subtotal = lines.reduce((a, l) => a + Math.floor(num(l.qty)) * num(l.unit), 0);
  const total = subtotal + num(extra) - num(discount);
  const due = total - num(paid);

  const addLine = () => {
    setLines((prev) => [
      ...prev,
      {
        key: `n_${Date.now()}_${prev.length}`,
        variantId: '__new__',
        qty: 1,
        unit: 0,
        newProductName: '',
        newCode: '',
        newColor: '',
        newSize: '',
        newSku: '',
      },
    ]);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const typedSup = newSupplierName.trim();
    const exactMatch = typedSup
      ? suppliers.find((s) => s.name.trim().toLowerCase() === typedSup.toLowerCase())
      : undefined;
    const resolvedSupplierId = exactMatch
      ? exactMatch.id
      : supplierId && supplierId !== '__new__' && suppliers.find((s) => s.id === supplierId)?.name.trim().toLowerCase() === typedSup.toLowerCase()
      ? supplierId
      : '__new__';
    if (resolvedSupplierId === '__new__' && !typedSup) {
      toast(T('সাপ্লায়ারের নাম লিখুন বা বাছাই করুন', 'Enter or select a supplier name'));
      return;
    }
    setSaving(true);
    try {
      if (existing) {
        await updatePurchase(existing, {
          supplierId: resolvedSupplierId,
          newSupplierName: typedSup,
          date,
          extra: num(extra),
          discount: num(discount),
          paid: num(paid),
          lines: lines.map((l) => ({ variantId: l.variantId, qty: num(l.qty), unit: num(l.unit) })),
        });
        toast(T('ইনভয়েস আপডেট হয়েছে', 'Invoice updated'));
      } else {
        await createPurchase({
          supplierId: resolvedSupplierId,
          newSupplierName: typedSup,
          date,
          extra: num(extra),
          discount: num(discount),
          paid: num(paid),
          lines: lines.map((l) => ({
            variantId: l.variantId,
            qty: num(l.qty),
            unit: num(l.unit),
            fresh:
              l.variantId === '__new__'
                ? {
                    name: l.newProductName,
                    code: l.newCode,
                    color: l.newColor,
                    size: l.newSize,
                    sku: l.newSku,
                  }
                : undefined,
          })),
        });
        toast(T('ক্রয় সংরক্ষণ হয়েছে', 'Purchase saved'));
      }
      onClose();
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={existing ? `${T('ইনভয়েস এডিট', 'Edit invoice')} · ${existing.invoice}` : T('নতুন ক্রয় ইনভয়েস', 'New purchase invoice')}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <div className="form-grid">
          <div className="field-wrap">
            <label>{T('সাপ্লায়ার', 'Supplier')} *</label>
            <NameAutocomplete
              required
              value={newSupplierName}
              options={supplierOptions}
              placeholder={T('নতুন নাম লিখুন বা পুরাতন বাছাই করুন', 'Type new or pick existing')}
              newHintLabel={T('নতুন সাপ্লায়ার হিসেবে যোগ হবে:', 'Will add as new supplier:')}
              onChange={(val) => {
                setNewSupplierName(val);
                const exact = suppliers.find((s) => s.name.trim().toLowerCase() === val.trim().toLowerCase());
                setSupplierId(exact ? exact.id : '__new__');
              }}
              onSelectOption={(opt) => {
                if (opt.id) setSupplierId(opt.id);
              }}
            />
          </div>
          <div className="field-wrap">
            <label>{T('তারিখ', 'Date')} *</label>
            <input className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
        </div>

        <h3 style={{ margin: '16px 0 8px', color: '#650b2c', fontSize: 15 }}>{T('পণ্যের লাইন', 'Product lines')}</h3>
        {lines.map((l) => (
          <div className="line-row" key={l.key}>
            <div style={{ display: 'grid', gap: 10 }}>
              <div className="field-wrap full">
                <label>{T('পণ্য / ভ্যারিয়েন্ট', 'Product / variant')}</label>
                <select className="field" value={l.variantId} onChange={(e) => updateLine(l.key, { variantId: e.target.value })}>
                  {!existing ? <option value="__new__">{T('+ নতুন পণ্য ও ভ্যারিয়েন্ট লিখুন', '+ Enter new product and variant')}</option> : null}
                  {variantOptions.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              {l.variantId === '__new__' && !existing ? (
                <div className="form-grid">
                  <div className="field-wrap">
                    <label>{T('নতুন পণ্যের নাম', 'New product name')} *</label>
                    <input className="field" value={l.newProductName} onChange={(e) => updateLine(l.key, { newProductName: e.target.value })} required />
                  </div>
                  <div className="field-wrap">
                    <label>{T('ডিজাইন কোড (ঐচ্ছিক)', 'Design code (optional)')}</label>
                    <input className="field" value={l.newCode} onChange={(e) => updateLine(l.key, { newCode: e.target.value })} />
                  </div>
                  <div className="field-wrap">
                    <label>{T('রং (ঐচ্ছিক)', 'Color (optional)')}</label>
                    <input className="field" value={l.newColor} onChange={(e) => updateLine(l.key, { newColor: e.target.value })} />
                  </div>
                  <div className="field-wrap">
                    <label>{T('সাইজ (ঐচ্ছিক)', 'Size (optional)')}</label>
                    <input className="field" value={l.newSize} onChange={(e) => updateLine(l.key, { newSize: e.target.value })} />
                  </div>
                  <div className="field-wrap">
                    <label>SKU</label>
                    <input className="field" value={l.newSku} onChange={(e) => updateLine(l.key, { newSku: e.target.value })} />
                  </div>
                </div>
              ) : null}
              <div className="form-grid">
                <div className="field-wrap">
                  <label>{T('পরিমাণ', 'Qty')} *</label>
                  <input className="field" type="number" min="1" step="1" value={l.qty} onChange={(e) => updateLine(l.key, { qty: num(e.target.value) })} required />
                </div>
                <div className="field-wrap">
                  <label>{T('ইউনিট ক্রয়মূল্য', 'Unit purchase cost')} *</label>
                  <input className="field" type="number" min="0" step="0.01" value={l.unit} onChange={(e) => updateLine(l.key, { unit: num(e.target.value) })} required />
                </div>
              </div>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={() => lines.length > 1 && setLines((prev) => prev.filter((x) => x.key !== l.key))}
            >
              ×
            </button>
          </div>
        ))}
        <button type="button" className="btn secondary" onClick={addLine}>
          + {T('আরেকটি পণ্য', 'Add another item')}
        </button>

        <div className="form-grid" style={{ marginTop: 14 }}>
          <div className="field-wrap">
            <label>{T('অতিরিক্ত খরচ (যেমন পরিবহন)', 'Additional costs (e.g. transport)')}</label>
            <input className="field" type="number" min="0" step="0.01" value={extra} onChange={(e) => setExtra(num(e.target.value))} />
          </div>
          <div className="field-wrap">
            <label>{T('ডিসকাউন্ট', 'Discount')}</label>
            <input className="field" type="number" min="0" step="0.01" value={discount} onChange={(e) => setDiscount(num(e.target.value))} />
          </div>
          <div className="field-wrap">
            <label>{T('পরিশোধিত টাকা', 'Paid amount')}</label>
            <input className="field" type="number" min="0" step="0.01" value={paid} onChange={(e) => setPaid(num(e.target.value))} />
          </div>
        </div>

        <div className="panel" style={{ marginTop: 14 }}>
          <div className="summary-row"><span>{T('পণ্যের মোট মূল্য', 'Items subtotal')}</span><b>{money(subtotal)}</b></div>
          <div className="summary-row"><span>{T('অতিরিক্ত খরচ', 'Additional costs')}</span><b>{money(extra)}</b></div>
          <div className="summary-row"><span>{T('ডিসকাউন্ট', 'Discount')}</span><b>{money(discount)}</b></div>
          <div className="summary-row"><b>{T('সর্বমোট ল্যান্ডেড কস্ট', 'Total landed cost')}</b><b>{money(total)}</b></div>
          <div className="summary-row"><span>{T('পরিশোধিত টাকা', 'Paid amount')}</span><b>{money(paid)}</b></div>
          <div className="summary-row"><b>{T('বাকি টাকা', 'Remaining due')}</b><b>{money(due)}</b></div>
        </div>

        <div className="modal-foot">
          <button type="button" className="btn secondary" onClick={onClose}>{T('বাতিল', 'Cancel')}</button>
          <button type="submit" className="btn" disabled={saving}>
            {saving ? T('সংরক্ষণ হচ্ছে...', 'Saving...') : T('সংরক্ষণ করুন', 'Save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function PurchasesPage() {
  const { T, lang, purchases, suppliers, isOwner, deletePurchase, toast } = useApp();
  const [showNew, setShowNew] = useState(false);
  const [detail, setDetail] = useState<Purchase | null>(null);
  const [editing, setEditing] = useState<Purchase | null>(null);

  const totalVal = purchases.reduce((a, x) => a + num(x.total), 0);
  const totalDue = purchases.reduce((a, x) => a + num(x.total) - num(x.paid), 0);

  const handleDelete = async (p: Purchase) => {
    if (!isOwner) return;
    if (!window.confirm(T(`ইনভয়েস ${p.invoice} ডিলিট করবেন?`, `Delete invoice ${p.invoice}?`))) return;
    try {
      await deletePurchase(p);
      toast(T('ইনভয়েস ডিলিট ও স্টক সমন্বয় হয়েছে', 'Invoice deleted and stock adjusted'));
      setDetail(null);
    } catch (err) {
      toast((err as Error).message);
    }
  };

  return (
    <div>
      <PageHead
        title={T('ক্রয় ব্যবস্থাপনা', 'Purchase management')}
        sub={T('ইনভয়েসে ক্লিক করে সম্পূর্ণ ক্রয় বিবরণ দেখুন', 'Tap an invoice to view full purchase details')}
        action={
          <button type="button" className="btn" onClick={() => setShowNew(true)}>
            + {T('নতুন ক্রয় ইনভয়েস', 'New purchase invoice')}
          </button>
        }
      />

      <div className="stats">
        <StatCard label={T('মোট ক্রয় ইনভয়েস', 'Purchase invoices')} value={purchases.length} />
        <StatCard label={T('মোট ক্রয় মূল্য', 'Purchase value')} value={money(totalVal)} />
        <StatCard label={T('ক্রয় বকেয়া', 'Purchase due')} value={money(totalDue)} />
      </div>

      <DataTable
        headers={[T('ইনভয়েস', 'Invoice'), T('তারিখ', 'Date'), T('সাপ্লায়ার', 'Supplier'), T('লাইন', 'Lines'), T('মোট ল্যান্ডেড কস্ট', 'Total landed cost'), T('পরিশোধ', 'Paid'), T('বকেয়া', 'Due')]}
        isEmpty={purchases.length === 0}
        emptyText={T('এখনো কোনো তথ্য নেই', 'No records yet')}
      >
        {purchases.slice().reverse().map((x) => (
          <tr key={x.id}>
            <td>
              <button type="button" className="text-link" onClick={() => setDetail(x)}>
                {x.invoice}
              </button>
            </td>
            <td>{dateFmt(x.date, lang)}</td>
            <td>{suppliers.find((s) => s.id === x.supplierId)?.name || x.supplierName || '—'}</td>
            <td>{x.lines.length} {T('লাইন', 'lines')}</td>
            <td>{money(x.total)}</td>
            <td>{money(x.paid)}</td>
            <td>{money(x.total - x.paid)}</td>
          </tr>
        ))}
      </DataTable>

      {showNew ? <PurchaseModal onClose={() => setShowNew(false)} /> : null}
      {editing ? <PurchaseModal existing={editing} onClose={() => setEditing(null)} /> : null}

      {detail ? (
        <Modal title={`${T('ক্রয় ইনভয়েস', 'Purchase invoice')} · ${detail.invoice}`} onClose={() => setDetail(null)}>
          <div className="summary-row"><span>{T('তারিখ', 'Date')}</span><b>{dateFmt(detail.date, lang)}</b></div>
          <div className="summary-row"><span>{T('সাপ্লায়ার', 'Supplier')}</span><b>{suppliers.find((s) => s.id === detail.supplierId)?.name || detail.supplierName || '—'}</b></div>
          <div className="summary-row"><span>{T('সাবটোটাল', 'Subtotal')}</span><b>{money(detail.subtotal ?? detail.total)}</b></div>
          <div className="summary-row"><span>{T('অতিরিক্ত খরচ', 'Additional costs')}</span><b>{money(detail.extra)}</b></div>
          <div className="summary-row"><span>{T('ডিসকাউন্ট', 'Discount')}</span><b>{money(detail.discount)}</b></div>
          <h3 style={{ margin: '14px 0 8px', color: '#650b2c', fontSize: 15 }}>{T('পণ্যভিত্তিক কস্ট', 'Item cost details')}</h3>
          <DataTable
            headers={[T('পণ্য', 'Product'), T('ভ্যারিয়েন্ট', 'Variant'), T('পরিমাণ', 'Qty'), T('ইউনিট ক্রয়মূল্য', 'Unit cost'), T('লাইন ল্যান্ডেড', 'Line landed'), T('প্রতি ইউনিট', 'Landed / unit')]}
            isEmpty={detail.lines.length === 0}
          >
            {detail.lines.map((l, i) => (
              <tr key={i}>
                <td>{l.productName}</td>
                <td>{l.variantName || '—'}</td>
                <td>{l.qty}</td>
                <td>{money(l.unitCost)}</td>
                <td>{money(l.landed)}</td>
                <td>{money(l.unitLanded)}</td>
              </tr>
            ))}
          </DataTable>
          <div className="summary-row" style={{ marginTop: 10 }}><b>{T('সর্বমোট ল্যান্ডেড কস্ট', 'Total landed cost')}</b><b>{money(detail.total)}</b></div>
          <div className="summary-row"><span>{T('পরিশোধিত', 'Paid')}</span><b>{money(detail.paid)}</b></div>
          <div className="summary-row"><span>{T('বকেয়া', 'Due')}</span><b>{money(detail.total - detail.paid)}</b></div>
          <div className="quick-actions" style={{ marginTop: 16 }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const p = detail;
                setDetail(null);
                setEditing(p);
              }}
            >
              {T('ইনভয়েস এডিট', 'Edit invoice')}
            </button>
            {isOwner ? (
              <button type="button" className="btn danger" onClick={() => void handleDelete(detail)}>
                {T('ইনভয়েস ডিলিট', 'Delete invoice')}
              </button>
            ) : null}
          </div>
          <div className="modal-foot">
            <button type="button" className="btn secondary" onClick={() => setDetail(null)}>{T('বন্ধ করুন', 'Close')}</button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
