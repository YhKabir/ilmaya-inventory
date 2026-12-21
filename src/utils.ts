import type { Lang, Product, ProductVariant, Purchase, Supplier, SupplierPayment, ReturnRecord } from './types';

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

export function sellingPriceForProduct(p: Pick<Product, 'avgCost' | 'variants'>): number {
  return Math.round(productAvgCost(p) * 1.25);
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
