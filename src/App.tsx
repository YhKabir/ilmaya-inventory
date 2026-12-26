import React, { useEffect, useState } from 'react';
import {
  LayoutGrid,
  Diamond,
  Plus,
  Users,
  TrendingUp,
  Undo2,
  Minus,
  BarChart3,
  ShieldCheck,
  Settings,
  Menu,
  UserRound,
  HandCoins,
  HeartHandshake,
} from 'lucide-react';
import { AppProvider, useApp } from './AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DashboardPage } from './pages/DashboardPage';
import { ProductsPage } from './pages/ProductsPage';
import { PurchasesPage, PurchaseModal } from './pages/PurchasesPage';
import { SuppliersPage } from './pages/SuppliersPage';
import { SalesPage, SaleModal } from './pages/SalesPage';
import { ReturnsPage } from './pages/ReturnsPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { ReportsPage } from './pages/ReportsPage';
import { UsersPage } from './pages/UsersPage';
import { SettingsPage } from './pages/SettingsPage';
import { CustomerDuesPage } from './pages/CustomerDuesPage';
import { LoansPage } from './pages/LoansPage';
import { CharityPage } from './pages/CharityPage';
import { PublicCatalogPage } from './pages/PublicCatalogPage';
import { ALL_MODULES, MODULE_LABELS, NAV_LABELS, type ModuleKey } from './types';
import { dateFmt, today } from './utils';

type NavPage = ModuleKey | 'dues' | 'loans' | 'charity';

const NAV_ICONS: Record<ModuleKey, React.ReactNode> = {
  dashboard: <LayoutGrid size={17} />,
  products: <Diamond size={17} />,
  purchases: <Plus size={17} />,
  suppliers: <Users size={17} />,
  sales: <TrendingUp size={17} />,
  returns: <Undo2 size={17} />,
  expenses: <Minus size={17} />,
  reports: <BarChart3 size={17} />,
  users: <ShieldCheck size={17} />,
  settings: <Settings size={17} />,
};

