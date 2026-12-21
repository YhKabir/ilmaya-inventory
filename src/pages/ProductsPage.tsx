import React, { useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useApp } from '../AppContext';
import { Modal, PageHead } from '../components/ui';
import type { Product, ProductVariant } from '../types';
import { compressImageToDataUrl, makeId, money, num, productAvgCost, productMinStock, productStock, sellingPriceForProduct } from '../utils';

export function ProductsPage({ onOpenSale }: { onOpenSale: () => void }) {
  const { T, products, isOwner, hasPerm, saveProduct, deleteOrDeactivateProduct, adjustStock, toast } = useApp();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'low' | 'inactive'>('all');
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [adjusting, setAdjusting] = useState<{ variantId: string; label: string; stock: number } | null>(null);

  const visible = products.filter((p) => {
    if (filter === 'inactive' && p.active) return false;
    if (filter === 'all' && !p.active) return false;
    const text = [p.name, p.code, ...(p.variants || []).flatMap((v) => [v.color, v.size, v.sku])]
      .join(' ')
      .toLowerCase();
    if (search.trim() && !text.includes(search.toLowerCase())) return false;
    const stock = productStock(p);
    const minSt = productMinStock(p);
    if (filter === 'low' && stock > minSt && !(p.variants || []).some((v) => num(v.stock) <= num(v.minStock))) {
      return false;
    }
    return true;
  });

  const handleDelete = async (p: Product) => {
    if (!isOwner) {
      toast(T('শুধু Owner পণ্য ডিলিট করতে পারবেন', 'Only Owner can delete products'));
      return;
    }
    if (!window.confirm(T(`"${p.name}" পণ্যটি মুছে ফেলবেন?`, `Delete product "${p.name}"?`))) return;
    try {
      const outcome = await deleteOrDeactivateProduct(p);
      toast(
        outcome === 'deactivated'
          ? T('লেনদেনের ইতিহাস আছে, তাই পণ্যটি নিষ্ক্রিয় করা হয়েছে', 'Has transaction history, so it was deactivated')
          : T('পণ্যটি মুছে ফেলা হয়েছে', 'Product deleted')
      );
    } catch (err) {
      toast((err as Error).message);
    }
  };

  return (
    <div>
      <PageHead
        title={T('পণ্য ব্যবস্থাপনা', 'Product management')}
        sub={T('পণ্যের নাম, স্টক, গড় ক্রয়মূল্য ও প্রয়োজনে ভ্যারিয়েন্ট', 'Product name, stock, average cost and optional variants')}
        action={
          <>
            {hasPerm('sales') ? (
              <button type="button" className="btn secondary" onClick={onOpenSale}>
                {T('বিক্রি', 'Sale')}
              </button>
            ) : null}
            <button type="button" className="btn" onClick={() => setEditing('new')}>
              + {T('নতুন পণ্য', 'Add product')}
            </button>
          </>
        }
      />

      <div className="toolbar">
        <input
          className="field search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={T('পণ্যের নাম / SKU খুঁজুন', 'Search product / SKU')}
        />
        <select
          className="field"
          style={{ maxWidth: 180 }}
          value={filter}
          onChange={(e) => setFilter(e.target.value as 'all' | 'low' | 'inactive')}
        >
          <option value="all">{T('সব পণ্য', 'All products')}</option>
          <option value="low">{T('কম স্টক', 'Low stock')}</option>
          <option value="inactive">{T('নিষ্ক্রিয়', 'Inactive')}</option>
        </select>
      </div>

      {visible.length ? (
        <div className="product-card-grid">
          {visible.map((p) => {
            const stock = productStock(p);
            const minSt = productMinStock(p);
            const selling = sellingPriceForProduct(p);
            const img = p.images?.[0] || '';
            const low = stock <= minSt || (p.variants || []).some((v) => num(v.stock) <= num(v.minStock));
            const adjustTarget = p.variants?.length ? p.variants[0].id : `prod:${p.id}`;
            const adjustStockNow = p.variants?.length ? num(p.variants[0].stock) : stock;
            const adjustLabel = p.variants?.length
              ? `${p.name} · ${p.variants[0].color}/${p.variants[0].size}`
              : p.name;

            return (
              <article className={`product-card ${p.active ? '' : 'is-inactive'}`} key={p.id}>
                <div className="product-card-media">
                  {img ? (
                    <img className="product-card-image" src={img} alt={p.name} />
                  ) : (
                    <div className="product-card-placeholder">
                      <span>ILMAYA</span>
                    </div>
                  )}
                  {!p.active ? <span className="product-inactive-tag">{T('নিষ্ক্রিয়', 'Inactive')}</span> : null}
                </div>
                <div className="product-card-body">
                  <h3 className="product-card-title">{p.name}</h3>
                  <div className="product-card-prices">
                    <div>
                      <small>{T('সেলিং প্রাইস', 'Selling price')}</small>
                      <strong>{money(selling)}</strong>
                    </div>
                  </div>
                  <div className={`product-card-stock ${low ? 'low' : ''}`}>
                    <span>{T('বর্তমান স্টক', 'Current stock')}</span>
                    <b>
                      {stock} {T('পিস স্টক', 'pcs in stock')}
                    </b>
                  </div>
                  <div className="product-card-actions">
                    <button type="button" className="btn secondary" onClick={() => setEditing(p)}>
                      {T('এডিট', 'Edit')}
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      title={T('স্টক সমন্বয়', 'Adjust stock')}
                      onClick={() => setAdjusting({ variantId: adjustTarget, label: adjustLabel, stock: adjustStockNow })}
                    >
                      ±
                    </button>
                    {isOwner ? (
                      <button type="button" className="icon-btn" title={T('মুছুন', 'Delete')} onClick={() => void handleDelete(p)}>
                        <Trash2 size={14} />
                      </button>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="empty-state">{T('কোনো পণ্য পাওয়া যায়নি', 'No products found')}</div>
      )}

      {editing ? (
        <ProductFormModal
          existing={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={async (payload) => {
            await saveProduct(payload);
            toast(T('সংরক্ষণ হয়েছে', 'Saved successfully'));
            setEditing(null);
          }}
        />
      ) : null}

      {adjusting ? (
        <AdjustStockModal
          target={adjusting}
          onClose={() => setAdjusting(null)}
          onSave={async (delta, reason) => {
            await adjustStock(adjusting.variantId, delta, reason);
            toast(T('স্টক সমন্বয় হয়েছে', 'Stock adjusted'));
            setAdjusting(null);
          }}
        />
      ) : null}
    </div>
  );
}

function ProductFormModal({
  existing,
  onClose,
  onSave,
}: {
  existing: Product | null;
  onClose: () => void;
  onSave: (input: {
    id?: string;
    name: string;
    code: string;
    category: string;
    stock: number;
    avgCost: number;
    minStock: number;
    images: string[];
    variants: ProductVariant[];
    active: boolean;
  }) => Promise<void>;
}) {
  const { T, toast } = useApp();
  const [name, setName] = useState(existing?.name || '');
  const [code, setCode] = useState(existing?.code || '');
  const [category, setCategory] = useState(existing?.category || 'Three Piece');
  const [stock, setStock] = useState(existing ? productStock(existing) : 0);
  const [avgCost, setAvgCost] = useState(existing ? productAvgCost(existing) : 0);
  const [minStock, setMinStock] = useState(existing ? productMinStock(existing) : 2);
  const [active, setActive] = useState(existing ? existing.active !== false : true);
  const [images, setImages] = useState<string[]>(existing?.images || []);
  const [variants, setVariants] = useState<ProductVariant[]>(existing?.variants || []);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFiles = async (files: FileList | null) => {
    if (!files) return;
    const remain = 4 - images.length;
    if (remain <= 0) {
      toast(T('সর্বোচ্চ ৪টি ছবি যোগ করা যাবে', 'Maximum 4 images per product'));
      return;
    }
    const list = [...files].filter((f) => f.type.startsWith('image/')).slice(0, remain);
    const compressed: string[] = [];
    for (const file of list) {
      try {
        compressed.push(await compressImageToDataUrl(file));
      } catch {
        toast(T('ছবি প্রক্রিয়া করা যায়নি', 'Could not process image'));
      }
    }
    setImages((prev) => [...prev, ...compressed].slice(0, 4));
    if (fileRef.current) fileRef.current.value = '';
  };

  const addVariant = () => {
    setVariants((prev) => [
      ...prev,
      { id: makeId('var'), color: '', size: '', sku: '', stock: 0, avgCost: 0, minStock: 2 },
    ]);
  };

  const updateVar = (idx: number, patch: Partial<ProductVariant>) => {
    setVariants((prev) => prev.map((v, i) => (i === idx ? { ...v, ...patch } : v)));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast(T('পণ্যের নাম আবশ্যক', 'Product name is required'));
      return;
    }
    if (variants.some((v) => !v.color.trim() || !v.size.trim())) {
      toast(T('ভ্যারিয়েন্ট দিলে রং ও সাইজ দিন', 'Enter color and size when adding a variant'));
      return;
    }
    const keys = variants.map((v) => `${v.color.trim().toLowerCase()}|${v.size.trim().toLowerCase()}`);
    if (new Set(keys).size !== keys.length) {
      toast(T('একই রং-সাইজ পুনরাবৃত্তি হয়েছে', 'Duplicate color-size combination'));
      return;
    }
    setSaving(true);
    try {
      await onSave({
        id: existing?.id,
        name,
        code,
        category,
        stock: num(stock),
        avgCost: num(avgCost),
        minStock: num(minStock),
        images,
        variants: variants.map((v) => ({
          ...v,
          color: v.color.trim(),
          size: v.size.trim(),
          sku: v.sku.trim(),
          stock: num(v.stock),
          avgCost: num(v.avgCost),
          minStock: num(v.minStock),
        })),
        active,
      });
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={existing ? T('পণ্য সম্পাদনা', 'Edit product') : T('নতুন পণ্য যোগ', 'Add product')} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <div className="field-wrap">
            <label>{T('পণ্যের নাম', 'Product name')} *</label>
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="field-wrap">
            <label>{T('ডিজাইন কোড (ঐচ্ছিক)', 'Design code (optional)')}</label>
            <input className="field" value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
          <div className="field-wrap">
            <label>{T('ক্যাটাগরি (ঐচ্ছিক)', 'Category (optional)')}</label>
            <input className="field" value={category} onChange={(e) => setCategory(e.target.value)} />
          </div>
          <div className="field-wrap">
            <label>{T('স্টক (ভ্যারিয়েন্ট না থাকলে)', 'Stock (if no variants)')}</label>
            <input className="field" type="number" min="0" step="1" value={stock} onChange={(e) => setStock(num(e.target.value))} />
          </div>
          <div className="field-wrap">
            <label>{T('গড় ক্রয়মূল্য (ঐচ্ছিক)', 'Avg cost (optional)')}</label>
            <input className="field" type="number" min="0" step="0.01" value={avgCost} onChange={(e) => setAvgCost(num(e.target.value))} />
          </div>
          <div className="field-wrap">
            <label>{T('লো স্টক সতর্কতা', 'Low stock alert')}</label>
            <input className="field" type="number" min="0" step="1" value={minStock} onChange={(e) => setMinStock(num(e.target.value))} />
          </div>
          {existing ? (
            <div className="field-wrap">
              <label>{T('অবস্থা', 'Status')}</label>
              <select className="field" value={active ? 'yes' : 'no'} onChange={(e) => setActive(e.target.value === 'yes')}>
                <option value="yes">{T('সক্রিয়', 'Active')}</option>
                <option value="no">{T('নিষ্ক্রিয়', 'Inactive')}</option>
              </select>
            </div>
          ) : null}
        </div>

        <div className="field-wrap" style={{ marginTop: 12 }}>
          <label>{T('পণ্যের ছবি (সর্বোচ্চ ৪টি, স্বয়ংক্রিয়ভাবে কমপ্রেস হয়)', 'Product images (max 4, auto-compressed)')}</label>
          <div className="product-image-grid">
            {images.map((src, i) => (
              <div className="product-image-tile" key={i}>
                <img src={src} alt={`Product ${i + 1}`} />
                <button
                  type="button"
                  className="image-remove"
                  onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                >
                  ×
                </button>
              </div>
            ))}
            {images.length < 4 ? (
              <button type="button" className="product-image-add" onClick={() => fileRef.current?.click()}>
                <span>+</span>
                <small>{T('ছবি যোগ', 'Add image')}</small>
              </button>
            ) : null}
          </div>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => void handleFiles(e.target.files)} />
        </div>

        <div className="panel" style={{ marginTop: 14 }}>
          <h3>{T('ভ্যারিয়েন্ট (ঐচ্ছিক)', 'Variants (optional)')}</h3>
          {variants.map((v, i) => (
            <div className="variant-row" key={v.id}>
              <div className="field-wrap">
                <label>{T('রং', 'Color')}</label>
                <input className="field" value={v.color} onChange={(e) => updateVar(i, { color: e.target.value })} />
              </div>
              <div className="field-wrap">
                <label>{T('সাইজ', 'Size')}</label>
                <input className="field" value={v.size} onChange={(e) => updateVar(i, { size: e.target.value })} />
              </div>
              <div className="field-wrap">
                <label>SKU</label>
                <input className="field" value={v.sku} onChange={(e) => updateVar(i, { sku: e.target.value })} />
              </div>
              <div className="field-wrap">
                <label>{T('স্টক', 'Stock')}</label>
                <input className="field" type="number" min="0" value={v.stock} onChange={(e) => updateVar(i, { stock: num(e.target.value) })} />
              </div>
              <div className="field-wrap">
                <label>{T('গড় খরচ', 'Avg cost')}</label>
                <input className="field" type="number" min="0" step="0.01" value={v.avgCost} onChange={(e) => updateVar(i, { avgCost: num(e.target.value) })} />
              </div>
              <div className="field-wrap">
                <label>{T('লো স্টক', 'Low')}</label>
                <input className="field" type="number" min="0" value={v.minStock} onChange={(e) => updateVar(i, { minStock: num(e.target.value) })} />
              </div>
              <button
                type="button"
                className="icon-btn"
                style={{ alignSelf: 'end', height: 40 }}
                onClick={() => setVariants((prev) => prev.filter((_, idx) => idx !== i))}
              >
                ×
              </button>
            </div>
          ))}
          <button type="button" className="btn secondary" onClick={addVariant}>
            + {T('ভ্যারিয়েন্ট যোগ', 'Add variant')}
          </button>
        </div>

        <div className="modal-foot">
          <button type="button" className="btn secondary" onClick={onClose}>
            {T('বাতিল', 'Cancel')}
          </button>
          <button type="submit" className="btn" disabled={saving}>
            {saving ? T('সংরক্ষণ হচ্ছে...', 'Saving...') : T('সংরক্ষণ করুন', 'Save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function AdjustStockModal({
  target,
  onClose,
  onSave,
}: {
  target: { variantId: string; label: string; stock: number };
  onClose: () => void;
  onSave: (delta: number, reason: string) => Promise<void>;
}) {
  const { T, toast } = useApp();
  const [kind, setKind] = useState<'add' | 'remove'>('add');
  const [qty, setQty] = useState(1);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = Math.floor(num(qty));
    const delta = kind === 'add' ? q : -q;
    if (!q || target.stock + delta < 0) {
      toast(T('সঠিক স্টক পরিমাণ দিন', 'Invalid stock adjustment'));
      return;
    }
    setSaving(true);
    try {
      await onSave(delta, reason);
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={T('স্টক সমন্বয়', 'Stock adjustment')} onClose={onClose} maxWidth={480}>
      <p>
        <b>{target.label}</b> · {T('বর্তমান স্টক', 'Current stock')}: {target.stock}
      </p>
      <form onSubmit={submit}>
        <div className="form-grid">
          <div className="field-wrap">
            <label>{T('ধরন', 'Type')}</label>
            <select className="field" value={kind} onChange={(e) => setKind(e.target.value as 'add' | 'remove')}>
              <option value="add">{T('স্টক যোগ', 'Add stock')}</option>
              <option value="remove">{T('স্টক কমানো', 'Remove stock')}</option>
            </select>
          </div>
          <div className="field-wrap">
            <label>{T('পরিমাণ', 'Quantity')} *</label>
            <input className="field" type="number" min="1" step="1" value={qty} onChange={(e) => setQty(num(e.target.value))} required />
          </div>
          <div className="field-wrap full">
            <label>{T('কারণ', 'Reason')}</label>
            <textarea className="field" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn secondary" onClick={onClose}>
            {T('বাতিল', 'Cancel')}
          </button>
          <button type="submit" className="btn" disabled={saving}>
            {T('সংরক্ষণ করুন', 'Save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
