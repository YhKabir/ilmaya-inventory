import type { Expense, Lang, Product, ProductVariant, Purchase, Sale, Supplier, SupplierPayment, ReturnRecord } from './types';

export function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function makeId(prefix = 'id'): string {
  const raw = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${raw}`;
}

export function emailDocId(email: string): string {
  return String(email || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

export function money(n: number): string {
  return '৳' + (Number(n) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function wholeMoney(n: number): string {
  return '৳' + Math.round(Number(n) || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 0,
  });
}

export function dateFmt(d: string, lang: Lang): string {
  if (!d) return '—';
  const parsed = new Date(`${d}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return d;
  return parsed.toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB');
}

export function productStock(p: Pick<Product, 'stock' | 'variants'>): number {
  return p.variants && p.variants.length
    ? p.variants.reduce((a, v) => a + num(v.stock), 0)
    : num(p.stock);
}

export function productAvgCost(p: Pick<Product, 'avgCost' | 'variants'>): number {
  if (p.variants && p.variants.length) {
    const totQty = p.variants.reduce((a, v) => a + num(v.stock), 0);
    const totVal = p.variants.reduce((a, v) => a + num(v.stock) * num(v.avgCost), 0);
    return totQty
      ? totVal / totQty
      : p.variants.reduce((a, v) => a + num(v.avgCost), 0) / p.variants.length;
  }
  return num(p.avgCost);
}

export function productMinStock(p: Pick<Product, 'minStock' | 'variants'>): number {
  return p.variants && p.variants.length
    ? Math.min(...p.variants.map((v) => num(v.minStock ?? 2)))
    : num(p.minStock ?? 2);
}

export function suggestedSellingPrice(cost: number): number {
  const raw = num(cost) * 1.25;
  if (raw <= 0) return 0;
  const step = raw >= 200 ? 50 : 10;
  return Math.round(raw / step) * step;
}

export function sellingPriceForProduct(p: Pick<Product, 'avgCost' | 'variants' | 'sellingPrice'>): number {
  const manual = num(p.sellingPrice);
  if (manual > 0) return manual;
  return suggestedSellingPrice(productAvgCost(p));
}

export function calcSupplierDue(
  sid: string,
  suppliers: Supplier[],
  purchases: Purchase[],
  supplierPayments: SupplierPayment[],
  returns: ReturnRecord[]
): number {
  const s = suppliers.find((x) => x.id === sid);
  const pur = purchases.filter((x) => x.supplierId === sid).reduce((a, x) => a + num(x.total), 0);
  const paid =
    purchases.filter((x) => x.supplierId === sid).reduce((a, x) => a + num(x.paid), 0) +
    supplierPayments.filter((x) => x.supplierId === sid).reduce((a, x) => a + num(x.amount), 0);
  const ret = returns
    .filter((x) => x.type === 'purchase' && x.supplierId === sid)
    .reduce((a, x) => a + num(x.amount), 0);
  return num(s?.openingDue) + pur - paid - ret;
}

export function findVariantRef(products: Product[], variantId: string): { product: Product; variant: ProductVariant | null } | null {
  if (variantId.startsWith('prod:')) {
    const pid = variantId.slice(5);
    const p = products.find((x) => x.id === pid);
    return p ? { product: p, variant: null } : null;
  }
  for (const p of products) {
    const v = (p.variants || []).find((x) => x.id === variantId);
    if (v) return { product: p, variant: v };
  }
  return null;
}

export function exportCSV(filename: string, rows: Array<Array<string | number>>) {
  const csv =
    '\ufeff' +
    rows
      .map((r) => r.map((x) => `"${String(x ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function compressImageToDataUrl(file: File, maxDim = 640, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.fillStyle = '#fff8f0';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const result = canvas.toDataURL('image/jpeg', quality);
        if (result.length > 340000) {
          resolve(canvas.toDataURL('image/jpeg', 0.5));
        } else {
          resolve(result);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const CHARITY_CATEGORY = 'দান';

export function charityTag(ym: string): string {
  return `[charity:${ym}]`;
}

export function isCharityExpense(e: Pick<Expense, 'category' | 'note'>): boolean {
  const cat = String(e.category || '').trim().toLowerCase();
  const note = String(e.note || '');
  return (
    cat === CHARITY_CATEGORY ||
    cat === 'charity' ||
    cat === 'sadaqah' ||
    cat === 'donation' ||
    note.includes('[charity:')
  );
}

export function charityMonthForExpense(e: Pick<Expense, 'date' | 'category' | 'note'>): string | null {
  const m = String(e.note || '').match(/\[charity:(\d{4}-\d{2})\]/);
  if (m) return m[1];
  if (isCharityExpense(e)) {
    const ym = String(e.date || '').slice(0, 7);
    return /^\d{4}-\d{2}$/.test(ym) ? ym : null;
  }
  return null;
}

export function monthKey(dateStr: string): string {
  const ym = String(dateStr || '').slice(0, 7);
  return /^\d{4}-\d{2}$/.test(ym) ? ym : '';
}

export function monthLabel(ym: string, lang: Lang): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym || '—';
  const parsed = new Date(`${ym}-01T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return ym;
  return parsed.toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
    month: 'long',
    year: 'numeric',
  });
}