function Shell() {
  const {
    lang,
    toggleLang,
    T,
    authReady,
    firebaseUser,
    currentProfile,
    isOwner,
    allowedModules,
    hasPerm,
    signInWithGoogle,
    signOut,
    toast,
  } = useApp();

  const [page, setPage] = useState<NavPage>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [quickPurchase, setQuickPurchase] = useState(false);
  const [quickSale, setQuickSale] = useState(false);
  const [quickSaleVariantId, setQuickSaleVariantId] = useState<string | undefined>(undefined);
  const [returnSaleId, setReturnSaleId] = useState('');

  const isStaff = Boolean(firebaseUser && allowedModules.length > 0);
  const canDues = hasPerm('sales') || hasPerm('dashboard') || hasPerm('reports');
  const canLoans = hasPerm('purchases') || hasPerm('expenses') || hasPerm('sales') || hasPerm('dashboard') || hasPerm('reports');
  const canCharity = isOwner || currentProfile?.role === 'Manager' || hasPerm('expenses') || hasPerm('reports');

  useEffect(() => {
    if (isStaff && page !== 'dues' && page !== 'loans' && page !== 'charity' && !allowedModules.includes(page)) {
      setPage(allowedModules[0]);
    }
    if (isStaff && page === 'dues' && !canDues) {
      setPage(allowedModules[0]);
    }
    if (isStaff && page === 'loans' && !canLoans) {
      setPage(allowedModules[0]);
    }
    if (isStaff && page === 'charity' && !canCharity) {
      setPage(allowedModules[0]);
    }
  }, [isStaff, allowedModules, page, canDues, canLoans, canCharity]);

  const go = (next: NavPage) => {
    if (next === 'dues') {
      if (!canDues) {
        toast(T('এই মডিউলের পারমিশন আপনার নেই', 'You do not have permission for this module'));
        return;
      }
      setPage('dues');
      setSidebarOpen(false);
      return;
    }
    if (next === 'loans') {
      if (!canLoans) {
        toast(T('এই মডিউলের পারমিশন আপনার নেই', 'You do not have permission for this module'));
        return;
      }
      setPage('loans');
      setSidebarOpen(false);
      return;
    }
    if (next === 'charity') {
      if (!canCharity) {
        toast(T('এই মডিউলের পারমিশন আপনার নেই', 'You do not have permission for this module'));
        return;
      }
      setPage('charity');
      setSidebarOpen(false);
      return;
    }
    if (!hasPerm(next)) {
      toast(T('এই মডিউলের পারমিশন আপনার নেই', 'You do not have permission for this module'));
      return;
    }
    setPage(next);
    setSidebarOpen(false);
  };

  if (!authReady) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fff8f0' }}>
        <div style={{ textAlign: 'center' }}>
          <img src="/assets/ilmaya-favicon.png" alt="ILMAYA" style={{ width: 58, height: 62, objectFit: 'contain', margin: '0 auto 10px' }} />
          <div style={{ fontFamily: 'Georgia, serif', fontSize: 20, fontWeight: 700, color: '#650b2c', letterSpacing: 1 }}>ILMAYA</div>
        </div>
      </div>
    );
  }

  const pageTitle = isStaff
    ? page === 'dues'
      ? T('কাস্টমার ও বাকি', 'Customers & Dues')
      : page === 'loans'
      ? T('ঋণ ও পরিশোধ', 'Loans & Repayments')
      : page === 'charity'
      ? T('দান ও সাদাকাহ', 'Charity & Sadaqah')
      : MODULE_LABELS[page][lang === 'bn' ? 0 : 1]
    : T('পণ্য ক্যাটালগ', 'Product Catalogue');

  const renderPage = () => {
    switch (page) {
      case 'dashboard':
        return (
          <DashboardPage
            onGo={go}
            onOpenPurchase={() => setQuickPurchase(true)}
            onOpenSale={() => {
              setQuickSaleVariantId(undefined);
              setQuickSale(true);
            }}
          />
        );
      case 'dues':
        return <CustomerDuesPage />;
      case 'loans':
        return <LoansPage />;
      case 'charity':
        return <CharityPage />;
      case 'products':
        return (
          <ProductsPage
            onOpenSale={(variantId) => {
              setQuickSaleVariantId(variantId);
              setQuickSale(true);
            }}
          />
        );
      case 'purchases':
        return <PurchasesPage />;
      case 'suppliers':
        return <SuppliersPage />;
      case 'sales':
        return (
          <SalesPage
            onOpenReturn={(sid) => {
              setReturnSaleId(sid);
              go('returns');
            }}
          />
        );
      case 'returns':
        return <ReturnsPage initialSaleId={returnSaleId} />;
      case 'expenses':
        return <ExpensesPage />;
      case 'reports':
        return <ReportsPage />;
      case 'users':
        return <UsersPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return null;
    }
  };

  return (
    <div className="app-shell">
      {isStaff ? (
        <>
          {sidebarOpen ? (
            <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />
          ) : null}
          <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
            <div className="brand">
              <img src="/assets/ilmaya-favicon.png" alt="ILMAYA emblem" className="brand-logo" />
              <div className="brand-copy">
                <b>ILMAYA</b>
                <small>FASHION</small>
              </div>
            </div>
            <nav>
              {ALL_MODULES.filter((k) => hasPerm(k)).map((k) => (
                <React.Fragment key={k}>
                  <button
                    type="button"
                    className={`nav ${page === k ? 'active' : ''}`}
                    onClick={() => go(k)}
                  >
                    <i>{NAV_ICONS[k]}</i>
                    <span>{NAV_LABELS[k][lang === 'bn' ? 0 : 1]}</span>
                  </button>
                  {k === 'sales' && canDues ? (
                    <button
                      type="button"
                      className={`nav ${page === 'dues' ? 'active' : ''}`}
                      onClick={() => go('dues')}
                    >
                      <i><UserRound size={17} /></i>
                      <span>{T('কাস্টমার', 'Customers')}</span>
                    </button>
                  ) : null}
                  {k === 'expenses' && canLoans ? (
                    <button
                      type="button"
                      className={`nav ${page === 'loans' ? 'active' : ''}`}
                      onClick={() => go('loans')}
                    >
                      <i><HandCoins size={17} /></i>
                      <span>{T('ঋণ', 'Loans')}</span>
                    </button>
                  ) : null}
                  {k === 'expenses' && canCharity ? (
                    <button
                      type="button"
                      className={`nav ${page === 'charity' ? 'active' : ''}`}
                      onClick={() => go('charity')}
                    >
                      <i><HeartHandshake size={17} /></i>
                      <span>{T('দান', 'Charity')}</span>
                    </button>
                  ) : null}
                </React.Fragment>
              ))}
              {!hasPerm('sales') && canDues ? (
                <button
                  type="button"
                  className={`nav ${page === 'dues' ? 'active' : ''}`}
                  onClick={() => go('dues')}
                >
                  <i><UserRound size={17} /></i>
                  <span>{T('কাস্টমার', 'Customers')}</span>
                </button>
              ) : null}
              {!hasPerm('expenses') && canLoans ? (
                <button
                  type="button"
                  className={`nav ${page === 'loans' ? 'active' : ''}`}
                  onClick={() => go('loans')}
                >
                  <i><HandCoins size={17} /></i>
                  <span>{T('ঋণ', 'Loans')}</span>
                </button>
              ) : null}
              {!hasPerm('expenses') && canCharity ? (
                <button
                  type="button"
                  className={`nav ${page === 'charity' ? 'active' : ''}`}
                  onClick={() => go('charity')}
                >
                  <i><HeartHandshake size={17} /></i>
                  <span>{T('দান', 'Charity')}</span>
                </button>
              ) : null}
            </nav>
          </aside>
        </>
      ) : null}

      <main className="main">
        <header className="topbar">
          {!isStaff ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <img src="/assets/ilmaya-favicon.png" alt="ILMAYA" style={{ width: 38, height: 40, objectFit: 'contain' }} />
              <div>
                <b style={{ fontSize: 16, letterSpacing: 0.5 }}>ILMAYA — FASHION</b>
                <small>Product Catalogue</small>
              </div>
            </div>
          ) : (
            <>
              <button type="button" className="menu-btn" aria-label="Menu" onClick={() => setSidebarOpen((o) => !o)}>
                <Menu size={18} />
              </button>
              <div>
                <b>{pageTitle}</b>
                <small>{dateFmt(today(), lang)}</small>
              </div>
            </>
          )}

          <div className="top-actions">
            <button type="button" className="lang-btn" onClick={toggleLang}>
              {lang === 'bn' ? 'EN' : 'বাং'}
            </button>
            {firebaseUser ? (
              <button type="button" className="lang-btn" onClick={() => void signOut()}>
                {T('লগআউট', 'Logout')}
              </button>
            ) : (
              <button
                type="button"
                className="btn"
                style={{ minHeight: 36, padding: '7px 14px', fontSize: 13 }}
                onClick={() => void signInWithGoogle()}
              >
                {T('Google লগিন', 'Sign in with Google')}
              </button>
            )}
          </div>
        </header>

        <section className="content">
          {isStaff ? renderPage() : <PublicCatalogPage />}
        </section>
      </main>

      {quickPurchase ? <PurchaseModal onClose={() => setQuickPurchase(false)} /> : null}
      {quickSale ? (
        <SaleModal
          initialVariantId={quickSaleVariantId}
          onClose={() => {
            setQuickSale(false);
            setQuickSaleVariantId(undefined);
          }}
        />
      ) : null}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <Shell />
      </AppProvider>
    </ErrorBoundary>
  );
}
