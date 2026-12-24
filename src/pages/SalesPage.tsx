import React, { useState } from 'react';
import { useApp } from '../AppContext';
import { DataTable, Modal, PageHead, StatCard } from '../components/ui';
import type { Sale } from '../types';
import { dateFmt, findVariantRef, money, num, productStock, suggestedSellingPrice, today } from '../utils';

interface DraftSaleItem {
  key: string;
  variantId: string;
  productName: string;
  variantName: string;
  category: string;
  qty: number;
  price: number;
  discount: number;
}

export function SaleModal({ onClose, initialVariantId }: { onClose: () => void; initialVariantId?: string }) {
  const { T, products, createSale, toast } = useApp();

  const opts: Array<{ value: string; label: string }> = [];
  products
    .filter((p) => p.active)
    .forEach((p) => {
      if (p.variants?.length) {
        p.variants.forEach((v) =>
          opts.push({ value: v.id, label: `${p.name} · ${v.color}/${v.size} · ${T('স্টক', 'Stock')} ${v.stock}` })
        );
      } else {
        opts.push({ value: `prod:${p.id}`, label: `${p.name} · ${T('স্টক', 'Stock')} ${productStock(p)}` });
      }
    });

  const initialVid = initialVariantId && findVariantRef(products, initialVariantId)
    ? initialVariantId
    : opts[0]?.value || '';
  const initialRef = initialVariantId ? findVariantRef(products, initialVariantId) : null;
  const initialCost = initialRef
    ? initialRef.variant
      ? num(initialRef.variant.avgCost)
      : num(initialRef.product.avgCost)
    : 0;
  const initialAvail = initialRef
    ? Math.max(0, initialRef.variant ? num(initialRef.variant.stock) : num(initialRef.product.stock))
    : 0;

  const [date, setDate] = useState(today());
  const [customer, setCustomer] = useState('');
  const [items, setItems] = useState<DraftSaleItem[]>([]);
  const [overallDiscount, setOverallDiscount] = useState(0);
  const [showDiscBox, setShowDiscBox] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(Boolean(initialRef));

  const [pickerVid, setPickerVid] = useState(initialVid);
  const [pickerQty, setPickerQty] = useState(initialRef ? (initialAvail > 0 ? 1 : 0) : 1);
  const [pickerPrice, setPickerPrice] = useState(initialRef ? suggestedSellingPrice(initialCost) : 0);
  const [pickerDisc, setPickerDisc] = useState(0);
  const [saving, setSaving] = useState(false);

  const reservedQty = (vid: string) =>
    items.filter((it) => it.variantId === vid).reduce((a, it) => a + num(it.qty), 0);

  const openPicker = () => {
    if (!opts.length) {
      toast(T('আগে পণ্য যোগ করুন', 'Add products first'));
      return;
    }
    const vid = pickerVid || opts[0].value;
    setPickerVid(vid);
    const ref = findVariantRef(products, vid);
    const cost = ref ? (ref.variant ? num(ref.variant.avgCost) : num(ref.product.avgCost)) : 0;
    const avail = ref ? Math.max(0, (ref.variant ? num(ref.variant.stock) : num(ref.product.stock)) - reservedQty(vid)) : 0;
    setPickerPrice(suggestedSellingPrice(cost));
    setPickerQty(avail > 0 ? 1 : 0);
    setPickerDisc(0);
    setPickerOpen(true);
  };

  const syncPickerVid = (vid: string) => {
    setPickerVid(vid);
    const ref = findVariantRef(products, vid);
    const cost = ref ? (ref.variant ? num(ref.variant.avgCost) : num(ref.product.avgCost)) : 0;
    const avail = ref ? Math.max(0, (ref.variant ? num(ref.variant.stock) : num(ref.product.stock)) - reservedQty(vid)) : 0;
    setPickerPrice(suggestedSellingPrice(cost));
    setPickerQty(avail > 0 ? 1 : 0);
    setPickerDisc(0);
  };

  const confirmAddItem = () => {
    const ref = findVariantRef(products, pickerVid);
    if (!ref) return;
    const q = Math.floor(num(pickerQty));
    const pr = num(pickerPrice);
    const dc = num(pickerDisc);
    const avail = (ref.variant ? num(ref.variant.stock) : num(ref.product.stock)) - reservedQty(pickerVid);
    if (!q || q > avail) {
      toast(T('পর্যাপ্ত স্টক নেই', 'Insufficient stock'));
      return;
    }
    if (dc > q * pr) {
      toast(T('ডিসকাউন্ট পণ্যের মোট মূল্যের চেয়ে বেশি হতে পারে না', 'Discount cannot exceed item total'));
      return;
    }
    setItems((prev) => [
      ...prev,
      {
        key: `${Date.now()}_${prev.length}`,
        variantId: pickerVid,
        productName: ref.product.name,
        variantName: ref.variant && (ref.variant.color || ref.variant.size)
          ? [ref.variant.color, ref.variant.size].filter(Boolean).join('/')
          : '—',
        category: ref.product.category || '',
        qty: q,
        price: pr,
        discount: dc,
      },
    ]);
    setPickerOpen(false);
    toast(T('পণ্য তালিকায় যুক্ত হয়েছে', 'Product added to sale'));
  };

  const totalQty = items.reduce((a, it) => a + num(it.qty), 0);
  const grossSum = items.reduce((a, it) => a + num(it.qty) * num(it.price), 0);
  const itemDiscSum = items.reduce((a, it) => a + num(it.discount), 0);
  const effOverall = Math.min(num(overallDiscount), Math.max(0, grossSum - itemDiscSum));
  const netTotal = Math.max(0, grossSum - itemDiscSum - effOverall);

  const pickerRef = findVariantRef(products, pickerVid);
  const pickerAvail = pickerRef
    ? Math.max(0, (pickerRef.variant ? num(pickerRef.variant.stock) : num(pickerRef.product.stock)) - reservedQty(pickerVid))
    : 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!items.length) {
      toast(T('কমপক্ষে একটি পণ্য যোগ করুন', 'Add at least one product'));
      return;
    }
    setSaving(true);
    try {
      await createSale({
        date,
        customer,
        overallDiscount: num(overallDiscount),
        items,
      });
      toast(T('বিক্রয় সংরক্ষণ হয়েছে', 'Sale saved successfully'));
      onClose();
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={T('নতুন বিক্রয়', 'New sale')} onClose={onClose} maxWidth={660}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <div className="field-wrap">
            <label>{T('তারিখ', 'Date')} *</label>
            <input className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <div className="field-wrap">
            <label>{T('ক্রেতার নাম', 'Customer name')}</label>
            <input className="field" value={customer} onChange={(e) => setCustomer(e.target.value)} />
          </div>
        </div>

        <div className="field-wrap" style={{ marginTop: 12 }}>
          <label>{T('পণ্য / ভ্যারিয়েন্ট', 'Product / variant')} *</label>
          <div className="quick-actions" style={{ marginTop: 4 }}>
            <button type="button" className="btn" onClick={openPicker}>
              + {T('পণ্য যোগ করুন', 'Add Product')}
            </button>
            <button type="button" className="btn secondary" onClick={() => setShowDiscBox((s) => !s)}>
              % {T('ডিসকাউন্ট', 'Discount')} ({money(effOverall)})
            </button>
          </div>
        </div>

        {showDiscBox ? (
          <div className="panel" style={{ marginTop: 10, padding: 12 }}>
            <div className="field-wrap">
              <label>{T('একত্রে ডিসকাউন্ট (৳)', 'Overall Discount (৳)')}</label>
              <input className="field" type="number" min="0" step="0.01" value={overallDiscount} onChange={(e) => setOverallDiscount(num(e.target.value))} />
            </div>
          </div>
        ) : null}

        <div className="panel" style={{ marginTop: 14, padding: 12 }}>
          <h3>{T('বিক্রয়ের পণ্যের তালিকা', 'Selected Sale Items')}</h3>
          <DataTable
            headers={[T('পণ্য', 'Product'), T('ইউনিট প্রাইস', 'Unit Price'), T('কোয়ান্টিটি', 'Qty'), T('ডিসকাউন্ট', 'Discount'), T('মোট', 'Total'), '']}
            isEmpty={items.length === 0}
            emptyText={T('উপরের "পণ্য যোগ করুন" বাটনে ক্লিক করে পণ্য যুক্ত করুন', 'Click "Add Product" above to add items')}
          >
            {items.map((it) => (
              <tr key={it.key}>
                <td>
                  <b>{it.productName}</b>
                  {it.variantName !== '—' ? <div className="mini">{it.variantName}</div> : null}
                </td>
                <td>{money(it.price)}</td>
                <td>{it.qty} {T('পিস', 'pcs')}</td>
                <td>{money(it.discount)}</td>
                <td><b>{money(Math.max(0, it.qty * it.price - it.discount))}</b></td>
                <td>
                  <button type="button" className="icon-btn" onClick={() => setItems((prev) => prev.filter((x) => x.key !== it.key))}>×</button>
                </td>
              </tr>
            ))}
          </DataTable>
        </div>

        <div className="panel" style={{ marginTop: 14, padding: 12 }}>
          <div className="summary-row"><span>{T('মোট পিস', 'Total quantity')}</span><b>{totalQty}</b></div>
          <div className="summary-row"><span>{T('পণ্যের মোট প্রাইজ', 'Gross items total')}</span><b>{money(grossSum)}</b></div>
          <div className="summary-row"><span>{T('আইটেম ডিসকাউন্ট', 'Item discounts')}</span><b>{money(itemDiscSum)}</b></div>
          <div className="summary-row"><span>{T('একত্রে ডিসকাউন্ট', 'Combined discount')}</span><b>{money(effOverall)}</b></div>
          <div className="summary-row"><b>{T('নেট বিক্রয় মূল্য', 'Net payable total')}</b><b style={{ color: '#650b2c', fontSize: 16 }}>{money(netTotal)}</b></div>
        </div>

        <div className="modal-foot">
          <button type="button" className="btn secondary" onClick={onClose}>{T('বাতিল', 'Cancel')}</button>
          <button type="submit" className="btn" disabled={saving}>
            {saving ? T('সংরক্ষণ হচ্ছে...', 'Saving...') : T('বিক্রয় সংরক্ষণ করুন', 'Save Sale')}
          </button>
        </div>
      </form>

      {pickerOpen ? (
        <Modal title={T('পণ্য যোগ করুন', 'Add Product to Sale')} onClose={() => setPickerOpen(false)} maxWidth={440} zIndex={60}>
          <div className="form-grid">
            <div className="field-wrap full">
              <label>{T('পণ্য / ভ্যারিয়েন্ট সিলেক্ট করুন', 'Select product / variant')} *</label>
              <select className="field" value={pickerVid} onChange={(e) => syncPickerVid(e.target.value)}>
                {opts.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              <small className="mini">{T('উপলব্ধ স্টক', 'Available stock')}: {pickerAvail} {T('পিস', 'pcs')}</small>
            </div>
            <div className="field-wrap">
              <label>{T('কত পিস', 'Quantity (pcs)')} *</label>
              <input className="field" type="number" min="1" step="1" value={pickerQty} onChange={(e) => setPickerQty(num(e.target.value))} />
            </div>
            <div className="field-wrap">
              <label>{T('ইউনিট প্রাইজ', 'Unit price')} *</label>
              <input className="field" type="number" min="0" step="0.01" value={pickerPrice} onChange={(e) => setPickerPrice(num(e.target.value))} />
            </div>
            <div className="field-wrap full">
              <label>{T('ডিসকাউন্ট (ঐচ্ছিক)', 'Discount (optional)')}</label>
              <input className="field" type="number" min="0" step="0.01" value={pickerDisc} onChange={(e) => setPickerDisc(num(e.target.value))} />
            </div>
          </div>
          <div className="panel" style={{ marginTop: 12, padding: 10 }}>
            <div className="summary-row">
              <span>{T('আইটেম মোট', 'Item subtotal')}</span>
              <b>{money(Math.max(0, Math.floor(num(pickerQty)) * num(pickerPrice) - num(pickerDisc)))}</b>
            </div>
          </div>
          <div className="modal-foot">
            <button type="button" className="btn secondary" onClick={() => setPickerOpen(false)}>{T('বাতিল', 'Cancel')}</button>
            <button type="button" className="btn" onClick={confirmAddItem}>{T('অ্যাড', 'Add')}</button>
          </div>
        </Modal>
      ) : null}
    </Modal>
  );
}

