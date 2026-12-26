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
  const { T, products, sales, customerDues, createSale, saveCustomerDue, toast } = useApp();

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
  const [customerMenuOpen, setCustomerMenuOpen] = useState(false);
  const [items, setItems] = useState<DraftSaleItem[]>([]);
  const [overallDiscount, setOverallDiscount] = useState(0);
  const [showDiscBox, setShowDiscBox] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(Boolean(initialRef));

  const [pickerVid, setPickerVid] = useState(initialVid);
  const [pickerQty, setPickerQty] = useState(initialRef ? (initialAvail > 0 ? 1 : 0) : 1);
  const [pickerPrice, setPickerPrice] = useState(initialRef ? suggestedSellingPrice(initialCost) : 0);
  const [pickerDisc, setPickerDisc] = useState(0);
  const [saving, setSaving] = useState(false);
  const [dueMode, setDueMode] = useState(false);
  const [duePaidInput, setDuePaidInput] = useState('0');

  const dueByCustomer = new Map<string, number>();
  customerDues.forEach((d) => {
    const name = (d.customer || '').trim();
    if (!name) return;
    const rem = Math.max(0, num(d.totalAmount) - num(d.paidAmount));
    if (rem <= 0) return;
    const key = name.toLowerCase();
    dueByCustomer.set(key, (dueByCustomer.get(key) || 0) + rem);
  });

  const customerNameMap = new Map<string, string>();
  [...sales.map((s) => (s.customer || '').trim()), ...customerDues.map((d) => (d.customer || '').trim())].forEach(
    (name) => {
      if (!name || name.includes('সামারি')) return;
      const key = name.toLowerCase();
      if (!customerNameMap.has(key)) customerNameMap.set(key, name);
    }
  );
  const knownCustomers = [...customerNameMap.values()].sort((a, b) => a.localeCompare(b));
  const customerQuery = customer.trim().toLowerCase();
  const matchedCustomers = customerQuery
    ? knownCustomers.filter((name) => name.toLowerCase().includes(customerQuery))
    : knownCustomers;
  const hasExactCustomerMatch =
    Boolean(customerQuery) && knownCustomers.some((name) => name.toLowerCase() === customerQuery);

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

  const paidNow = Math.min(netTotal, Math.max(0, num(duePaidInput)));
  const dueRemaining = Math.max(0, Number((netTotal - paidNow).toFixed(2)));

  const completeSale = async (mode: 'paid' | 'due') => {
    if (!items.length) {
      toast(T('কমপক্ষে একটি পণ্য যোগ করুন', 'Add at least one product'));
      return;
    }
    const custName = customer.trim();
    if (mode === 'due') {
      if (!custName) {
        toast(T('বাকিতে বিক্রির জন্য ক্রেতার নাম লিখুন', 'Enter customer name for a due sale'));
        return;
      }
      if (num(duePaidInput) > netTotal + 0.01) {
        toast(T('পরিশোধিত টাকা মোট মূল্যের চেয়ে বেশি হতে পারে না', 'Paid amount cannot exceed total'));
        return;
      }
    }
    setSaving(true);
    try {
      const invoice = await createSale({
        date,
        customer: custName,
        overallDiscount: num(overallDiscount),
        items,
      });
      if (mode === 'due' && dueRemaining > 0) {
        await saveCustomerDue({
          customer: custName,
          phone: '',
          date,
          totalAmount: netTotal,
          paidAmount: paidNow,
          note: `${T('বিক্রয় ইনভয়েস', 'Sale invoice')} ${invoice}`,
        });
        toast(
          paidNow > 0
            ? T(`বিক্রয় ও বাকি (${money(dueRemaining)}) সংরক্ষিত হয়েছে`, `Sale saved with ${money(dueRemaining)} due`)
            : T(`সম্পূর্ণ বাকি (${money(netTotal)}) হিসেবে সংরক্ষিত হয়েছে`, `Saved as full due (${money(netTotal)})`)
        );
      } else {
        toast(T('বিক্রয় পরিশোধ হিসেবে সংরক্ষিত হয়েছে', 'Sale saved as paid'));
      }
      onClose();
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await completeSale(dueMode ? 'due' : 'paid');
  };

  return (
    <Modal title={T('নতুন বিক্রয়', 'New sale')} onClose={onClose} maxWidth={660}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <div className="field-wrap">
            <label>{T('তারিখ', 'Date')} *</label>
            <input className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <div className="field-wrap relative">
            <label>{T('ক্রেতার নাম', 'Customer name')}{dueMode ? ' *' : ''}</label>
            <input
              className="field"
              autoComplete="off"
              value={customer}
              onFocus={() => setCustomerMenuOpen(true)}
              onBlur={() => setTimeout(() => setCustomerMenuOpen(false), 150)}
              onChange={(e) => {
                setCustomer(e.target.value);
                setCustomerMenuOpen(true);
              }}
              placeholder={
                dueMode
                  ? T('কাস্টমারের নাম লিখুন বা বাছাই করুন', 'Type or pick customer name')
                  : T('নতুন নাম লিখুন বা পুরাতন বাছাই করুন', 'Type new or pick existing')
              }
            />
            {customerMenuOpen && (matchedCustomers.length > 0 || (customerQuery && !hasExactCustomerMatch)) ? (
              <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded-xl border border-[#d8b66a] bg-[#fffdf9] shadow-lg divide-y divide-[#eadfe0]">
                {matchedCustomers.map((name) => {
                  const due = dueByCustomer.get(name.toLowerCase()) || 0;
                  return (
                    <button
                      key={name}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setCustomer(name);
                        setCustomerMenuOpen(false);
                      }}
                      className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-[13.5px] text-[#30232a] hover:bg-[#f5e8c9]/65 transition-colors cursor-pointer"
                    >
                      <span className="truncate font-medium">{name}</span>
                      {due > 0 ? (
                        <span className="text-[11.5px] font-semibold text-[#b33b4c] whitespace-nowrap shrink-0">
                          {T('বাকি', 'Due')} {money(due)}
                        </span>
                      ) : (
                        <span className="text-[11.5px] text-[#52794b] whitespace-nowrap shrink-0">
                          {T('পুরাতন', 'Existing')}
                        </span>
                      )}
                    </button>
                  );
                })}
                {customerQuery && !hasExactCustomerMatch ? (
                  <div className="px-3 py-2 text-[12px] text-[#650b2c] bg-[#fff8f0]">
                    {T('নতুন কাস্টমার হিসেবে যোগ হবে:', 'Will add as new customer:')}{' '}
                    <b>{customer.trim()}</b>
                  </div>
                ) : null}
              </div>
            ) : null}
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

        {dueMode ? (
          <div
            className="mt-3 rounded-xl border border-[#d8b66a] bg-[#f5e8c9]/45 p-3"
          >
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div className="field-wrap" style={{ flex: '1 1 180px' }}>
                <label>{T('কত টাকা পরিশোধ করেছেন? (০ = সম্পূর্ণ বাকি)', 'Amount paid? (0 = full due)')}</label>
                <input
                  className="field"
                  type="number"
                  min="0"
                  max={netTotal}
                  step="1"
                  autoFocus
                  value={duePaidInput}
                  onChange={(e) => setDuePaidInput(e.target.value)}
                />
              </div>
              <div className="text-right pb-1.5">
                <div className="text-[11px] text-[#897b7e]">{T('বাকি থাকবে', 'Remaining due')}</div>
                <b className="text-[16px] text-[#b33b4c]">{money(dueRemaining)}</b>
              </div>
            </div>
          </div>
        ) : null}

        <div className="modal-foot" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="btn secondary" onClick={onClose}>
            {T('বাতিল', 'Cancel')}
          </button>
          <button
            type="button"
            className={`btn ${dueMode ? 'danger' : 'secondary'}`}
            style={!dueMode ? { border: '1px solid #d8b66a' } : undefined}
            disabled={saving}
            onClick={() => {
              if (!dueMode) {
                setDueMode(true);
                setDuePaidInput('0');
              } else {
                void completeSale('due');
              }
            }}
          >
            {dueMode
              ? saving
                ? T('সংরক্ষণ হচ্ছে...', 'Saving...')
                : T('বাকি ওকে', 'Confirm due')
              : T('বাকি', 'Due')}
          </button>
          <button
            type="button"
            className="btn"
            disabled={saving}
            onClick={() => void completeSale('paid')}
          >
            {saving && !dueMode ? T('সংরক্ষণ হচ্ছে...', 'Saving...') : T('পরিশোধ', 'Paid')}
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
  const { T, lang, sales, returns, customerDues, deleteSale, toast } = useApp();
  const [showNew, setShowNew] = useState(false);
  const [detail, setDetail] = useState<Sale | null>(null);
  const [tab, setTab] = useState<'invoices' | 'customers'>('invoices');
  const [expandedCustomer, setExpandedCustomer] = useState<string | null>(null);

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

  // Build customer purchase summary (net of sale returns)
  const customerMap = new Map<
    string,
    {
      key: string;
      name: string;
      totalQty: number;
      totalAmount: number;
      orderCount: number;
      dueRemaining: number;
      orders: Sale[];
    }
  >();

  sales.forEach((s) => {
    const rawName = (s.customer || '').trim();
    const displayName = rawName || T('সাধারণ ক্রেতা', 'Walk-in customer');
    const key = displayName.toLowerCase();
    const saleReturns = returns.filter((r) => r.type === 'sale' && r.saleId === s.id);
    const retQty = saleReturns.reduce((a, r) => a + num(r.qty), 0);
    const retAmt = saleReturns.reduce((a, r) => a + num(r.amount), 0);
    const existing = customerMap.get(key) || {
      key,
      name: displayName,
      totalQty: 0,
      totalAmount: 0,
      orderCount: 0,
      dueRemaining: 0,
      orders: [],
    };
    existing.totalQty = Math.max(0, existing.totalQty + num(s.qty) - retQty);
    existing.totalAmount = Math.max(0, existing.totalAmount + num(s.net) - retAmt);
    existing.orderCount += 1;
    existing.orders.push(s);
    customerMap.set(key, existing);
  });

  customerDues.forEach((d) => {
    const name = (d.customer || '').trim();
    if (!name) return;
    const rem = Math.max(0, num(d.totalAmount) - num(d.paidAmount));
    if (rem <= 0) return;
    const key = name.toLowerCase();
    const existing = customerMap.get(key);
    if (existing) {
      existing.dueRemaining += rem;
    } else {
      customerMap.set(key, {
        key,
        name,
        totalQty: 0,
        totalAmount: 0,
        orderCount: 0,
        dueRemaining: rem,
        orders: [],
      });
    }
  });

  const customerRows = [...customerMap.values()].sort(
    (a, b) => b.totalAmount - a.totalAmount || b.dueRemaining - a.dueRemaining
  );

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

      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="inline-flex rounded-lg border border-[#650b2c]/20 p-0.5 bg-[#faf4f6]">
          <button
            type="button"
            onClick={() => setTab('invoices')}
            className={`px-3 py-1.5 text-[12.5px] font-semibold rounded-md transition-colors cursor-pointer ${
              tab === 'invoices' ? 'bg-[#650b2c] text-white' : 'text-[#5b3341] hover:bg-[#650b2c]/10'
            }`}
          >
            {T('বিক্রয় ইনভয়েস', 'Invoices')} ({sales.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('customers')}
            className={`px-3 py-1.5 text-[12.5px] font-semibold rounded-md transition-colors cursor-pointer ${
              tab === 'customers' ? 'bg-[#650b2c] text-white' : 'text-[#5b3341] hover:bg-[#650b2c]/10'
            }`}
          >
            {T('কাস্টমার তালিকা', 'Customers')} ({customerRows.length})
          </button>
        </div>
      </div>

      {tab === 'invoices' ? (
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
      ) : (
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>{T('কাস্টমার অনুযায়ী বিক্রির তালিকা', 'Sales by customer')}</h3>
          {customerRows.length === 0 ? (
            <div className="empty" style={{ padding: '24px 0', textAlign: 'center' }}>
              {T('এখনো কোনো কাস্টমারের তথ্য নেই', 'No customer records yet')}
            </div>
          ) : (
            <div className="flex flex-col divide-y divide-[#650b2c]/12">
              {customerRows.map((c) => {
                const isOpen = expandedCustomer === c.key;
                return (
                  <div key={c.key} className="py-3 first:pt-1 last:pb-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                        <b className="text-[15px] text-[#30232a] break-words">{c.name}</b>
                        <span className="text-[12px] font-semibold text-[#650b2c] whitespace-nowrap">
                          {c.totalQty} {T('পিস', 'pcs')}
                        </span>
                      </div>
                      <b className="text-[15px] text-[#30232a] whitespace-nowrap shrink-0">
                        {money(c.totalAmount)}
                      </b>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-[#897b7e]">
                        <span>{c.orderCount} {T('টি ইনভয়েস', 'order(s)')}</span>
                        {c.dueRemaining > 0 ? (
                          <b className="text-[#b33b4c]">
                            {T('বাকি:', 'Due:')} {money(c.dueRemaining)}
                          </b>
                        ) : (
                          <span className="text-[#52794b] font-semibold">
                            {T('পরিশোধিত', 'Paid')}
                          </span>
                        )}
                      </div>
                      {c.orders.length > 0 ? (
                        <button
                          type="button"
                          className="btn secondary"
                          style={{ minHeight: 26, padding: '2px 10px', fontSize: 11.5 }}
                          onClick={() => setExpandedCustomer(isOpen ? null : c.key)}
                        >
                          {isOpen ? T('লুকান', 'Hide') : T('বিস্তারিত', 'Details')}
                        </button>
                      ) : null}
                    </div>

                    {isOpen && c.orders.length > 0 ? (
                      <div className="mt-2.5 rounded-lg bg-[#fff8f0] border border-[#eadfe0] divide-y divide-[#eadfe0] px-2.5 py-1">
                        {c.orders.slice().reverse().map((o) => (
                          <div key={o.id} className="py-1.5 flex items-baseline justify-between gap-2 text-[12px]">
                            <div className="min-w-0">
                              <span className="text-[#897b7e]">{dateFmt(o.date, lang)}</span>
                              {' · '}
                              <button type="button" className="text-link" style={{ fontSize: 12 }} onClick={() => setDetail(o)}>
                                {o.productName}
                              </button>
                              <span className="text-[#897b7e]"> ({o.qty} {T('পিস', 'pcs')})</span>
                            </div>
                            <b className="text-[#30232a] whitespace-nowrap">{money(o.net)}</b>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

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