export interface MonthlySummary {
  month: string;
  purchases: number;
  purchasedQty: number;
  netSales: number;
  soldQty: number;
  cogs: number;
  grossProfit: number;
  operatingExpenses: number;
  profitBeforeCharity: number;
  charityTarget: number;
  charityPaid: number;
  charityRemaining: number;
  charityDone: boolean;
  netProfitAfterCharity: number;
}

export function buildMonthlySummaries(data: {
  purchases: Purchase[];
  sales: Sale[];
  returns: ReturnRecord[];
  expenses: Expense[];
}): MonthlySummary[] {
  const months = new Set<string>();
  data.purchases.forEach((p) => { const m = monthKey(p.date); if (m) months.add(m); });
  data.sales.forEach((s) => { const m = monthKey(s.date); if (m) months.add(m); });
  data.returns.forEach((r) => { const m = monthKey(r.date); if (m) months.add(m); });
  data.expenses.forEach((e) => {
    const target = charityMonthForExpense(e);
    if (target) {
      months.add(target);
    } else {
      const m = monthKey(e.date);
      if (m) months.add(m);
    }
  });

  return [...months]
    .sort((a, b) => b.localeCompare(a))
    .map((month) => {
      const mPurchases = data.purchases.filter((p) => monthKey(p.date) === month);
      const mSales = data.sales.filter((s) => monthKey(s.date) === month);
      const mSaleReturns = data.returns.filter((r) => r.type === 'sale' && monthKey(r.date) === month);
      const mPurReturns = data.returns.filter((r) => r.type === 'purchase' && monthKey(r.date) === month);

      const purchases = mPurchases.reduce((a, p) => a + num(p.total), 0);
      const purchasedQty = Math.max(
        0,
        mPurchases.reduce(
          (a, p) => a + (Array.isArray(p.lines) ? p.lines.reduce((s, l) => s + num(l.qty), 0) : 0),
          0
        ) - mPurReturns.reduce((a, r) => a + num(r.qty), 0)
      );

      const netSales =
        mSales.reduce((a, s) => a + num(s.net), 0) -
        mSaleReturns.reduce((a, r) => a + num(r.amount), 0);
      const soldQty = Math.max(
        0,
        mSales.reduce(
          (a, s) =>
            a +
            (Array.isArray(s.lines) && s.lines.length
              ? s.lines.reduce((sum, l) => sum + num(l.qty), 0)
              : num(s.qty)),
          0
        ) - mSaleReturns.reduce((a, r) => a + num(r.qty), 0)
      );
      const cogs =
        mSales.reduce((a, s) => a + num(s.cogs), 0) -
        mSaleReturns.filter((r) => r.restock).reduce((a, r) => a + num(r.cost), 0);

      const grossProfit = netSales - cogs;
      const operatingExpenses = data.expenses
        .filter((e) => !isCharityExpense(e) && monthKey(e.date) === month)
        .reduce((a, e) => a + num(e.amount), 0);

      const profitBeforeCharity = grossProfit - operatingExpenses;
      const rawCharity = profitBeforeCharity > 0 ? profitBeforeCharity * 0.1 : 0;
      const charityTarget = rawCharity > 0 ? Math.ceil(rawCharity / 5) * 5 : 0;

      const charityPaid = data.expenses
        .filter((e) => isCharityExpense(e) && charityMonthForExpense(e) === month)
        .reduce((a, e) => a + num(e.amount), 0);

      const charityRemaining = Math.max(0, Math.round(charityTarget - charityPaid));
      const charityDone = charityTarget <= 0 || charityRemaining <= 0;

      return {
        month,
        purchases,
        purchasedQty,
        netSales,
        soldQty,
        cogs,
        grossProfit,
        operatingExpenses,
        profitBeforeCharity,
        charityTarget,
        charityPaid,
        charityRemaining,
        charityDone,
        netProfitAfterCharity: grossProfit - (operatingExpenses + charityPaid),
      };
    });
}

