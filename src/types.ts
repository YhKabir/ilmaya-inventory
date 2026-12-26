export type Lang = 'bn' | 'en';

export type ModuleKey =
  | 'dashboard'
  | 'products'
  | 'purchases'
  | 'suppliers'
  | 'sales'
  | 'returns'
  | 'expenses'
  | 'reports'
  | 'users'
  | 'settings';

export type Role = 'Owner' | 'Manager' | 'Seller';

export const ALL_MODULES: ModuleKey[] = [
  'dashboard',
  'products',
  'purchases',
  'suppliers',
  'sales',
  'returns',
  'expenses',
  'reports',
  'users',
  'settings',
];

export const DEFAULT_ROLE_PERMS: Record<Role, string[]> = {
  Owner: ['*'],
  Manager: ['dashboard', 'products', 'purchases', 'suppliers', 'sales', 'returns', 'expenses', 'reports'],
  Seller: ['sales'],
};

export const OWNER_EMAILS = ['myahyabd20@gmail.com'];

export const INITIAL_MANAGERS = ['yhkabir420@gmail.com', 'jannahsayma@gmail.com'];

export const INITIAL_ACCOUNTS: Array<{ email: string; name: string; role: Role; permissions: string[] }> = [
  { email: 'myahyabd20@gmail.com', name: 'Owner', role: 'Owner', permissions: ['*'] },
  { email: 'yhkabir420@gmail.com', name: 'YH Kabir', role: 'Manager', permissions: [...DEFAULT_ROLE_PERMS.Manager] },
  { email: 'jannahsayma@gmail.com', name: 'Jannah Sayma', role: 'Manager', permissions: [...DEFAULT_ROLE_PERMS.Manager] },
];

export const MODULE_LABELS: Record<ModuleKey, [string, string]> = {
  dashboard: ['ড্যাশবোর্ড', 'Dashboard'],
  products: ['পণ্য ব্যবস্থাপনা', 'Products'],
  purchases: ['ক্রয় ব্যবস্থাপনা', 'Purchases'],
  suppliers: ['সাপ্লায়ার লেজার', 'Suppliers'],
  sales: ['বিক্রয় ব্যবস্থাপনা', 'Sales'],
  returns: ['রিটার্ন ও এক্সচেঞ্জ', 'Returns & Exchanges'],
  expenses: ['খরচ', 'Expenses'],
  reports: ['রিপোর্ট', 'Reports'],
  users: ['ইউজার ও পারমিশন', 'Users & Permissions'],
  settings: ['সেটিংস ও ব্যাকআপ', 'Settings & Backup'],
};

export const NAV_LABELS: Record<ModuleKey, [string, string]> = {
  dashboard: ['ড্যাশবোর্ড', 'Dashboard'],
  products: ['পণ্য', 'Products'],
  purchases: ['ক্রয়', 'Purchases'],
  suppliers: ['সাপ্লায়ার', 'Suppliers'],
  sales: ['বিক্রয়', 'Sales'],
  returns: ['রিটার্ন / এক্সচেঞ্জ', 'Returns / Exchange'],
  expenses: ['খরচ', 'Expenses'],
  reports: ['রিপোর্ট', 'Reports'],
  users: ['ইউজার ও পারমিশন', 'Users & Permissions'],
  settings: ['সেটিংস / ব্যাকআপ', 'Settings / Backup'],
};

export interface UserProfile {
  id: string;
  uid?: string;
  source: 'user' | 'invite';
  name: string;
  email: string;
  role: Role;
  active: boolean;
  permissions: string[];
}

export interface ProductVariant {
  id: string;
  color: string;
  size: string;
  sku: string;
  stock: number;
  avgCost: number;
  minStock: number;
}

export interface Product {
  id: string;
  name: string;
  code: string;
  category: string;
  stock: number;
  avgCost: number;
  sellingPrice?: number;
  minStock: number;
  active: boolean;
  images: string[];
  variants: ProductVariant[];
  createdBy?: string;
}

export interface CatalogProduct {
  id: string;
  name: string;
  category: string;
  sellingPrice: number;
  inStock: boolean;
  colors: string;
  sizes: string;
  image: string;
  active: boolean;
}

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  address: string;
  openingDue: number;
  createdBy?: string;
}

export interface PurchaseLine {
  variantId: string;
  productName: string;
  variantName: string;
  qty: number;
  unitCost: number;
  landed: number;
  unitLanded: number;
  returned?: number;
}

export interface Purchase {
  id: string;
  invoice: string;
  date: string;
  supplierId: string;
  supplierName: string;
  lines: PurchaseLine[];
  subtotal: number;
  extra: number;
  discount: number;
  total: number;
  paid: number;
  createdBy?: string;
}

export interface SupplierPayment {
  id: string;
  supplierId: string;
  date: string;
  amount: number;
  method: string;
  ref: string;
  createdBy?: string;
}

export interface SaleLine {
  variantId: string;
  productName: string;
  variantName: string;
  category: string;
  qty: number;
  price: number;
  discount: number;
  unitCostSnapshot: number;
  returned: number;
}

export interface Sale {
  id: string;
  invoice: string;
  date: string;
  customer: string;
  variantId: string;
  productName: string;
  variantName: string;
  lines: SaleLine[];
  qty: number;
  price: number;
  discount: number;
  itemDiscountTotal: number;
  overallDiscount: number;
  net: number;
  cogs: number;
  unitCostSnapshot: number;
  returned: number;
  createdBy?: string;
}

export interface ReturnRecord {
  id: string;
  ref: string;
  type: 'sale' | 'purchase';
  saleId: string;
  purchaseId: string;
  supplierId: string;
  date: string;
  variantId: string;
  productName: string;
  qty: number;
  cost: number;
  amount: number;
  restock: boolean;
  reason: string;
  createdBy?: string;
}

export interface Expense {
  id: string;
  date: string;
  category: string;
  amount: number;
  note: string;
  createdBy?: string;
}

export interface StockMovement {
  id: string;
  type: 'purchase' | 'sale' | 'sale-return' | 'purchase-return' | 'adjustment';
  variantId: string;
  qty: number;
  date: string;
  ref: string;
  createdBy?: string;
}

export interface AuditLog {
  id: string;
  user: string;
  action: string;
  ref: string;
  details: string;
  createdAt?: unknown;
}

export interface CustomerDue {
  id: string;
  customer: string;
  phone: string;
  date: string;
  totalAmount: number;
  paidAmount: number;
  note: string;
  status: 'due' | 'settled';
  createdBy?: string;
}

export interface Loan {
  id: string;
  lender: string;
  phone: string;
  date: string;
  totalAmount: number;
  paidAmount: number;
  note: string;
  direction?: 'taken' | 'given';
  status: 'active' | 'settled';
  createdBy?: string;
}

export interface BusinessSettings {
  business: string;
  currency: string;
  initialCapital?: number;
}
