import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as fbSignOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import {
  ALL_MODULES,
  DEFAULT_ROLE_PERMS,
  INITIAL_ACCOUNTS,
  INITIAL_MANAGERS,
  OWNER_EMAILS,
  type AuditLog,
  type BusinessSettings,
  type CatalogProduct,
  type CustomerDue,
  type Expense,
  type Lang,
  type Loan,
  type ModuleKey,
  type Product,
  type ProductVariant,
  type Purchase,
  type PurchaseLine,
  type ReturnRecord,
  type Role,
  type Sale,
  type SaleLine,
  type StockMovement,
  type Supplier,
  type SupplierPayment,
  type UserProfile,
} from './types';
import { emailDocId, findVariantRef, makeId, num, productAvgCost, productStock, sellingPriceForProduct, suggestedSellingPrice, today } from './utils';

interface ToastState {
  message: string;
  id: number;
}

interface AppContextValue {
  lang: Lang;
  toggleLang: () => void;
  T: (bn: string, en: string) => string;
  toast: (msg: string) => void;
  authReady: boolean;
  firebaseUser: FirebaseUser | null;
  currentProfile: UserProfile | null;
  isOwner: boolean;
  allowedModules: ModuleKey[];
  hasPerm: (mod: ModuleKey) => boolean;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  // Data
  catalogProducts: CatalogProduct[];
  products: Product[];
  suppliers: Supplier[];
  purchases: Purchase[];
  supplierPayments: SupplierPayment[];
  sales: Sale[];
  returns: ReturnRecord[];
  expenses: Expense[];
  movements: StockMovement[];
  customerDues: CustomerDue[];
  loans: Loan[];
  auditLogs: AuditLog[];
  usersList: UserProfile[];
  settings: BusinessSettings;
  // Actions
  saveProduct: (input: {
    id?: string;
    name: string;
    code: string;
    category: string;
    stock: number;
    avgCost: number;
    sellingPrice?: number;
    minStock: number;
    images: string[];
    variants: ProductVariant[];
    active: boolean;
  }) => Promise<void>;
  deleteOrDeactivateProduct: (product: Product) => Promise<'deleted' | 'deactivated'>;
  adjustStock: (variantId: string, delta: number, reason: string) => Promise<void>;
  saveSupplier: (input: { id?: string; name: string; phone: string; address: string; openingDue: number }) => Promise<string>;
  addSupplierPayment: (input: { supplierId: string; date: string; amount: number; method: string; ref: string }) => Promise<void>;
  createPurchase: (input: {
    supplierId: string;
    newSupplierName?: string;
    date: string;
    extra: number;
    discount: number;
    paid: number;
    lines: Array<{
      variantId: string;
      qty: number;
      unit: number;
      fresh?: { name: string; code: string; color: string; size: string; sku: string };
    }>;
  }) => Promise<void>;
  updatePurchase: (
    existing: Purchase,
    input: {
      supplierId: string;
      newSupplierName?: string;
      date: string;
      extra: number;
      discount: number;
      paid: number;
      lines: Array<{ variantId: string; qty: number; unit: number }>;
    }
  ) => Promise<void>;
  deletePurchase: (pur: Purchase) => Promise<void>;
  createSale: (input: {
    date: string;
    customer: string;
    overallDiscount: number;
    items: Array<{
      variantId: string;
      productName: string;
      variantName: string;
      category: string;
      qty: number;
      price: number;
      discount: number;
    }>;
  }) => Promise<string>;
  deleteSale: (sale: Sale) => Promise<void>;
  createReturn: (input: {
    type: 'sale' | 'purchase';
    saleId?: string;
    purchaseId?: string;
    purchaseLineIndex?: number;
    qty: number;
    restock: boolean;
    date: string;
    reason: string;
  }) => Promise<void>;
  addExpense: (input: { date: string; category: string; amount: number; note: string }) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;
  saveUserAccess: (input: {
    existing?: UserProfile | null;
    name: string;
    email: string;
    role: Role;
    active: boolean;
    permissions: string[];
  }) => Promise<void>;
  deleteUserAccess: (u: UserProfile) => Promise<void>;
  saveCustomerDue: (input: {
    id?: string;
    customer: string;
    phone: string;
    date: string;
    totalAmount: number;
    paidAmount: number;
    note: string;
  }) => Promise<void>;
  collectCustomerDue: (due: CustomerDue, amount: number) => Promise<void>;
  deleteCustomerDue: (id: string) => Promise<void>;
  saveLoan: (input: {
    id?: string;
    lender: string;
    phone: string;
    date: string;
    totalAmount: number;
    paidAmount: number;
    note: string;
    direction?: 'taken' | 'given';
  }) => Promise<void>;
  repayLoan: (loan: Loan, amount: number) => Promise<void>;
  deleteLoan: (id: string) => Promise<void>;
  saveInitialCapital: (amount: number) => Promise<void>;
  importJuneSummary: () => Promise<{ capitalSaved: boolean }>;
  restoreBackup: (json: Record<string, unknown>) => Promise<void>;
  resetAllData: () => Promise<void>;
  exportSnapshot: () => Record<string, unknown>;
}

const AppContext = createContext<AppContextValue | null>(null);

