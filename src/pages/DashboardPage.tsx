import React from 'react';
import { useApp } from '../AppContext';
import { DataTable, PageHead, StatCard } from '../components/ui';
import type { ModuleKey } from '../types';
import { calcSupplierDue, dateFmt, money, num, productAvgCost, productMinStock, productStock } from '../utils';

export function DashboardPage({
  onGo,
  onOpenPurchase,
  onOpenSale,
}: {
  onGo: (page: ModuleKey) => void;
  onOpenPurchase: () => void;
  onOpenSale: () => void;
}) {
  const { T, lang, products, suppliers, purchases, supplierPayments, sales, returns, expenses, firebaseUser, currentProfile, hasPerm } = useApp();

  const totalPurchases = purchases.reduce((a, x) => a + num(x.total), 0);
  const netSales =
    sales.reduce((a, x) => a + num(x.net), 0) -
    returns.filter((x) => x.type === 'sale').reduce((a, x) => a + num(x.amount), 0);
  const cogs =
    sales.reduce((a, x) => a + num(x.cogs), 0) -
    returns.filter((x) => x.type === 'sale' && x.restock).reduce((a, x) => a + num(x.cost), 0);
  const gross = netSales - cogs;
  const totalExpenses = expenses.reduce((a, x) => a + num(x.amount), 0);
  const totalStockUnits = products.reduce((a, p) => a + productStock(p), 0);
  const totalStockVal = products.reduce((a, p) => a + productStock(p) * productAvgCost(p), 0);
  const totalSupplierDue = suppliers.reduce(
    (a, s) => a + calcSupplierDue(s.id, suppliers, purchases, supplierPayments, returns),
    0
  );

  const activeVariantsCount = products
    .filter((p) => p.active)
    .reduce((a, p) => a + (p.variants?.length || 0), 0);

  const lowItems: Array<{ label: string; stock: number }> = [];
  products
    .filter((p) => p.active)
    .forEach((p) => {
      if (p.variants && p.variants.length) {
        p.variants
          .filter((v) => num(v.stock) <= num(v.minStock))
          .forEach((v) => lowItems.push({ label: `${p.name} · ${v.color}/${v.size}`, stock: num(v.stock) }));
      } else if (productStock(p) <= productMinStock(p)) {
        lowItems.push({ label: p.name, stock: productStock(p) });
      }
    });

  const recent = [
    ...sales.map((x) => ({ id: x.id, kind: 'sale' as const, date: x.date, ref: x.invoice, amount: x.net })),
    ...purchases.map((x) => ({ id: x.id, kind: 'purchase' as const, date: x.date, ref: x.invoice, amount: x.total })),
    ...returns.map((x) => ({ id: x.id, kind: 'return' as const, date: x.date, ref: x.ref, amount: x.amount })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 7);

  const displayName = currentProfile?.name || firebaseUser?.displayName || firebaseUser?.email?.split('@')[0] || '';

  return (
    <div>
      <PageHead
        title={`Welcome to ILMAYA! ${displayName}`.trim()}
        sub={T('আপনার ব্যবসার সার্বিক অবস্থা', 'Your business overview')}
      />

      <div className="dashboard-quick-actions">
        <button
          type="button"
          className="quick-action purchase"
          onClick={onOpenPurchase}
          disabled={!hasPerm('purchases')}
          style={{ opacity: hasPerm('purchases') ? 1 : 0.5 }}
        >
          <span>＋</span>
          <b>{T('ক্রয়', 'Purchase')}</b>
        </button>
        <button
          type="button"
          className="quick-action sale"
          onClick={onOpenSale}
          disabled={!hasPerm('sales')}
          style={{ opacity: hasPerm('sales') ? 1 : 0.5 }}
        >
          <span>＋</span>
          <b>{T('বিক্রি', 'Sale')}</b>
        </button>
      </div>

      <div className="stats">
        <StatCard label={T('মোট ক্রয়', 'Total purchases')} value={money(totalPurchases)} note={T('সকল ক্রয় ইনভয়েস', 'All purchase invoices')} />
        <StatCard label={T('মোট বিক্রয়', 'Net sales')} value={money(netSales)} note={T('রিটার্ন বাদে', 'After returns')} />
        <StatCard label={T('বর্তমান স্টকের মূল্য', 'Current stock value')} value={money(totalStockVal)} note="Weighted average cost" />
        <StatCard label={T('নেট লাভ', 'Net profit')} value={money(gross - totalExpenses)} note="Gross profit − expenses" />
      </div>

      <div className="stats">
        <StatCard label={T('মোট স্টক ইউনিট', 'Stock units')} value={totalStockUnits} note={T('সব পণ্য ও ভ্যারিয়েন্ট', 'All products & variants')} />
        <StatCard label={T('গ্রস লাভ', 'Gross profit')} value={money(gross)} />
        <StatCard label={T('পরিচালন খরচ', 'Operating expenses')} value={money(totalExpenses)} />
        <StatCard label={T('সাপ্লায়ার বকেয়া', 'Supplier due')} value={money(totalSupplierDue)} />
      </div>

      <div className="grid-2">
        <div className="panel">
          <h3>{T('স্টকের সারাংশ', 'Stock summary')}</h3>
          <div className="summary-row">
            <span>{T('মোট পণ্য ডিজাইন', 'Product designs')}</span>
            <b>{products.length}</b>
          </div>
          <div className="summary-row">
            <span>{T('বিক্রয়যোগ্য ভ্যারিয়েন্ট', 'Active variants')}</span>
            <b>{activeVariantsCount}</b>
          </div>
          <div className="summary-row">
            <span>{T('কম স্টক / শেষ', 'Low stock')}</span>
            <b className={lowItems.length ? 'danger-text' : ''}>{lowItems.length}</b>
          </div>
          <div className="summary-row">
            <span>{T('মোট সাপ্লায়ার', 'Suppliers')}</span>
            <b>{suppliers.length}</b>
          </div>
          {hasPerm('products') ? (
            <button type="button" className="btn secondary" style={{ marginTop: 12 }} onClick={() => onGo('products')}>
              {T('স্টক দেখুন', 'View stock')}
            </button>
          ) : null}
        </div>

        <div className="panel">
          <h3>{T('কম স্টকের সতর্কতা', 'Low stock alerts')}</h3>
          {lowItems.length ? (
            lowItems.slice(0, 6).map((item, i) => (
              <div className="summary-row" key={i}>
                <span>{item.label}</span>
                <b className="danger-text">{item.stock}</b>
              </div>
            ))
          ) : (
            <p className="muted">{T('সব পণ্যের স্টক ঠিক আছে।', 'All stock levels look good.')}</p>
          )}
        </div>
      </div>

      <div className="panel">
        <h3>{T('সাম্প্রতিক কার্যক্রম', 'Recent activity')}</h3>
        <DataTable
          headers={[T('ধরন', 'Type'), T('তারিখ', 'Date'), T('রেফারেন্স', 'Reference'), T('পরিমাণ', 'Amount')]}
          isEmpty={recent.length === 0}
          emptyText={T('এখনো কোনো তথ্য নেই', 'No records yet')}
        >
          {recent.map((x) => (
            <tr key={`${x.kind}-${x.id}`}>
              <td>{x.kind === 'sale' ? T('বিক্রয়', 'Sale') : x.kind === 'purchase' ? T('ক্রয়', 'Purchase') : T('রিটার্ন', 'Return')}</td>
              <td>{dateFmt(x.date, lang)}</td>
              <td>{x.ref || '—'}</td>
              <td>{money(x.amount)}</td>
            </tr>
          ))}
        </DataTable>
      </div>
    </div>
  );
}