export function SalesPage({ onOpenReturn }: { onOpenReturn: (saleId: string) => void }) {
  const { T, lang, sales, returns, deleteSale, toast } = useApp();
  const [showNew, setShowNew] = useState(false);
  const [detail, setDetail] = useState<Sale | null>(null);

  const netSales =
    sales.reduce((a, x) => a + num(x.net), 0) -
    returns.filter((x) => x.type === 'sale').reduce((a, x) => a + num(x.amount), 0);
  const cogs =
    sales.reduce((a, x) => a + num(x.cogs), 0) -
    returns.filter((x) => x.type === 'sale' && x.restock).reduce((a, x) => a + num(x.cost), 0);
  const units = Math.max(
    0,
    sales.reduce((a, x) => a + num(x.qty), 0) -
      returns.filter((x) => x.type === 'sale').reduce((a, x) => a + num(x.qty), 0)
  );
  const avgSalePrice = units > 0 ? netSales / units : 0;
  const avgCostPrice = units > 0 ? cogs / units : 0;
  const avgProfitPrice = units > 0 ? (netSales - cogs) / units : 0;

  const handleDelete = async (s: Sale) => {
    if (!window.confirm(T(`বিক্রয় ইনভয়েস ${s.invoice} ডিলিট করবেন?`, `Delete sale invoice ${s.invoice}?`))) return;
    try {
      await deleteSale(s);
      toast(T('বিক্রয় ইনভয়েস ডিলিট হয়েছে', 'Sale invoice deleted'));
      setDetail(null);
    } catch (err) {
      toast((err as Error).message);
    }
  };

  return (
    <div>
      <PageHead
        title={T('বিক্রয় ব্যবস্থাপনা', 'Sales management')}
        sub={T('ইনভয়েসে ক্লিক করে ডিটেইলস দেখুন বা ডিলিট করুন; বিক্রয়ে সঙ্গে সঙ্গে স্টক কমে', 'Tap an invoice to view details or delete; instant stock deduction on sale')}
        action={
          <button type="button" className="btn" onClick={() => setShowNew(true)}>
            + {T('নতুন বিক্রয়', 'New sale')}
          </button>
        }
      />

      <div className="stats">
        <StatCard label={T('মোট বিক্রয়', 'Net sales')} value={money(netSales)} />
        <StatCard label={T('বিক্রিত ইউনিট', 'Units sold')} value={units} />
        <StatCard label="COGS" value={money(cogs)} />
        <StatCard label={T('গ্রস লাভ', 'Gross profit')} value={money(netSales - cogs)} />
      </div>

      <div className="panel" style={{ padding: '14px 16px' }}>
        <h3 style={{ margin: '0 0 10px', fontSize: 14 }}>
          {T('প্রতি পিস গড় হিসাব (বিক্রিত পণ্য)', 'Average per piece (sold items)')}
        </h3>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-[#fff8f0] border border-[#650b2c]/15 px-2 py-2.5">
            <div className="text-[11px] text-[#6d4e5a]">{T('গড় বিক্রয়মূল্য', 'Avg sale price')}</div>
            <div className="mt-0.5 text-[15px] font-bold text-[#650b2c]">{money(avgSalePrice)}</div>
          </div>
          <div className="rounded-xl bg-[#fff8f0] border border-[#650b2c]/12 px-2 py-2.5">
            <div className="text-[11px] text-[#6d4e5a]">{T('গড় ক্রয়মূল্য', 'Avg cost')}</div>
            <div className="mt-0.5 text-[15px] font-bold text-[#3a071b]">{money(avgCostPrice)}</div>
          </div>
          <div className="rounded-xl bg-[#fff8f0] border border-[#d8b66a]/60 px-2 py-2.5">
            <div className="text-[11px] text-[#6d4e5a]">{T('গড় লাভ', 'Avg profit')}</div>
            <div className="mt-0.5 text-[15px] font-bold text-[#2e7d32]">{money(avgProfitPrice)}</div>
          </div>
        </div>
      </div>

      <DataTable
        headers={[T('ইনভয়েস', 'Invoice'), T('তারিখ', 'Date'), T('ক্রেতা', 'Customer'), T('পণ্য', 'Product'), T('পরিমাণ', 'Qty'), T('বিক্রয়', 'Sales'), 'COGS', T('লাভ', 'Profit'), T('কাজ', 'Action')]}
        isEmpty={sales.length === 0}
        emptyText={T('এখনো কোনো তথ্য নেই', 'No records yet')}
      >
        {sales.slice().reverse().map((x) => (
          <tr key={x.id}>
            <td><button type="button" className="text-link" onClick={() => setDetail(x)}>{x.invoice}</button></td>
            <td>{dateFmt(x.date, lang)}</td>
            <td>{x.customer || '—'}</td>
            <td>{x.lines.length > 1 ? `${x.lines.length} items` : `${x.productName}${x.variantName !== '—' ? ` · ${x.variantName}` : ''}`}</td>
            <td>{x.qty}</td>
            <td>{money(x.net)}</td>
            <td>{money(x.cogs)}</td>
            <td>{money(x.net - x.cogs)}</td>
            <td><button type="button" className="icon-btn" onClick={() => onOpenReturn(x.id)}>{T('রিটার্ন', 'Return')}</button></td>
          </tr>
        ))}
      </DataTable>

      {showNew ? <SaleModal onClose={() => setShowNew(false)} /> : null}

      {detail ? (
        <Modal title={`${T('বিক্রয় ইনভয়েস', 'Sale invoice')} · ${detail.invoice}`} onClose={() => setDetail(null)}>
          <div className="summary-row"><span>{T('তারিখ', 'Date')}</span><b>{dateFmt(detail.date, lang)}</b></div>
          <div className="summary-row"><span>{T('ক্রেতা', 'Customer')}</span><b>{detail.customer || '—'}</b></div>
          <div className="summary-row"><span>{T('মোট পরিমাণ', 'Total quantity')}</span><b>{detail.qty}</b></div>
          <div className="summary-row"><span>{T('রিটার্ন হয়েছে', 'Returned')}</span><b>{detail.returned}</b></div>
          <h3 style={{ margin: '14px 0 8px', color: '#650b2c', fontSize: 15 }}>{T('বিক্রয়কৃত পণ্যের তালিকা', 'Sold items')}</h3>
          <DataTable
            headers={[T('পণ্য', 'Product'), T('ভ্যারিয়েন্ট', 'Variant'), T('পিস', 'Qty'), T('ইউনিট প্রাইস', 'Unit price'), T('ডিসকাউন্ট', 'Discount'), T('লাইন মোট', 'Line net')]}
            isEmpty={detail.lines.length === 0}
          >
            {detail.lines.map((l, i) => (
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
          <div className="summary-row" style={{ marginTop: 10 }}><span>{T('মোট ডিসকাউন্ট', 'Total discount')}</span><b>{money(detail.discount)}</b></div>
          <div className="summary-row"><b>{T('নেট বিক্রয়', 'Net sale')}</b><b>{money(detail.net)}</b></div>
          <div className="summary-row"><span>COGS</span><b>{money(detail.cogs)}</b></div>
          <div className="summary-row"><span>{T('লাভ', 'Profit')}</span><b>{money(detail.net - detail.cogs)}</b></div>
          <div className="quick-actions" style={{ marginTop: 16 }}>
            <button type="button" className="btn danger" onClick={() => void handleDelete(detail)}>
              {T('ইনভয়েস ডিলিট', 'Delete invoice')}
            </button>
          </div>
          <div className="modal-foot">
            <button type="button" className="btn secondary" onClick={() => setDetail(null)}>{T('বন্ধ করুন', 'Close')}</button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