function buildCatalogPayload(p: {
  name: string;
  category: string;
  stock: number;
  avgCost: number;
  sellingPrice?: number;
  active: boolean;
  images: string[];
  variants: ProductVariant[];
  createdBy: string;
}) {
  const vars = p.variants || [];
  const totalStock = vars.length ? vars.reduce((a, v) => a + num(v.stock), 0) : num(p.stock);
  const sellingPrice = sellingPriceForProduct({ avgCost: p.avgCost, variants: vars, sellingPrice: p.sellingPrice });
  const colors = [...new Set(vars.map((v) => v.color).filter(Boolean))].join(', ').slice(0, 300);
  const sizes = [...new Set(vars.map((v) => v.size).filter(Boolean))].join(', ').slice(0, 200);
  return {
    name: p.name.slice(0, 200),
    category: (p.category || '').slice(0, 120),
    sellingPrice,
    inStock: totalStock > 0,
    colors,
    sizes,
    image: (p.images && p.images[0] ? p.images[0] : '').slice(0, 350000),
    active: p.active !== false,
    createdBy: p.createdBy,
    updatedAt: serverTimestamp(),
  };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => {
    try {
      return localStorage.getItem('ilmaya_lang') === 'en' ? 'en' : 'bn';
    } catch {
      return 'bn';
    }
  });
  const [toastState, setToastState] = useState<ToastState | null>(null);
  const toastTimer = useRef<number | null>(null);

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [ownUserDoc, setOwnUserDoc] = useState<UserProfile | null>(null);

  const [catalogProducts, setCatalogProducts] = useState<CatalogProduct[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [supplierPayments, setSupplierPayments] = useState<SupplierPayment[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [customerDues, setCustomerDues] = useState<CustomerDue[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [rawUsers, setRawUsers] = useState<UserProfile[]>([]);
  const [rawInvites, setRawInvites] = useState<UserProfile[]>([]);
  const [settings, setSettings] = useState<BusinessSettings>({
    business: 'ILMAYA — FASHION',
    currency: 'BDT',
    initialCapital: 0,
  });

  const T = useCallback((bn: string, en: string) => (lang === 'bn' ? bn : en), [lang]);

  const toggleLang = useCallback(() => {
    setLang((prev) => {
      const next: Lang = prev === 'bn' ? 'en' : 'bn';
      try {
        localStorage.setItem('ilmaya_lang', next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const toast = useCallback((message: string) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToastState({ message, id: Date.now() });
    toastTimer.current = window.setTimeout(() => setToastState(null), 3200);
  }, []);

  // Auth listener & profile bootstrap
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user || !user.email) {
        setOwnUserDoc(null);
        setAuthReady(true);
        return;
      }

      setAuthReady(false);
      setOwnUserDoc(null);

      const emailLower = user.email.trim().toLowerCase();
      const isBootOwner = Boolean(user.emailVerified && OWNER_EMAILS.includes(emailLower));
      const userRef = doc(db, 'users', user.uid);

      try {
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          const d = snap.data();
          setOwnUserDoc({
            id: snap.id,
            uid: String(d.uid || snap.id),
            source: 'user',
            name: String(d.name || user.displayName || emailLower.split('@')[0]),
            email: String(d.email || emailLower).toLowerCase(),
            role: (d.role as Role) || 'Seller',
            active: d.active !== false,
            permissions: Array.isArray(d.permissions) ? d.permissions.map(String) : ['sales'],
          });
        } else {
          // Check if Owner created an invite for this email
          let role: Role = 'Seller';
          let active = true;
          let permissions: string[] = ['sales'];
          let inviteName = '';

          if (isBootOwner) {
            role = 'Owner';
            active = true;
            permissions = ['*'];
          } else {
            let foundInvite = false;
            try {
              const invSnap = await getDoc(doc(db, 'invites', emailDocId(emailLower)));
              if (invSnap.exists()) {
                const inv = invSnap.data();
                role = (inv.role as Role) || 'Seller';
                active = inv.active !== false;
                permissions = Array.isArray(inv.permissions) ? inv.permissions.map(String) : ['sales'];
                inviteName = String(inv.name || '');
                foundInvite = true;
              }
            } catch {
              // No invite or not readable
            }
            if (!foundInvite && user.emailVerified && INITIAL_MANAGERS.includes(emailLower)) {
              role = 'Manager';
              active = true;
              permissions = [...DEFAULT_ROLE_PERMS.Manager];
            }
          }

          const displayName = (inviteName || user.displayName || emailLower.split('@')[0] || 'User').slice(0, 120);
          await setDoc(userRef, {
            uid: user.uid,
            name: displayName,
            email: emailLower,
            role,
            active,
            permissions,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          setOwnUserDoc({
            id: user.uid,
            uid: user.uid,
            source: 'user',
            name: displayName,
            email: emailLower,
            role,
            active,
            permissions,
          });
        }
      } catch (err) {
        console.warn('Could not load/create user profile:', err);
        if (isBootOwner) {
          setOwnUserDoc({
            id: user.uid,
            uid: user.uid,
            source: 'user',
            name: user.displayName || 'Owner',
            email: emailLower,
            role: 'Owner',
            active: true,
            permissions: ['*'],
          });
        }
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // Subscribe to own user doc for live role/permission changes across devices!
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const ref = doc(db, 'users', firebaseUser.uid);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        setOwnUserDoc({
          id: snap.id,
          uid: String(d.uid || snap.id),
          source: 'user',
          name: String(d.name || firebaseUser.displayName || ''),
          email: String(d.email || firebaseUser.email || '').toLowerCase(),
          role: (d.role as Role) || 'Seller',
          active: d.active !== false,
          permissions: Array.isArray(d.permissions) ? d.permissions.map(String) : ['sales'],
        });
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`);
      }
    );
    return unsub;
  }, [authReady, firebaseUser]);

  const isOwner = useMemo(() => {
    if (!firebaseUser || !firebaseUser.email || !firebaseUser.emailVerified) return false;
    if (OWNER_EMAILS.includes(firebaseUser.email.trim().toLowerCase())) return true;
    return Boolean(ownUserDoc && ownUserDoc.active && ownUserDoc.role === 'Owner');
  }, [firebaseUser, ownUserDoc]);

  const allowedModules = useMemo<ModuleKey[]>(() => {
    if (!firebaseUser) return [];
    if (isOwner) return [...ALL_MODULES];
    if (!ownUserDoc || !ownUserDoc.active) return [];
    if (ownUserDoc.role === 'Owner' || ownUserDoc.permissions.includes('*')) {
      return [...ALL_MODULES];
    }
    return ownUserDoc.permissions.filter((m): m is ModuleKey =>
      (ALL_MODULES as string[]).includes(m)
    );
  }, [firebaseUser, isOwner, ownUserDoc]);

  const hasPerm = useCallback(
    (mod: ModuleKey) => allowedModules.includes(mod),
    [allowedModules]
  );

  // Public catalog listener (always active)
  useEffect(() => {
    const q = query(collection(db, 'catalogProducts'), where('active', '==', true), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setCatalogProducts(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              name: String(x.name || ''),
              category: String(x.category || ''),
              sellingPrice: num(x.sellingPrice),
              inStock: Boolean(x.inStock),
              colors: String(x.colors || ''),
              sizes: String(x.sizes || ''),
              image: String(x.image || ''),
              active: x.active !== false,
            };
          })
        );
      },
      (err) => {
        console.warn('Public catalog read failed:', err);
      }
    );
    return unsub;
  }, []);

  // One-time seed of the 3 preserved user emails when Owner logs in
  useEffect(() => {
    if (!authReady || !firebaseUser || !isOwner) return;
    const flagKey = 'ilmaya_seeded_initial_users_v1';
    try {
      if (localStorage.getItem(flagKey) === 'done') return;
    } catch {
      // ignore
    }

    let cancelled = false;
    (async () => {
      try {
        const [usersSnap, invitesSnap] = await Promise.all([
          getDocs(query(collection(db, 'users'), limit(100))),
          getDocs(query(collection(db, 'invites'), limit(100))),
        ]);
        if (cancelled) return;
        const existingEmails = new Set<string>();
        usersSnap.forEach((d) => existingEmails.add(String(d.data().email || '').trim().toLowerCase()));
        invitesSnap.forEach((d) => existingEmails.add(String(d.data().email || '').trim().toLowerCase()));

        const batch = writeBatch(db);
        let added = 0;
        for (const acc of INITIAL_ACCOUNTS) {
          if (!existingEmails.has(acc.email.toLowerCase())) {
            const ref = doc(db, 'invites', emailDocId(acc.email));
            batch.set(ref, {
              email: acc.email.toLowerCase(),
              name: acc.name,
              role: acc.role,
              active: true,
              permissions: acc.permissions,
              createdBy: firebaseUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            added++;
          }
        }
        if (added > 0) await batch.commit();
        try {
          localStorage.setItem(flagKey, 'done');
        } catch {
          // ignore
        }
      } catch (err) {
        console.warn('Initial accounts seed skipped:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, isOwner]);

  // Users & Invites listeners (Owner only)
  useEffect(() => {
    if (!authReady || !firebaseUser || !isOwner) {
      setRawUsers([]);
      setRawInvites([]);
      return;
    }
    const u1 = onSnapshot(
      query(collection(db, 'users'), limit(100)),
      (snap) => {
        setRawUsers(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              uid: String(x.uid || d.id),
              source: 'user',
              name: String(x.name || ''),
              email: String(x.email || '').toLowerCase(),
              role: (x.role as Role) || 'Seller',
              active: x.active !== false,
              permissions: Array.isArray(x.permissions) ? x.permissions.map(String) : ['sales'],
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    const u2 = onSnapshot(
      query(collection(db, 'invites'), limit(100)),
      (snap) => {
        setRawInvites(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              source: 'invite',
              name: String(x.name || ''),
              email: String(x.email || '').toLowerCase(),
              role: (x.role as Role) || 'Seller',
              active: x.active !== false,
              permissions: Array.isArray(x.permissions) ? x.permissions.map(String) : ['sales'],
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'invites')
    );

    return () => {
      u1();
      u2();
    };
  }, [authReady, firebaseUser, isOwner]);

  // Merge users & invites cleanly without duplicate emails
  const usersList = useMemo(() => {
    const byEmail = new Map<string, UserProfile>();
    rawInvites.forEach((inv) => {
      if (inv.email) byEmail.set(inv.email.toLowerCase(), inv);
    });
    rawUsers.forEach((u) => {
      if (u.email) byEmail.set(u.email.toLowerCase(), u);
    });
    return [...byEmail.values()].sort((a, b) => {
      const order: Record<Role, number> = { Owner: 0, Manager: 1, Seller: 2 };
      return (order[a.role] ?? 9) - (order[b.role] ?? 9) || a.email.localeCompare(b.email);
    });
  }, [rawUsers, rawInvites]);

  // Permission flags as primitives for clean listener dependencies
  const canProducts = hasPerm('products') || hasPerm('dashboard') || hasPerm('purchases') || hasPerm('sales') || hasPerm('returns') || hasPerm('reports');
  const canSuppliers = hasPerm('suppliers') || hasPerm('purchases') || hasPerm('dashboard') || hasPerm('reports') || hasPerm('returns');
  const canPurchases = hasPerm('purchases') || hasPerm('suppliers') || hasPerm('dashboard') || hasPerm('reports') || hasPerm('returns');
  const canPayments = hasPerm('suppliers') || hasPerm('purchases') || hasPerm('dashboard') || hasPerm('reports');
  const canSales = hasPerm('sales') || hasPerm('dashboard') || hasPerm('reports') || hasPerm('returns');
  const canReturns = hasPerm('returns') || hasPerm('sales') || hasPerm('suppliers') || hasPerm('dashboard') || hasPerm('reports');
  const canExpenses = hasPerm('expenses') || hasPerm('dashboard') || hasPerm('reports');
  const canMovements = hasPerm('products') || hasPerm('purchases') || hasPerm('sales') || hasPerm('returns') || hasPerm('reports');
  const canCustomerDues = hasPerm('sales') || hasPerm('dashboard') || hasPerm('reports');
  const canLoans = hasPerm('purchases') || hasPerm('expenses') || hasPerm('sales') || hasPerm('dashboard') || hasPerm('reports');
  const canAudit = isOwner || hasPerm('settings');

  // Operational collection listeners
  useEffect(() => {
    if (!authReady || !firebaseUser || !canProducts) {
      setProducts([]);
      return;
    }
    return onSnapshot(
      query(collection(db, 'products'), limit(300)),
      (snap) => {
        setProducts(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              name: String(x.name || ''),
              code: String(x.code || ''),
              category: String(x.category || ''),
              stock: num(x.stock),
              avgCost: num(x.avgCost),
              sellingPrice: num(x.sellingPrice),
              minStock: num(x.minStock ?? 2),
              active: x.active !== false,
              images: Array.isArray(x.images) ? x.images.map(String) : [],
              variants: Array.isArray(x.variants) ? (x.variants as ProductVariant[]) : [],
              createdBy: String(x.createdBy || ''),
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'products')
    );
  }, [authReady, firebaseUser, canProducts]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !canSuppliers) {
      setSuppliers([]);
      return;
    }
    return onSnapshot(
      query(collection(db, 'suppliers'), limit(200)),
      (snap) => {
        setSuppliers(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              name: String(x.name || ''),
              phone: String(x.phone || ''),
              address: String(x.address || ''),
              openingDue: num(x.openingDue),
              createdBy: String(x.createdBy || ''),
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'suppliers')
    );
  }, [authReady, firebaseUser, canSuppliers]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !canPurchases) {
      setPurchases([]);
      return;
    }
    return onSnapshot(
      query(collection(db, 'purchases'), limit(300)),
      (snap) => {
        setPurchases(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              invoice: String(x.invoice || ''),
              date: String(x.date || ''),
              supplierId: String(x.supplierId || ''),
              supplierName: String(x.supplierName || ''),
              lines: Array.isArray(x.lines) ? (x.lines as PurchaseLine[]) : [],
              subtotal: num(x.subtotal),
              extra: num(x.extra),
              discount: num(x.discount),
              total: num(x.total),
              paid: num(x.paid),
              createdBy: String(x.createdBy || ''),
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'purchases')
    );
  }, [authReady, firebaseUser, canPurchases]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !canPayments) {
      setSupplierPayments([]);
      return;
    }
    return onSnapshot(
      query(collection(db, 'supplierPayments'), limit(300)),
      (snap) => {
        setSupplierPayments(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              supplierId: String(x.supplierId || ''),
              date: String(x.date || ''),
              amount: num(x.amount),
              method: String(x.method || ''),
              ref: String(x.ref || ''),
              createdBy: String(x.createdBy || ''),
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'supplierPayments')
    );
  }, [authReady, firebaseUser, canPayments]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !canSales) {
      setSales([]);
      return;
    }
    return onSnapshot(
      query(collection(db, 'sales'), limit(400)),
      (snap) => {
        setSales(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              invoice: String(x.invoice || ''),
              date: String(x.date || ''),
              customer: String(x.customer || ''),
              variantId: String(x.variantId || ''),
              productName: String(x.productName || ''),
              variantName: String(x.variantName || ''),
              lines: Array.isArray(x.lines) ? (x.lines as SaleLine[]) : [],
              qty: num(x.qty),
              price: num(x.price),
              discount: num(x.discount),
              itemDiscountTotal: num(x.itemDiscountTotal),
              overallDiscount: num(x.overallDiscount),
              net: num(x.net),
              cogs: num(x.cogs),
              unitCostSnapshot: num(x.unitCostSnapshot),
              returned: num(x.returned),
              createdBy: String(x.createdBy || ''),
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'sales')
    );
  }, [authReady, firebaseUser, canSales]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !canReturns) {
      setReturns([]);
      return;
    }
    return onSnapshot(
      query(collection(db, 'returns'), limit(300)),
      (snap) => {
        setReturns(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              ref: String(x.ref || ''),
              type: x.type === 'purchase' ? 'purchase' : 'sale',
              saleId: String(x.saleId || ''),
              purchaseId: String(x.purchaseId || ''),
              supplierId: String(x.supplierId || ''),
              date: String(x.date || ''),
              variantId: String(x.variantId || ''),
              productName: String(x.productName || ''),
              qty: num(x.qty),
              cost: num(x.cost),
              amount: num(x.amount),
              restock: Boolean(x.restock),
              reason: String(x.reason || ''),
              createdBy: String(x.createdBy || ''),
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'returns')
    );
  }, [authReady, firebaseUser, canReturns]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !canExpenses) {
      setExpenses([]);
      return;
    }
    return onSnapshot(
      query(collection(db, 'expenses'), limit(300)),
      (snap) => {
        setExpenses(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              date: String(x.date || ''),
              category: String(x.category || ''),
              amount: num(x.amount),
              note: String(x.note || ''),
              createdBy: String(x.createdBy || ''),
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'expenses')
    );
  }, [authReady, firebaseUser, canExpenses]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !canMovements) {
      setMovements([]);
      return;
    }
    return onSnapshot(
      query(collection(db, 'movements'), limit(500)),
      (snap) => {
        setMovements(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              type: (x.type as StockMovement['type']) || 'adjustment',
              variantId: String(x.variantId || ''),
              qty: Number(x.qty) || 0,
              date: String(x.date || ''),
              ref: String(x.ref || ''),
              createdBy: String(x.createdBy || ''),
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'movements')
    );
  }, [authReady, firebaseUser, canMovements]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !canAudit) {
      setAuditLogs([]);
      return;
    }
    return onSnapshot(
      query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => {
        setAuditLogs(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              user: String(x.user || ''),
              action: String(x.action || ''),
              ref: String(x.ref || ''),
              details: String(x.details || ''),
              createdAt: x.createdAt,
            };
          })
        );
      },
      (err) => {
        console.warn('Audit log listener error:', err);
      }
    );
  }, [authReady, firebaseUser, canAudit]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !canCustomerDues) {
      setCustomerDues([]);
      return;
    }
    return onSnapshot(
      query(collection(db, 'customerDues'), limit(300)),
      (snap) => {
        setCustomerDues(
          snap.docs
            .filter((d) => d.id !== 'due_ilmaya_settled')
            .map((d) => {
              const x = d.data();
              return {
                id: d.id,
                customer: String(x.customer || ''),
                phone: String(x.phone || ''),
                date: String(x.date || ''),
                totalAmount: num(x.totalAmount),
                paidAmount: num(x.paidAmount),
                note: String(x.note || ''),
                status: x.status === 'settled' ? ('settled' as const) : ('due' as const),
                createdBy: String(x.createdBy || ''),
              };
            })
            .sort((a, b) => {
              const aDue = a.totalAmount - a.paidAmount;
              const bDue = b.totalAmount - b.paidAmount;
              if ((aDue > 0) !== (bDue > 0)) return aDue > 0 ? -1 : 1;
              return bDue - aDue;
            })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'customerDues')
    );
  }, [authReady, firebaseUser, canCustomerDues]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !canLoans) {
      setLoans([]);
      return;
    }
    return onSnapshot(
      query(collection(db, 'loans'), limit(300)),
      (snap) => {
        setLoans(
          snap.docs
            .map((d) => {
              const x = d.data();
              return {
                id: d.id,
                lender: String(x.lender || ''),
                phone: String(x.phone || ''),
                date: String(x.date || ''),
                totalAmount: num(x.totalAmount),
                paidAmount: num(x.paidAmount),
                note: String(x.note || ''),
                direction: x.direction === 'given' ? ('given' as const) : ('taken' as const),
                status: x.status === 'settled' ? ('settled' as const) : ('active' as const),
                createdBy: String(x.createdBy || ''),
              };
            })
            .sort((a, b) => {
              const aRem = a.totalAmount - a.paidAmount;
              const bRem = b.totalAmount - b.paidAmount;
              if ((aRem > 0) !== (bRem > 0)) return aRem > 0 ? -1 : 1;
              return bRem - aRem;
            })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'loans')
    );
  }, [authReady, firebaseUser, canLoans]);

  useEffect(() => {
    if (!authReady || !firebaseUser || allowedModules.length === 0) return;
    getDoc(doc(db, 'settings', 'main'))
      .then((snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setSettings({
            business: String(d.business || 'ILMAYA — FASHION'),
            currency: String(d.currency || 'BDT'),
            initialCapital: num(d.initialCapital),
          });
        }
      })
      .catch(() => {});
  }, [authReady, firebaseUser, allowedModules.length]);

  // Keep catalogProducts.sellingPrice in sync with products (fixes legacy unrounded catalog prices)
  const syncedCatalogPricesRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!authReady || !firebaseUser || !hasPerm('products')) return;
    if (!products.length || !catalogProducts.length) return;
    const catById = new Map(catalogProducts.map((c) => [c.id, c]));
    const updates: Array<{ id: string; price: number; key: string }> = [];
    for (const p of products) {
      if (!p.active) continue;
      const cat = catById.get(p.id);
      if (!cat) continue;
      const expected = sellingPriceForProduct(p);
      if (Math.abs(num(cat.sellingPrice) - expected) > 0.005) {
        const key = `${p.id}:${expected}`;
        if (!syncedCatalogPricesRef.current.has(key)) {
          syncedCatalogPricesRef.current.add(key);
          updates.push({ id: p.id, price: expected, key });
        }
      }
    }
    if (!updates.length) return;
    const batch = writeBatch(db);
    updates.forEach((u) => {
      batch.update(doc(db, 'catalogProducts', u.id), {
        sellingPrice: u.price,
        updatedAt: serverTimestamp(),
      });
    });
    batch.commit().catch((err) => {
      console.warn('Catalog price sync skipped:', err);
      updates.forEach((u) => syncedCatalogPricesRef.current.delete(u.key));
    });
  }, [authReady, firebaseUser, hasPerm, products, catalogProducts]);

  const requireUid = () => {
    if (!firebaseUser) throw new Error(T('আগে লগিন করুন', 'Please sign in first'));
    return firebaseUser.uid;
  };

  const logAudit = useCallback(
    async (action: string, ref = '', details = '') => {
      if (!firebaseUser) return;
      try {
        await setDoc(doc(db, 'auditLogs', makeId('log')), {
          user: (firebaseUser.email || firebaseUser.displayName || 'User').slice(0, 180),
          action: action.slice(0, 160),
          ref: ref.slice(0, 160),
          details: details.slice(0, 300),
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
      } catch {
        // non-blocking audit
      }
    },
    [firebaseUser]
  );

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      toast(T('লগিন সফল হয়েছে!', 'Signed in successfully!'));
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/unauthorized-domain') {
        const host = window.location.hostname;
        toast(
          T(
            `ডোমেইনটি (${host}) Firebase Authorized Domains-এ যোগ করুন।`,
            `Add ${host} to Firebase Authentication → Authorized domains.`
          )
        );
      } else {
        toast((err as Error)?.message || T('লগিন ব্যর্থ হয়েছে', 'Sign in failed'));
      }
    }
  }, [toast, T]);

  const signOut = useCallback(async () => {
    await fbSignOut(auth);
    toast(T('লগআউট হয়েছে', 'Logged out'));
  }, [toast, T]);

  const saveProduct: AppContextValue['saveProduct'] = async (input) => {
    const uid = requireUid();
    const id = input.id || makeId('prd');
    const code = input.code.trim();
    if (!input.name.trim()) throw new Error(T('পণ্যের নাম আবশ্যক', 'Product name is required'));
    if (code && products.some((x) => x.id !== input.id && x.code.toLowerCase() === code.toLowerCase())) {
      throw new Error(T('এই কোড আগে আছে', 'This design code already exists'));
    }
    const vars = input.variants || [];
    const totalStock = vars.length ? vars.reduce((a, v) => a + num(v.stock), 0) : Math.floor(num(input.stock));
    const avgCost = vars.length ? productAvgCost({ avgCost: 0, variants: vars }) : num(input.avgCost);
    const images = (input.images || []).slice(0, 4);

    const batch = writeBatch(db);
    const prodRef = doc(db, 'products', id);
    const catRef = doc(db, 'catalogProducts', id);

    const sellingPrice = num(input.sellingPrice);
    const catalogSellingPrice = sellingPriceForProduct({ avgCost, variants: vars, sellingPrice });

    if (input.id) {
      batch.update(prodRef, {
        name: input.name.trim().slice(0, 200),
        code: code.slice(0, 80),
        category: input.category.trim().slice(0, 120),
        stock: totalStock,
        avgCost,
        sellingPrice,
        minStock: Math.floor(num(input.minStock)),
        active: input.active !== false,
        images,
        variants: vars.slice(0, 50),
        updatedAt: serverTimestamp(),
      });
      batch.update(catRef, {
        name: input.name.trim().slice(0, 200),
        category: input.category.trim().slice(0, 120),
        sellingPrice: catalogSellingPrice,
        inStock: totalStock > 0,
        colors: [...new Set(vars.map((v) => v.color).filter(Boolean))].join(', ').slice(0, 300),
        sizes: [...new Set(vars.map((v) => v.size).filter(Boolean))].join(', ').slice(0, 200),
        image: (images[0] || '').slice(0, 350000),
        active: input.active !== false,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(prodRef, {
        name: input.name.trim().slice(0, 200),
        code: code.slice(0, 80),
        category: input.category.trim().slice(0, 120),
        stock: totalStock,
        avgCost,
        sellingPrice,
        minStock: Math.floor(num(input.minStock)),
        active: true,
        images,
        variants: vars.slice(0, 50),
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(
        catRef,
        buildCatalogPayload({
          name: input.name.trim(),
          category: input.category.trim(),
          stock: totalStock,
          avgCost,
          sellingPrice,
          active: true,
          images,
          variants: vars,
          createdBy: uid,
        })
      );
    }

    try {
      await batch.commit();
      await logAudit(input.id ? 'Update product' : 'Add product', input.name.trim());
    } catch (err) {
      handleFirestoreError(err, input.id ? OperationType.UPDATE : OperationType.CREATE, `products/${id}`);
    }
  };

  const deleteOrDeactivateProduct: AppContextValue['deleteOrDeactivateProduct'] = async (product) => {
    if (!isOwner) throw new Error(T('শুধু Owner পণ্য ডিলিট করতে পারবেন', 'Only Owner can delete products'));
    const used =
      purchases.some((x) => x.lines.some((l) => l.variantId === `prod:${product.id}` || product.variants.some((v) => v.id === l.variantId))) ||
      sales.some((x) => x.lines.some((l) => l.variantId === `prod:${product.id}` || product.variants.some((v) => v.id === l.variantId))) ||
      movements.some((x) => x.variantId === `prod:${product.id}` || product.variants.some((v) => v.id === x.variantId));

    const batch = writeBatch(db);
    if (used) {
      batch.update(doc(db, 'products', product.id), { active: false, updatedAt: serverTimestamp() });
      batch.update(doc(db, 'catalogProducts', product.id), { active: false, updatedAt: serverTimestamp() });
      await batch.commit();
      await logAudit('Deactivate product', product.name);
      return 'deactivated';
    }
    batch.delete(doc(db, 'products', product.id));
    batch.delete(doc(db, 'catalogProducts', product.id));
    await batch.commit();
    await logAudit('Delete product', product.name);
    return 'deleted';
  };

  const adjustStock: AppContextValue['adjustStock'] = async (variantId, delta, reason) => {
    const uid = requireUid();
    const ref = findVariantRef(products, variantId);
    if (!ref) throw new Error(T('পণ্য পাওয়া যায়নি', 'Product not found'));
    const { product, variant } = ref;
    const batch = writeBatch(db);

    if (variant) {
      const nextQty = num(variant.stock) + delta;
      if (nextQty < 0) throw new Error(T('স্টক শূন্যের নিচে যেতে পারবে না', 'Stock cannot go below zero'));
      const nextVariants = product.variants.map((v) => (v.id === variant.id ? { ...v, stock: nextQty } : v));
      const totalStock = nextVariants.reduce((a, v) => a + num(v.stock), 0);
      batch.update(doc(db, 'products', product.id), { stock: totalStock, variants: nextVariants, updatedAt: serverTimestamp() });
      batch.update(doc(db, 'catalogProducts', product.id), { inStock: totalStock > 0, updatedAt: serverTimestamp() });
    } else {
      const nextQty = num(product.stock) + delta;
      if (nextQty < 0) throw new Error(T('স্টক শূন্যের নিচে যেতে পারবে না', 'Stock cannot go below zero'));
      batch.update(doc(db, 'products', product.id), { stock: nextQty, updatedAt: serverTimestamp() });
      batch.update(doc(db, 'catalogProducts', product.id), { inStock: nextQty > 0, updatedAt: serverTimestamp() });
    }

    batch.set(doc(db, 'movements', makeId('mov')), {
      type: 'adjustment',
      variantId,
      qty: delta,
      date: today(),
      ref: (reason || 'Adjustment').slice(0, 160),
      createdBy: uid,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      await logAudit('Adjust stock', product.name, `${delta > 0 ? '+' : ''}${delta} ${reason}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
    }
  };

  const saveSupplier: AppContextValue['saveSupplier'] = async (input) => {
    const uid = requireUid();
    if (!input.name.trim()) throw new Error(T('সাপ্লায়ারের নাম আবশ্যক', 'Supplier name is required'));
    const id = input.id || makeId('sup');
    try {
      if (input.id) {
        await updateDoc(doc(db, 'suppliers', id), {
          name: input.name.trim().slice(0, 160),
          phone: input.phone.trim().slice(0, 60),
          address: input.address.trim().slice(0, 300),
          openingDue: num(input.openingDue),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'suppliers', id), {
          name: input.name.trim().slice(0, 160),
          phone: input.phone.trim().slice(0, 60),
          address: input.address.trim().slice(0, 300),
          openingDue: num(input.openingDue),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await logAudit(input.id ? 'Update supplier' : 'Add supplier', input.name.trim());
      return id;
    } catch (err) {
      handleFirestoreError(err, input.id ? OperationType.UPDATE : OperationType.CREATE, `suppliers/${id}`);
    }
  };

  const addSupplierPayment: AppContextValue['addSupplierPayment'] = async (input) => {
    const uid = requireUid();
    const id = makeId('pay');
    try {
      await setDoc(doc(db, 'supplierPayments', id), {
        supplierId: input.supplierId,
        date: input.date || today(),
        amount: num(input.amount),
        method: (input.method || 'Cash').slice(0, 60),
        ref: (input.ref || '').slice(0, 120),
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
      await logAudit('Supplier payment', input.ref || input.supplierId, `৳${input.amount}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `supplierPayments/${id}`);
    }
  };

  const createPurchase: AppContextValue['createPurchase'] = async (input) => {
    const uid = requireUid();
    if (!input.lines.length) throw new Error(T('কমপক্ষে একটি পণ্য যোগ করুন', 'Add at least one item'));
    const base = input.lines.reduce((a, l) => a + Math.floor(num(l.qty)) * num(l.unit), 0);
    const extra = num(input.extra);
    const discount = num(input.discount);
    const total = base + extra - discount;
    if (total < 0) throw new Error(T('ডিসকাউন্ট মোটের চেয়ে বেশি হতে পারে না', 'Discount cannot exceed subtotal plus charges'));
    const paid = num(input.paid);
    if (paid > total) throw new Error(T('পরিশোধ মোটের চেয়ে বেশি', 'Paid exceeds total'));

    const batch = writeBatch(db);
    let supplierId = input.supplierId;
    let supplierName = suppliers.find((s) => s.id === supplierId)?.name || '';

    if (supplierId === '__new__') {
      const name = String(input.newSupplierName || '').trim();
      if (!name) throw new Error(T('নতুন সাপ্লায়ারের নাম লিখুন', 'Enter the new supplier name'));
      supplierId = makeId('sup');
      supplierName = name;
      batch.set(doc(db, 'suppliers', supplierId), {
        name: name.slice(0, 160),
        phone: '',
        address: '',
        openingDue: 0,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Clone mutable products map
    const working = new Map<string, Product>();
    products.forEach((p) =>
      working.set(p.id, { ...p, variants: (p.variants || []).map((v) => ({ ...v })) })
    );
    const touchedNewIds = new Set<string>();
    const savedLines: PurchaseLine[] = [];
    const invoice = `PUR-${Date.now().toString().slice(-8)}`;

    for (const raw of input.lines) {
      const qty = Math.floor(num(raw.qty));
      const unit = num(raw.unit);
      if (!qty) throw new Error(T('প্রতিটি লাইনে পরিমাণ দিন', 'Enter quantity for each line'));
      let variantId = raw.variantId;

      if (variantId === '__new__') {
        const fresh = raw.fresh;
        if (!fresh?.name?.trim()) throw new Error(T('নতুন পণ্যের নাম লিখুন', 'Enter the new product name'));
        let target = [...working.values()].find(
          (p) => p.name.toLowerCase() === fresh.name.trim().toLowerCase() && (p.code || '') === (fresh.code || '').trim()
        );
        if (!target) {
          const pid = makeId('prd');
          target = {
            id: pid,
            name: fresh.name.trim(),
            code: (fresh.code || '').trim(),
            category: '',
            stock: 0,
            avgCost: 0,
            minStock: 2,
            active: true,
            images: [],
            variants: [],
          };
          working.set(pid, target);
          touchedNewIds.add(pid);
        }
        if (!fresh.color?.trim() && !fresh.size?.trim()) {
          variantId = `prod:${target.id}`;
        } else {
          const existsVar = target.variants.some(
            (v) => v.color.toLowerCase() === fresh.color.trim().toLowerCase() && v.size.toLowerCase() === fresh.size.trim().toLowerCase()
          );
          if (existsVar) {
            throw new Error(T('এই পণ্যের একই রং/সাইজ আগে আছে', 'This color/size already exists'));
          }
          const nv: ProductVariant = {
            id: makeId('var'),
            color: fresh.color.trim(),
            size: fresh.size.trim(),
            sku: (fresh.sku || '').trim(),
            stock: 0,
            avgCost: 0,
            minStock: 2,
          };
          target.variants.push(nv);
          variantId = nv.id;
        }
      }

      const found = findVariantRef([...working.values()], variantId);
      if (!found) throw new Error(T('পণ্যটি খুঁজে পাওয়া যায়নি', 'Product not found'));
      const { product, variant } = found;
      const lineBase = qty * unit;
      const share = base ? ((extra - discount) * lineBase) / base : 0;
      const landedLine = lineBase + share;
      const unitLanded = landedLine / qty;

      if (variant) {
        const oldQty = num(variant.stock);
        variant.avgCost = (oldQty * num(variant.avgCost) + qty * unitLanded) / (oldQty + qty || 1);
        variant.stock = oldQty + qty;
        product.stock = productStock(product);
        product.avgCost = productAvgCost(product);
      } else {
        const oldQty = num(product.stock);
        product.avgCost = (oldQty * num(product.avgCost) + qty * unitLanded) / (oldQty + qty || 1);
        product.stock = oldQty + qty;
      }

      savedLines.push({
        variantId,
        productName: product.name,
        variantName: variant && (variant.color || variant.size) ? [variant.color, variant.size].filter(Boolean).join('/') : '—',
        qty,
        unitCost: unit,
        landed: landedLine,
        unitLanded,
        returned: 0,
      });

      batch.set(doc(db, 'movements', makeId('mov')), {
        type: 'purchase',
        variantId,
        qty,
        date: input.date || today(),
        ref: invoice,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    }

    // Write touched products & catalog mirrors
    const touchedProducts = new Set(
      savedLines
        .map((l) => findVariantRef([...working.values()], l.variantId)?.product.id)
        .filter((x): x is string => Boolean(x))
    );
    touchedProducts.forEach((pid) => {
      const p = working.get(pid)!;
      if (touchedNewIds.has(pid)) {
        batch.set(doc(db, 'products', pid), {
          name: p.name.slice(0, 200),
          code: p.code.slice(0, 80),
          category: p.category.slice(0, 120),
          stock: p.stock,
          avgCost: p.avgCost,
          minStock: p.minStock,
          active: true,
          images: p.images,
          variants: p.variants,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(
          doc(db, 'catalogProducts', pid),
          buildCatalogPayload({ ...p, createdBy: uid })
        );
      } else {
        batch.update(doc(db, 'products', pid), {
          stock: p.stock,
          avgCost: p.avgCost,
          variants: p.variants,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'catalogProducts', pid), {
          sellingPrice: sellingPriceForProduct(p),
          inStock: p.stock > 0,
          colors: [...new Set(p.variants.map((v) => v.color).filter(Boolean))].join(', ').slice(0, 300),
          sizes: [...new Set(p.variants.map((v) => v.size).filter(Boolean))].join(', ').slice(0, 200),
          updatedAt: serverTimestamp(),
        });
      }
    });

    const purId = makeId('pur');
    batch.set(doc(db, 'purchases', purId), {
      invoice,
      date: input.date || today(),
      supplierId,
      supplierName: supplierName.slice(0, 160),
      lines: savedLines,
      subtotal: base,
      extra,
      discount,
      total,
      paid,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      await logAudit('Purchase invoice', invoice, `${savedLines.length} lines, ৳${total.toFixed(2)}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `purchases/${purId}`);
    }
  };

  const canReversePurchase = (pur: Purchase): string => {
    const byVar: Record<string, { qty: number; landed: number }> = {};
    pur.lines.forEach((l) => {
      byVar[l.variantId] ??= { qty: 0, landed: 0 };
      byVar[l.variantId].qty += num(l.qty);
      byVar[l.variantId].landed += num(l.landed ?? num(l.qty) * num(l.unitLanded));
    });
    for (const [vid, agg] of Object.entries(byVar)) {
      const ref = findVariantRef(products, vid);
      if (!ref) return T('ইনভয়েসের একটি ভ্যারিয়েন্ট আর পাওয়া যাচ্ছে না।', 'A variant in this invoice no longer exists.');
      const curStock = ref.variant ? num(ref.variant.stock) : productStock(ref.product);
      if (curStock + 1e-8 < agg.qty) {
        return T('এই ইনভয়েসের কিছু পণ্য ইতিমধ্যে বিক্রি/ফেরত হয়েছে; নিরাপদে বাতিল করা যাচ্ছে না।', 'Some units from this invoice are no longer in stock.');
      }
      const later = movements.some((m) => m.variantId === vid && m.ref !== pur.invoice && String(m.date || '') >= String(pur.date || ''));
      if (later) {
        return T('এই ইনভয়েসের পর একই ভ্যারিয়েন্টে অন্য স্টক লেনদেন হয়েছে।', 'Later stock movements exist for a variant in this invoice.');
      }
    }
    return '';
  };

  const updatePurchase: AppContextValue['updatePurchase'] = async (existing, input) => {
    const reason = canReversePurchase(existing);
    if (reason) throw new Error(reason);
    const uid = requireUid();
    const base = input.lines.reduce((a, l) => a + Math.floor(num(l.qty)) * num(l.unit), 0);
    const total = base + num(input.extra) - num(input.discount);
    if (input.discount > base + input.extra || input.paid > total) {
      throw new Error(T('ডিসকাউন্ট বা পরিশোধের পরিমাণ সঠিক নয়', 'Invalid discount or paid amount'));
    }

    const batch = writeBatch(db);
    let supplierId = input.supplierId;
    let supplierName = suppliers.find((s) => s.id === supplierId)?.name || '';
    if (supplierId === '__new__') {
      const name = String(input.newSupplierName || '').trim();
      if (!name) throw new Error(T('নতুন সাপ্লায়ারের নাম লিখুন', 'Enter supplier name'));
      supplierId = makeId('sup');
      supplierName = name;
      batch.set(doc(db, 'suppliers', supplierId), {
        name: name.slice(0, 160),
        phone: '',
        address: '',
        openingDue: 0,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const working = new Map<string, Product>();
    products.forEach((p) =>
      working.set(p.id, { ...p, variants: (p.variants || []).map((v) => ({ ...v })) })
    );
    const touched = new Set<string>();

    // Reverse old
    for (const l of existing.lines) {
      const ref = findVariantRef([...working.values()], l.variantId);
      if (!ref) continue;
      touched.add(ref.product.id);
      const q = num(l.qty);
      const landed = num(l.landed ?? q * num(l.unitLanded));
      if (ref.variant) {
        const prevQ = num(ref.variant.stock) - q;
        const prevV = num(ref.variant.stock) * num(ref.variant.avgCost) - landed;
        ref.variant.stock = Math.max(0, prevQ);
        ref.variant.avgCost = ref.variant.stock > 1e-8 ? Math.max(0, prevV) / ref.variant.stock : 0;
        ref.product.stock = productStock(ref.product);
        ref.product.avgCost = productAvgCost(ref.product);
      } else {
        const prevQ = num(ref.product.stock) - q;
        const prevV = num(ref.product.stock) * num(ref.product.avgCost) - landed;
        ref.product.stock = Math.max(0, prevQ);
        ref.product.avgCost = ref.product.stock > 1e-8 ? Math.max(0, prevV) / ref.product.stock : 0;
      }
    }

    // Apply new
    const savedLines: PurchaseLine[] = [];
    for (const l of input.lines) {
      const qty = Math.floor(num(l.qty));
      const unit = num(l.unit);
      const ref = findVariantRef([...working.values()], l.variantId);
      if (!ref || !qty) throw new Error(T('পণ্য ও পরিমাণ যাচাই করুন', 'Check product and quantity'));
      touched.add(ref.product.id);
      const lineBase = qty * unit;
      const share = base ? ((input.extra - input.discount) * lineBase) / base : 0;
      const landedLine = lineBase + share;
      const unitLanded = landedLine / qty;
      if (ref.variant) {
        const oldQ = num(ref.variant.stock);
        ref.variant.avgCost = (oldQ * num(ref.variant.avgCost) + qty * unitLanded) / (oldQ + qty || 1);
        ref.variant.stock = oldQ + qty;
        ref.product.stock = productStock(ref.product);
        ref.product.avgCost = productAvgCost(ref.product);
      } else {
        const oldQ = num(ref.product.stock);
        ref.product.avgCost = (oldQ * num(ref.product.avgCost) + qty * unitLanded) / (oldQ + qty || 1);
        ref.product.stock = oldQ + qty;
      }
      savedLines.push({
        variantId: l.variantId,
        productName: ref.product.name,
        variantName: ref.variant && (ref.variant.color || ref.variant.size) ? [ref.variant.color, ref.variant.size].filter(Boolean).join('/') : '—',
        qty,
        unitCost: unit,
        landed: landedLine,
        unitLanded,
        returned: 0,
      });
    }

    touched.forEach((pid) => {
      const p = working.get(pid)!;
      batch.update(doc(db, 'products', pid), {
        stock: p.stock,
        avgCost: p.avgCost,
        variants: p.variants,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'catalogProducts', pid), {
        sellingPrice: sellingPriceForProduct(p),
        inStock: p.stock > 0,
        updatedAt: serverTimestamp(),
      });
    });

    batch.update(doc(db, 'purchases', existing.id), {
      date: input.date,
      supplierId,
      supplierName: supplierName.slice(0, 160),
      lines: savedLines,
      subtotal: base,
      extra: num(input.extra),
      discount: num(input.discount),
      total,
      paid: num(input.paid),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    await logAudit('Edit purchase invoice', existing.invoice);
  };

  const deletePurchase: AppContextValue['deletePurchase'] = async (pur) => {
    if (!isOwner) throw new Error(T('শুধু Admin ডিলিট করতে পারবেন', 'Only Admin can delete'));
    const reason = canReversePurchase(pur);
    if (reason) throw new Error(reason);
    const batch = writeBatch(db);
    const working = new Map<string, Product>();
    products.forEach((p) =>
      working.set(p.id, { ...p, variants: (p.variants || []).map((v) => ({ ...v })) })
    );
    const touched = new Set<string>();
    for (const l of pur.lines) {
      const ref = findVariantRef([...working.values()], l.variantId);
      if (!ref) continue;
      touched.add(ref.product.id);
      const q = num(l.qty);
      const landed = num(l.landed ?? q * num(l.unitLanded));
      if (ref.variant) {
        const prevQ = num(ref.variant.stock) - q;
        const prevV = num(ref.variant.stock) * num(ref.variant.avgCost) - landed;
        ref.variant.stock = Math.max(0, prevQ);
        ref.variant.avgCost = ref.variant.stock > 1e-8 ? Math.max(0, prevV) / ref.variant.stock : 0;
        ref.product.stock = productStock(ref.product);
        ref.product.avgCost = productAvgCost(ref.product);
      } else {
        const prevQ = num(ref.product.stock) - q;
        const prevV = num(ref.product.stock) * num(ref.product.avgCost) - landed;
        ref.product.stock = Math.max(0, prevQ);
        ref.product.avgCost = ref.product.stock > 1e-8 ? Math.max(0, prevV) / ref.product.stock : 0;
      }
    }
    touched.forEach((pid) => {
      const p = working.get(pid)!;
      batch.update(doc(db, 'products', pid), {
        stock: p.stock,
        avgCost: p.avgCost,
        variants: p.variants,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'catalogProducts', pid), {
        sellingPrice: sellingPriceForProduct(p),
        inStock: p.stock > 0,
        updatedAt: serverTimestamp(),
      });
    });
    movements
      .filter((m) => m.type === 'purchase' && m.ref === pur.invoice)
      .forEach((m) => batch.delete(doc(db, 'movements', m.id)));
    batch.delete(doc(db, 'purchases', pur.id));
    await batch.commit();
    await logAudit('Delete purchase invoice', pur.invoice);
  };

  const createSale: AppContextValue['createSale'] = async (input) => {
    const uid = requireUid();
    if (!input.items.length) throw new Error(T('কমপক্ষে একটি পণ্য যোগ করুন', 'Add at least one product'));

    const working = new Map<string, Product>();
    products.forEach((p) =>
      working.set(p.id, { ...p, variants: (p.variants || []).map((v) => ({ ...v })) })
    );

    const reqByVid: Record<string, number> = {};
    for (const it of input.items) {
      reqByVid[it.variantId] = (reqByVid[it.variantId] || 0) + Math.floor(num(it.qty));
    }
    for (const [vid, reqQty] of Object.entries(reqByVid)) {
      const ref = findVariantRef([...working.values()], vid);
      const avail = ref ? (ref.variant ? num(ref.variant.stock) : num(ref.product.stock)) : 0;
      if (!reqQty || reqQty > avail) throw new Error(T('পর্যাপ্ত স্টক নেই', 'Insufficient stock'));
    }

    const grossSum = input.items.reduce((a, it) => a + Math.floor(num(it.qty)) * num(it.price), 0);
    const itemDiscSum = input.items.reduce((a, it) => a + num(it.discount), 0);
    const afterItem = Math.max(0, grossSum - itemDiscSum);
    const overallDiscount = num(input.overallDiscount);
    if (overallDiscount > afterItem) {
      throw new Error(T('ডিসকাউন্ট মোট মূল্যের চেয়ে বেশি হতে পারে না', 'Discount cannot exceed total value'));
    }

    const batch = writeBatch(db);
    const touched = new Set<string>();
    const savedLines: SaleLine[] = [];
    let totalQty = 0;
    let totalCogs = 0;
    const invoice = `SAL-${Date.now().toString().slice(-8)}`;

    for (const it of input.items) {
      const ref = findVariantRef([...working.values()], it.variantId)!;
      touched.add(ref.product.id);
      const q = Math.floor(num(it.qty));
      const unitCost = ref.variant ? num(ref.variant.avgCost) : num(ref.product.avgCost);
      if (ref.variant) {
        ref.variant.stock = num(ref.variant.stock) - q;
        ref.product.stock = productStock(ref.product);
      } else {
        ref.product.stock = num(ref.product.stock) - q;
      }
      totalQty += q;
      totalCogs += q * unitCost;
      savedLines.push({
        variantId: it.variantId,
        productName: it.productName,
        variantName: it.variantName,
        category: it.category || '',
        qty: q,
        price: num(it.price),
        discount: num(it.discount),
        unitCostSnapshot: unitCost,
        returned: 0,
      });
      batch.set(doc(db, 'movements', makeId('mov')), {
        type: 'sale',
        variantId: it.variantId,
        qty: -q,
        date: input.date || today(),
        ref: invoice,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    }

    touched.forEach((pid) => {
      const p = working.get(pid)!;
      batch.update(doc(db, 'products', pid), {
        stock: p.stock,
        variants: p.variants,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'catalogProducts', pid), {
        inStock: p.stock > 0,
        updatedAt: serverTimestamp(),
      });
    });

    const net = Math.max(0, grossSum - itemDiscSum - overallDiscount);
    const first = savedLines[0];
    const saleId = makeId('sal');
    batch.set(doc(db, 'sales', saleId), {
      invoice,
      date: input.date || today(),
      customer: (input.customer || '').trim().slice(0, 160),
      variantId: first.variantId,
      productName: savedLines.length > 1 ? `${first.productName} (+${savedLines.length - 1})` : first.productName,
      variantName: savedLines.length > 1 ? '—' : first.variantName,
      lines: savedLines,
      qty: totalQty,
      price: savedLines.length === 1 ? first.price : totalQty ? grossSum / totalQty : 0,
      discount: itemDiscSum + overallDiscount,
      itemDiscountTotal: itemDiscSum,
      overallDiscount,
      net,
      cogs: totalCogs,
      unitCostSnapshot: totalQty ? totalCogs / totalQty : 0,
      returned: 0,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      await logAudit('New sale', invoice, `${savedLines.length} items, ৳${net.toFixed(2)}`);
      return invoice;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `sales/${saleId}`);
      throw err;
    }
  };

  const deleteSale: AppContextValue['deleteSale'] = async (sale) => {
    if (!isOwner) throw new Error(T('শুধু Admin ডিলিট করতে পারবেন', 'Only Admin can delete'));
    const returnedQty = sale.lines.reduce((a, l) => a + num(l.returned), 0) || num(sale.returned);
    if (returnedQty > 0) {
      throw new Error(T('এই বিক্রয়ের রিটার্ন রেকর্ড আছে, তাই সরাসরি ডিলিট করা যাবে না', 'Cannot delete directly because returns exist'));
    }
    const batch = writeBatch(db);
    const working = new Map<string, Product>();
    products.forEach((p) =>
      working.set(p.id, { ...p, variants: (p.variants || []).map((v) => ({ ...v })) })
    );
    const touched = new Set<string>();
    sale.lines.forEach((l) => {
      const ref = findVariantRef([...working.values()], l.variantId);
      if (!ref) return;
      touched.add(ref.product.id);
      if (ref.variant) {
        ref.variant.stock = num(ref.variant.stock) + num(l.qty);
        ref.product.stock = productStock(ref.product);
      } else {
        ref.product.stock = num(ref.product.stock) + num(l.qty);
      }
    });
    touched.forEach((pid) => {
      const p = working.get(pid)!;
      batch.update(doc(db, 'products', pid), {
        stock: p.stock,
        variants: p.variants,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'catalogProducts', pid), {
        inStock: p.stock > 0,
        updatedAt: serverTimestamp(),
      });
    });
    movements
      .filter((m) => m.type === 'sale' && m.ref === sale.invoice)
      .forEach((m) => batch.delete(doc(db, 'movements', m.id)));
    batch.delete(doc(db, 'sales', sale.id));
    await batch.commit();
    await logAudit('Delete sale invoice', sale.invoice);
  };

  const createReturn: AppContextValue['createReturn'] = async (input) => {
    const uid = requireUid();
    const q = Math.floor(num(input.qty));
    if (!q) throw new Error(T('সঠিক পরিমাণ লিখুন', 'Invalid quantity'));
    const batch = writeBatch(db);

    if (input.type === 'sale') {
      const sale = sales.find((x) => x.id === input.saleId);
      if (!sale || q > sale.qty - num(sale.returned)) {
        throw new Error(T('রিটার্ন পরিমাণ বাকি বিক্রয়ের বেশি', 'Return exceeds remaining sold quantity'));
      }
      const ref = findVariantRef(products, sale.variantId);
      const cost = q * num(sale.unitCostSnapshot);
      const amount = q * (sale.qty ? num(sale.net) / sale.qty : 0);

      batch.update(doc(db, 'sales', sale.id), {
        returned: num(sale.returned) + q,
        updatedAt: serverTimestamp(),
      });
      if (input.restock && ref) {
        if (ref.variant) {
          const nextVars = ref.product.variants.map((v) =>
            v.id === ref.variant!.id ? { ...v, stock: num(v.stock) + q } : v
          );
          const totalStock = nextVars.reduce((a, v) => a + num(v.stock), 0);
          batch.update(doc(db, 'products', ref.product.id), { stock: totalStock, variants: nextVars, updatedAt: serverTimestamp() });
          batch.update(doc(db, 'catalogProducts', ref.product.id), { inStock: totalStock > 0, updatedAt: serverTimestamp() });
        } else {
          const nextStock = num(ref.product.stock) + q;
          batch.update(doc(db, 'products', ref.product.id), { stock: nextStock, updatedAt: serverTimestamp() });
          batch.update(doc(db, 'catalogProducts', ref.product.id), { inStock: nextStock > 0, updatedAt: serverTimestamp() });
        }
      }
      const retId = makeId('ret');
      batch.set(doc(db, 'returns', retId), {
        ref: `RET-${Date.now().toString().slice(-7)}`,
        type: 'sale',
        saleId: sale.id,
        purchaseId: '',
        supplierId: '',
        date: input.date || today(),
        variantId: sale.variantId,
        productName: sale.productName,
        qty: q,
        cost,
        amount,
        restock: input.restock,
        reason: (input.reason || '').slice(0, 300),
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'movements', makeId('mov')), {
        type: 'sale-return',
        variantId: sale.variantId,
        qty: input.restock ? q : 0,
        date: input.date || today(),
        ref: sale.invoice,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await logAudit('Sales return', sale.invoice, `Qty: ${q}`);
    } else {
      const pur = purchases.find((x) => x.id === input.purchaseId);
      const lineIdx = input.purchaseLineIndex ?? 0;
      const line = pur?.lines[lineIdx];
      if (!pur || !line || q > line.qty - num(line.returned)) {
        throw new Error(T('রিটার্ন পরিমাণ ক্রয় লাইনের বাকি পরিমাণের বেশি', 'Return exceeds remaining purchase quantity'));
      }
      const ref = findVariantRef(products, line.variantId);
      if (!ref) throw new Error(T('পণ্য পাওয়া যায়নি', 'Product not found'));
      const curStock = ref.variant ? num(ref.variant.stock) : num(ref.product.stock);
      if (q > curStock) throw new Error(T('পর্যাপ্ত স্টক নেই', 'Not enough current stock for this return'));

      const nextLines = pur.lines.map((l, i) => (i === lineIdx ? { ...l, returned: num(l.returned) + q } : l));
      batch.update(doc(db, 'purchases', pur.id), { lines: nextLines, updatedAt: serverTimestamp() });

      if (ref.variant) {
        const nextVars = ref.product.variants.map((v) =>
          v.id === ref.variant!.id ? { ...v, stock: num(v.stock) - q } : v
        );
        const totalStock = nextVars.reduce((a, v) => a + num(v.stock), 0);
        batch.update(doc(db, 'products', ref.product.id), { stock: totalStock, variants: nextVars, updatedAt: serverTimestamp() });
        batch.update(doc(db, 'catalogProducts', ref.product.id), { inStock: totalStock > 0, updatedAt: serverTimestamp() });
      } else {
        const nextStock = num(ref.product.stock) - q;
        batch.update(doc(db, 'products', ref.product.id), { stock: nextStock, updatedAt: serverTimestamp() });
        batch.update(doc(db, 'catalogProducts', ref.product.id), { inStock: nextStock > 0, updatedAt: serverTimestamp() });
      }
      const amount = q * num(line.unitLanded);
      batch.set(doc(db, 'returns', makeId('ret')), {
        ref: `PRT-${Date.now().toString().slice(-7)}`,
        type: 'purchase',
        saleId: '',
        purchaseId: pur.id,
        supplierId: pur.supplierId,
        date: input.date || today(),
        variantId: line.variantId,
        productName: line.productName,
        qty: q,
        cost: amount,
        amount,
        restock: false,
        reason: (input.reason || '').slice(0, 300),
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'movements', makeId('mov')), {
        type: 'purchase-return',
        variantId: line.variantId,
        qty: -q,
        date: input.date || today(),
        ref: pur.invoice,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await logAudit('Purchase return', pur.invoice, `Qty: ${q}`);
    }
  };

  const addExpense: AppContextValue['addExpense'] = async (input) => {
    const uid = requireUid();
    const amount = num(input.amount);
    if (!amount) throw new Error(T('পরিমাণ শূন্যের বেশি হতে হবে', 'Amount must be greater than zero'));
    const id = makeId('exp');
    try {
      await setDoc(doc(db, 'expenses', id), {
        date: input.date || today(),
        category: input.category.trim().slice(0, 120),
        amount,
        note: (input.note || '').trim().slice(0, 300),
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
      await logAudit('Add expense', input.category.trim(), `৳${amount}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `expenses/${id}`);
    }
  };

  const deleteExpense: AppContextValue['deleteExpense'] = async (id) => {
    if (!isOwner) throw new Error(T('শুধু Admin ডিলিট করতে পারবেন', 'Only Admin can delete'));
    try {
      await deleteDoc(doc(db, 'expenses', id));
      await logAudit('Delete expense', id);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `expenses/${id}`);
    }
  };

  const saveUserAccess: AppContextValue['saveUserAccess'] = async (input) => {
    if (!isOwner) throw new Error(T('শুধু Owner পারমিশন পরিবর্তন করতে পারবেন', 'Only Owner can manage users & permissions'));
    const uid = requireUid();
    const name = input.name.trim().slice(0, 120);
    const email = input.email.trim().toLowerCase().slice(0, 180);
    if (!name || !email) throw new Error(T('নাম ও ইমেইল আবশ্যক', 'Name and email are required'));
    const permissions = input.role === 'Owner' ? ['*'] : [...new Set(input.permissions)].slice(0, 12);

    try {
      if (input.existing && input.existing.source === 'user') {
        await updateDoc(doc(db, 'users', input.existing.id), {
          name,
          role: input.role,
          active: input.active,
          permissions,
          updatedAt: serverTimestamp(),
        });
      } else {
        // Also check if an active /users doc already exists for this email
        const match = rawUsers.find((u) => u.email.toLowerCase() === email);
        if (match) {
          await updateDoc(doc(db, 'users', match.id), {
            name,
            role: input.role,
            active: input.active,
            permissions,
            updatedAt: serverTimestamp(),
          });
        } else {
          const invId = emailDocId(email);
          const invRef = doc(db, 'invites', invId);
          const invSnap = await getDoc(invRef);
          if (invSnap.exists()) {
            await updateDoc(invRef, {
              name,
              role: input.role,
              active: input.active,
              permissions,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(invRef, {
              email,
              name,
              role: input.role,
              active: input.active,
              permissions,
              createdBy: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
      await logAudit('Update user role', email, `${input.role} (${input.active ? 'Active' : 'Disabled'})`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'users/invites');
    }
  };

  const deleteUserAccess: AppContextValue['deleteUserAccess'] = async (u) => {
    if (!isOwner) throw new Error(T('শুধু Owner ইউজার ডিলিট করতে পারবেন', 'Only Owner can delete users'));
    if (OWNER_EMAILS.includes(u.email.toLowerCase())) {
      throw new Error(T('Owner অ্যাকাউন্ট ডিলিট করা যাবে না', 'Owner account cannot be deleted'));
    }
    try {
      if (u.source === 'user') {
        await deleteDoc(doc(db, 'users', u.id));
      } else {
        await deleteDoc(doc(db, 'invites', u.id));
      }
      await logAudit('Delete user', u.email, u.name);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, u.source === 'user' ? `users/${u.id}` : `invites/${u.id}`);
    }
  };

  const saveCustomerDue: AppContextValue['saveCustomerDue'] = async (input) => {
    const uid = requireUid();
    const customer = input.customer.trim();
    if (!customer) throw new Error(T('কাস্টমারের নাম দিন', 'Customer name is required'));
    const totalAmount = num(input.totalAmount);
    const paidAmount = Math.min(totalAmount, num(input.paidAmount));
    const status: 'due' | 'settled' = paidAmount >= totalAmount ? 'settled' : 'due';
    const id = input.id || makeId('due');
    try {
      if (input.id) {
        await updateDoc(doc(db, 'customerDues', id), {
          customer: customer.slice(0, 160),
          phone: input.phone.trim().slice(0, 60),
          date: (input.date || today()).slice(0, 20),
          totalAmount,
          paidAmount,
          note: input.note.trim().slice(0, 300),
          status,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'customerDues', id), {
          customer: customer.slice(0, 160),
          phone: input.phone.trim().slice(0, 60),
          date: (input.date || today()).slice(0, 20),
          totalAmount,
          paidAmount,
          note: input.note.trim().slice(0, 300),
          status,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await logAudit(input.id ? 'Update customer due' : 'Add customer due', customer, `৳${totalAmount - paidAmount} due`);
    } catch (err) {
      handleFirestoreError(err, input.id ? OperationType.UPDATE : OperationType.CREATE, `customerDues/${id}`);
    }
  };

  const collectCustomerDue: AppContextValue['collectCustomerDue'] = async (due, amount) => {
    requireUid();
    const pay = num(amount);
    const remaining = Math.max(0, num(due.totalAmount) - num(due.paidAmount));
    if (pay <= 0) throw new Error(T('সঠিক পরিমাণ লিখুন', 'Enter a valid amount'));
    if (pay > remaining + 0.01) {
      throw new Error(T('বাকির চেয়ে বেশি টাকা নেওয়া যাবে না', 'Payment cannot exceed remaining due'));
    }
    const nextPaid = Math.min(num(due.totalAmount), Number((num(due.paidAmount) + pay).toFixed(2)));
    const status: 'due' | 'settled' = nextPaid >= num(due.totalAmount) ? 'settled' : 'due';
    try {
      await updateDoc(doc(db, 'customerDues', due.id), {
        paidAmount: nextPaid,
        status,
        updatedAt: serverTimestamp(),
      });
      await logAudit('Collect customer due', due.customer, `Collected ৳${pay}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `customerDues/${due.id}`);
    }
  };

  const deleteCustomerDue: AppContextValue['deleteCustomerDue'] = async (id) => {
    if (!isOwner) throw new Error(T('শুধু Owner ডিলিট করতে পারবেন', 'Only Owner can delete due records'));
    try {
      await deleteDoc(doc(db, 'customerDues', id));
      await logAudit('Delete customer due', id);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `customerDues/${id}`);
    }
  };

  const saveInitialCapital: AppContextValue['saveInitialCapital'] = async (amount) => {
    if (!isOwner) throw new Error(T('শুধু Owner শুরুর পুঁজি পরিবর্তন করতে পারবেন', 'Only Owner can update opening capital'));
    const nextCap = num(amount);
    try {
      await setDoc(
        doc(db, 'settings', 'main'),
        {
          business: settings.business || 'ILMAYA — FASHION',
          currency: settings.currency || 'BDT',
          initialCapital: nextCap,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setSettings((prev) => ({ ...prev, initialCapital: nextCap }));
      await logAudit('Update opening capital', `৳${nextCap}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/main');
    }
  };

  // Idempotent import of the verified June–December business summary
  const importJuneSummary: AppContextValue['importJuneSummary'] = async () => {
    const uid = requireUid();
    const existingCheck = await getDoc(doc(db, 'suppliers', 'sup_shafiq_cloth'));
    if (existingCheck.exists()) {
      throw new Error(T('জুন মাসের হিসাব ইতিমধ্যেই যোগ করা আছে।', 'June summary has already been imported.'));
    }
    const batch = writeBatch(db);

    const supDefs = [
      { id: 'sup_shafiq_cloth', name: 'শফিক ক্লথ', phone: '', address: '', openingDue: 0 },
      { id: 'sup_top_collection', name: 'টপ কালেকশন', phone: '', address: '', openingDue: 0 },
      { id: 'sup_jannat_fashion', name: 'জান্নাত পেশন', phone: '', address: '', openingDue: 0 },
    ];
    for (const s of supDefs) {
      batch.set(doc(db, 'suppliers', s.id), {
        name: s.name,
        phone: s.phone,
        address: s.address,
        openingDue: s.openingDue,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const prodDefs = [
      {
        id: 'prd_jun_shafiq_1',
        name: 'শফিক ক্লথ (চালান ১)',
        code: 'JUN-01',
        category: 'June Summary',
        stock: 0,
        avgCost: 509.38,
        minStock: 0,
        active: false,
        totalBuy: 8150,
        buyQty: 16,
        soldQty: 16,
        saleNet: 10710,
        cogs: 8150,
        supplierId: 'sup_shafiq_cloth',
        supplierName: 'শফিক ক্লথ',
        purId: 'pur_jun_01',
        invoice: 'PUR-JUN-01',
        saleId: 'sal_jun_01',
        saleInvoice: 'SAL-JUN-01',
        date: '2026-06-01',
      },
      {
        id: 'prd_jun_shafiq_2',
        name: 'শফিক ক্লথ (চালান ২)',
        code: 'JUN-02',
        category: 'June Summary',
        stock: 1,
        avgCost: 515,
        minStock: 1,
        active: true,
        totalBuy: 5150,
        buyQty: 10,
        soldQty: 9,
        saleNet: 6091,
        cogs: 4635,
        supplierId: 'sup_shafiq_cloth',
        supplierName: 'শফিক ক্লথ',
        purId: 'pur_jun_02',
        invoice: 'PUR-JUN-02',
        saleId: 'sal_jun_02',
        saleInvoice: 'SAL-JUN-02',
        date: '2026-06-15',
      },
      {
        id: 'prd_jun_top_3',
        name: 'টপ কালেকশন (চালান ৩)',
        code: 'JUN-03',
        category: 'June Summary',
        stock: 0,
        avgCost: 450,
        minStock: 0,
        active: false,
        totalBuy: 2700,
        buyQty: 6,
        soldQty: 6,
        saleNet: 3549,
        cogs: 2700,
        supplierId: 'sup_top_collection',
        supplierName: 'টপ কালেকশন',
        purId: 'pur_jun_03',
        invoice: 'PUR-JUN-03',
        saleId: 'sal_jun_03',
        saleInvoice: 'SAL-JUN-03',
        date: '2026-07-01',
      },
      {
        id: 'prd_jun_jannat_4',
        name: 'জান্নাত পেশন (চালান ৪)',
        code: 'JUN-04',
        category: 'June Summary',
        stock: 4,
        avgCost: Number((5650 / 12).toFixed(4)),
        minStock: 1,
        active: true,
        totalBuy: 5650,
        buyQty: 12,
        soldQty: 8,
        saleNet: 4950,
        cogs: Number(((8 * 5650) / 12).toFixed(2)),
        supplierId: 'sup_jannat_fashion',
        supplierName: 'জান্নাত পেশন',
        purId: 'pur_jun_04',
        invoice: 'PUR-JUN-04',
        saleId: 'sal_jun_04',
        saleInvoice: 'SAL-JUN-04',
        date: '2026-07-15',
      },
    ];

    for (const p of prodDefs) {
      batch.set(doc(db, 'products', p.id), {
        name: p.name,
        code: p.code,
        category: p.category,
        stock: p.stock,
        avgCost: p.avgCost,
        minStock: p.minStock,
        active: p.active,
        images: [],
        variants: [],
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(
        doc(db, 'catalogProducts', p.id),
        buildCatalogPayload({
          name: p.name,
          category: p.category,
          stock: p.stock,
          avgCost: p.avgCost,
          active: p.active,
          images: [],
          variants: [],
          createdBy: uid,
        })
      );
      batch.set(doc(db, 'purchases', p.purId), {
        invoice: p.invoice,
        date: p.date,
        supplierId: p.supplierId,
        supplierName: p.supplierName,
        lines: [
          {
            variantId: `prod:${p.id}`,
            productName: p.name,
            variantName: 'লট সামারি',
            qty: p.buyQty,
            unitCost: p.avgCost,
            landed: p.totalBuy,
            unitLanded: p.avgCost,
            returned: 0,
          },
        ],
        subtotal: p.totalBuy,
        extra: 0,
        discount: 0,
        total: p.totalBuy,
        paid: p.totalBuy,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const avgSalePrice = suggestedSellingPrice(p.avgCost);
      const unitCost = Number((p.cogs / p.soldQty).toFixed(2));
      batch.set(doc(db, 'sales', p.saleId), {
        invoice: p.saleInvoice,
        date: p.date,
        customer: 'সামারি বিক্রি (জুন–ডিসেম্বর)',
        variantId: `prod:${p.id}`,
        productName: p.name,
        variantName: 'লট সামারি',
        lines: [
          {
            variantId: `prod:${p.id}`,
            productName: p.name,
            variantName: 'লট সামারি',
            category: p.category,
            qty: p.soldQty,
            price: avgSalePrice,
            discount: 0,
            unitCostSnapshot: unitCost,
            returned: 0,
          },
        ],
        qty: p.soldQty,
        price: avgSalePrice,
        discount: 0,
        itemDiscountTotal: 0,
        overallDiscount: 0,
        net: p.saleNet,
        cogs: p.cogs,
        unitCostSnapshot: unitCost,
        returned: 0,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'movements', `mov_pur_${p.purId}`), {
        type: 'purchase',
        variantId: `prod:${p.id}`,
        qty: p.buyQty,
        date: p.date,
        ref: p.invoice,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'movements', `mov_sal_${p.saleId}`), {
        type: 'sale',
        variantId: `prod:${p.id}`,
        qty: -p.soldQty,
        date: p.date,
        ref: p.saleInvoice,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    }

    const dueDefs: Array<{
      id: string;
      customer: string;
      totalAmount: number;
      paidAmount: number;
      note: string;
      status: 'due' | 'settled';
    }> = [
      { id: 'due_kabir', customer: 'কবির', totalAmount: 1800, paidAmount: 0, note: 'জুন সামারি বাকি', status: 'due' },
      { id: 'due_amma', customer: 'আম্মা', totalAmount: 6000, paidAmount: 0, note: 'জুন সামারি বাকি', status: 'due' },
      { id: 'due_shashuri', customer: 'শাশুড়ী (ঝিগলি)', totalAmount: 1200, paidAmount: 0, note: 'জুন সামারি বাকি', status: 'due' },
      { id: 'due_munna', customer: 'মুন্না', totalAmount: 1900, paidAmount: 0, note: 'জুন সামারি বাকি', status: 'due' },
    ];
    for (const d of dueDefs) {
      batch.set(doc(db, 'customerDues', d.id), {
        customer: d.customer,
        phone: '',
        date: '2026-06-01',
        totalAmount: d.totalAmount,
        paidAmount: d.paidAmount,
        note: d.note,
        status: d.status,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'june_summary_import');
    }

    let capitalSaved = false;
    if (isOwner) {
      try {
        await setDoc(
          doc(db, 'settings', 'main'),
          {
            business: settings.business || 'ILMAYA — FASHION',
            currency: settings.currency || 'BDT',
            initialCapital: 8150,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        setSettings((prev) => ({ ...prev, initialCapital: 8150 }));
        capitalSaved = true;
      } catch {
        // non-blocking
      }
    }

    await logAudit('Import June summary', '৳8,150 capital', '4 lots, 3 suppliers, ৳10,900 dues');
    return { capitalSaved };
  };

  const saveLoan: AppContextValue['saveLoan'] = async (input) => {
    const uid = requireUid();
    const lender = input.lender.trim();
    if (!lender) throw new Error(T('নাম দিন', 'Name is required'));
    const totalAmount = num(input.totalAmount);
    const paidAmount = Math.min(totalAmount, num(input.paidAmount));
    const direction: 'taken' | 'given' = input.direction === 'given' ? 'given' : 'taken';
    const status: 'active' | 'settled' = paidAmount >= totalAmount ? 'settled' : 'active';
    const id = input.id || makeId('loan');
    try {
      if (input.id) {
        await updateDoc(doc(db, 'loans', id), {
          lender: lender.slice(0, 160),
          phone: input.phone.trim().slice(0, 60),
          date: (input.date || today()).slice(0, 20),
          totalAmount,
          paidAmount,
          note: input.note.trim().slice(0, 300),
          direction,
          status,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'loans', id), {
          lender: lender.slice(0, 160),
          phone: input.phone.trim().slice(0, 60),
          date: (input.date || today()).slice(0, 20),
          totalAmount,
          paidAmount,
          note: input.note.trim().slice(0, 300),
          direction,
          status,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await logAudit(input.id ? 'Update loan' : direction === 'given' ? 'Give loan' : 'Take loan', lender, `৳${totalAmount - paidAmount} remaining`);
    } catch (err) {
      handleFirestoreError(err, input.id ? OperationType.UPDATE : OperationType.CREATE, `loans/${id}`);
    }
  };

  const repayLoan: AppContextValue['repayLoan'] = async (loan, amount) => {
    requireUid();
    const pay = num(amount);
    const remaining = Math.max(0, num(loan.totalAmount) - num(loan.paidAmount));
    if (pay <= 0) throw new Error(T('সঠিক পরিমাণ লিখুন', 'Enter a valid amount'));
    if (pay > remaining + 0.01) {
      throw new Error(T('বাকি ঋণের চেয়ে বেশি টাকা পরিশোধ করা যাবে না', 'Repayment cannot exceed remaining balance'));
    }
    const nextPaid = Math.min(num(loan.totalAmount), Number((num(loan.paidAmount) + pay).toFixed(2)));
    const status: 'active' | 'settled' = nextPaid >= num(loan.totalAmount) ? 'settled' : 'active';
    try {
      await updateDoc(doc(db, 'loans', loan.id), {
        paidAmount: nextPaid,
        status,
        updatedAt: serverTimestamp(),
      });
      await logAudit('Repay loan', loan.lender, `Repaid ৳${pay}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `loans/${loan.id}`);
    }
  };

  const deleteLoan: AppContextValue['deleteLoan'] = async (id) => {
    if (!isOwner) throw new Error(T('শুধু Owner ঋণের রেকর্ড ডিলিট করতে পারবেন', 'Only Owner can delete loan records'));
    try {
      await deleteDoc(doc(db, 'loans', id));
      await logAudit('Delete loan', id);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `loans/${id}`);
    }
  };

  const exportSnapshot = useCallback(
    () => ({
      products,
      suppliers,
      purchases,
      supplierPayments,
      sales,
      returns,
      expenses,
      movements,
      customerDues,
      loans,
      settings,
    }),
    [products, suppliers, purchases, supplierPayments, sales, returns, expenses, movements, customerDues, loans, settings]
  );

  const restoreBackup: AppContextValue['restoreBackup'] = async (data) => {
    if (!isOwner) throw new Error(T('শুধু Owner ব্যাকআপ রিস্টোর করতে পারবেন', 'Only Owner can restore backup'));
    const uid = requireUid();
    const prods = Array.isArray(data.products) ? (data.products as Product[]) : [];
    const sups = Array.isArray(data.suppliers) ? (data.suppliers as Supplier[]) : [];
    const purs = Array.isArray(data.purchases) ? (data.purchases as Purchase[]) : [];
    const pays = Array.isArray(data.supplierPayments) ? (data.supplierPayments as SupplierPayment[]) : [];
    const sls = Array.isArray(data.sales) ? (data.sales as Sale[]) : [];
    const rets = Array.isArray(data.returns) ? (data.returns as ReturnRecord[]) : [];
    const exps = Array.isArray(data.expenses) ? (data.expenses as Expense[]) : [];
    const dues = Array.isArray(data.customerDues) ? (data.customerDues as CustomerDue[]) : [];
    const lns = Array.isArray(data.loans) ? (data.loans as Loan[]) : [];

    const batch = writeBatch(db);
    prods.slice(0, 100).forEach((p) => {
      const id = p.id || makeId('prd');
      batch.set(doc(db, 'products', id), {
        name: String(p.name || 'Product').slice(0, 200),
        code: String(p.code || '').slice(0, 80),
        category: String(p.category || '').slice(0, 120),
        stock: num(p.stock),
        avgCost: num(p.avgCost),
        sellingPrice: num(p.sellingPrice),
        minStock: num(p.minStock ?? 2),
        active: p.active !== false,
        images: Array.isArray(p.images) ? p.images.slice(0, 4) : [],
        variants: Array.isArray(p.variants) ? p.variants.slice(0, 50) : [],
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(
        doc(db, 'catalogProducts', id),
        buildCatalogPayload({
          name: String(p.name || 'Product'),
          category: String(p.category || ''),
          stock: num(p.stock),
          avgCost: num(p.avgCost),
          sellingPrice: num(p.sellingPrice),
          active: p.active !== false,
          images: Array.isArray(p.images) ? p.images.slice(0, 4) : [],
          variants: Array.isArray(p.variants) ? p.variants.slice(0, 50) : [],
          createdBy: uid,
        })
      );
    });
    sups.slice(0, 100).forEach((s) => {
      batch.set(doc(db, 'suppliers', s.id || makeId('sup')), {
        name: String(s.name || 'Supplier').slice(0, 160),
        phone: String(s.phone || '').slice(0, 60),
        address: String(s.address || '').slice(0, 300),
        openingDue: num(s.openingDue),
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    purs.slice(0, 100).forEach((p) => {
      batch.set(doc(db, 'purchases', p.id || makeId('pur')), {
        invoice: String(p.invoice || 'PUR'),
        date: String(p.date || today()),
        supplierId: String(p.supplierId || ''),
        supplierName: String(p.supplierName || ''),
        lines: Array.isArray(p.lines) ? p.lines.slice(0, 100) : [],
        subtotal: num(p.subtotal ?? p.total),
        extra: num(p.extra),
        discount: num(p.discount),
        total: num(p.total),
        paid: num(p.paid),
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    pays.slice(0, 100).forEach((p) => {
      batch.set(doc(db, 'supplierPayments', p.id || makeId('pay')), {
        supplierId: String(p.supplierId || ''),
        date: String(p.date || today()),
        amount: Math.max(0.01, num(p.amount)),
        method: String(p.method || 'Cash'),
        ref: String(p.ref || ''),
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    });
    sls.slice(0, 100).forEach((s) => {
      batch.set(doc(db, 'sales', s.id || makeId('sal')), {
        invoice: String(s.invoice || 'SAL'),
        date: String(s.date || today()),
        customer: String(s.customer || ''),
        variantId: String(s.variantId || ''),
        productName: String(s.productName || ''),
        variantName: String(s.variantName || ''),
        lines: Array.isArray(s.lines) ? s.lines.slice(0, 100) : [],
        qty: num(s.qty),
        price: num(s.price),
        discount: num(s.discount),
        itemDiscountTotal: num(s.itemDiscountTotal),
        overallDiscount: num(s.overallDiscount),
        net: num(s.net),
        cogs: num(s.cogs),
        unitCostSnapshot: num(s.unitCostSnapshot),
        returned: num(s.returned),
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    rets.slice(0, 100).forEach((r) => {
      batch.set(doc(db, 'returns', r.id || makeId('ret')), {
        ref: String(r.ref || 'RET'),
        type: r.type === 'purchase' ? 'purchase' : 'sale',
        saleId: String(r.saleId || ''),
        purchaseId: String(r.purchaseId || ''),
        supplierId: String(r.supplierId || ''),
        date: String(r.date || today()),
        variantId: String(r.variantId || ''),
        productName: String(r.productName || ''),
        qty: Math.max(1, num(r.qty)),
        cost: num(r.cost),
        amount: num(r.amount),
        restock: Boolean(r.restock),
        reason: String(r.reason || ''),
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    });
    exps.slice(0, 100).forEach((e) => {
      batch.set(doc(db, 'expenses', e.id || makeId('exp')), {
        date: String(e.date || today()),
        category: String(e.category || 'General'),
        amount: Math.max(0.01, num(e.amount)),
        note: String(e.note || ''),
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    });
    dues.slice(0, 100).forEach((d) => {
      const totalAmt = num(d.totalAmount);
      const paidAmt = Math.min(totalAmt, num(d.paidAmount));
      batch.set(doc(db, 'customerDues', d.id || makeId('due')), {
        customer: String(d.customer || 'Customer').slice(0, 160),
        phone: String(d.phone || '').slice(0, 60),
        date: String(d.date || today()).slice(0, 20),
        totalAmount: totalAmt,
        paidAmount: paidAmt,
        note: String(d.note || '').slice(0, 300),
        status: paidAmt >= totalAmt ? 'settled' : 'due',
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    lns.slice(0, 100).forEach((l) => {
      const totalAmt = num(l.totalAmount);
      const paidAmt = Math.min(totalAmt, num(l.paidAmount));
      batch.set(doc(db, 'loans', l.id || makeId('loan')), {
        lender: String(l.lender || 'Lender').slice(0, 160),
        phone: String(l.phone || '').slice(0, 60),
        date: String(l.date || today()).slice(0, 20),
        totalAmount: totalAmt,
        paidAmount: paidAmt,
        note: String(l.note || '').slice(0, 300),
        direction: l.direction === 'given' ? 'given' : 'taken',
        status: paidAmt >= totalAmt ? 'settled' : 'active',
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
    await logAudit('Restore backup', `${prods.length} products`);
  };

  const resetAllData: AppContextValue['resetAllData'] = async () => {
    if (!isOwner) throw new Error(T('শুধু Owner ডেটা রিসেট করতে পারবেন', 'Only Owner can reset data'));
    const cols = ['products', 'catalogProducts', 'suppliers', 'purchases', 'supplierPayments', 'sales', 'returns', 'expenses', 'movements', 'customerDues', 'loans'];
    const batch = writeBatch(db);
    for (const c of cols) {
      const snap = await getDocs(query(collection(db, c), limit(300)));
      snap.forEach((d) => batch.delete(d.ref));
    }
    await batch.commit();
    await logAudit('Reset business data', 'All inventory records cleared');
  };

  return (
    <AppContext.Provider
      value={{
        lang,
        toggleLang,
        T,
        toast,
        authReady,
        firebaseUser,
        currentProfile: ownUserDoc,
        isOwner,
        allowedModules,
        hasPerm,
        signInWithGoogle,
        signOut,
        catalogProducts,
        products,
        suppliers,
        purchases,
        supplierPayments,
        sales,
        returns,
        expenses,
        movements,
        customerDues,
        loans,
        auditLogs,
        usersList,
        settings,
        saveProduct,
        deleteOrDeactivateProduct,
        adjustStock,
        saveSupplier,
        addSupplierPayment,
        createPurchase,
        updatePurchase,
        deletePurchase,
        createSale,
        deleteSale,
        createReturn,
        addExpense,
        deleteExpense,
        saveUserAccess,
        deleteUserAccess,
        saveCustomerDue,
        collectCustomerDue,
        deleteCustomerDue,
        saveLoan,
        repayLoan,
        deleteLoan,
        saveInitialCapital,
        importJuneSummary,
        restoreBackup,
        resetAllData,
        exportSnapshot,
      }}
    >
      {children}
      {toastState ? <div className="toast" role="status">{toastState.message}</div> : null}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
