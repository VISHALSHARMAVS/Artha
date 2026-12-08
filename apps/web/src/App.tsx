import React, { lazy, Suspense, useState, useEffect } from 'react';
import { api, DashboardOverview, Account, Category, AuthUser } from './lib/api.js';
import { Sidebar, NavigationTab } from './components/Sidebar.js';

const DashboardView = lazy(() => import('./features/DashboardView.js').then((module) => ({ default: module.DashboardView })));
const TransactionsView = lazy(() => import('./features/TransactionsView.js').then((module) => ({ default: module.TransactionsView })));
const SplitsView = lazy(() => import('./features/SplitsView.js').then((module) => ({ default: module.SplitsView })));
const AccountsView = lazy(() => import('./features/AccountsView.js').then((module) => ({ default: module.AccountsView })));
const BudgetsView = lazy(() => import('./features/BudgetsView.js').then((module) => ({ default: module.BudgetsView })));
const LoansView = lazy(() => import('./features/LoansView.js').then((module) => ({ default: module.LoansView })));
const WealthView = lazy(() => import('./features/WealthView.js').then((module) => ({ default: module.WealthView })));
const PersonalCfoView = lazy(() => import('./features/PersonalCfoView.js').then((module) => ({ default: module.PersonalCfoView })));
const PlanningView = lazy(() => import('./features/PlanningView.js').then((module) => ({ default: module.PlanningView })));
const ReportsView = lazy(() => import('./features/ReportsView.js').then((module) => ({ default: module.ReportsView })));
const WhatsAppView = lazy(() => import('./features/WhatsAppView.js').then((module) => ({ default: module.WhatsAppView })));
const LandingPageView = lazy(() => import('./features/LandingPageView.js').then((module) => ({ default: module.LandingPageView })));
const AuthModal = lazy(() => import('./features/AuthModal.js').then((module) => ({ default: module.AuthModal })));
const QuickAddModal = lazy(() => import('./components/QuickAddModal.js').then((module) => ({ default: module.QuickAddModal })));
const AddTransactionModal = lazy(() => import('./components/AddTransactionModal.js').then((module) => ({ default: module.AddTransactionModal })));
const OnboardingModal = lazy(() => import('./components/OnboardingModal.js').then((module) => ({ default: module.OnboardingModal })));

export const App: React.FC = () => {
  const [currentTab, setCurrentTab] = useState<NavigationTab>(() => {
    const params = new URLSearchParams(window.location.search);
    const viewParam = params.get('view') || params.get('tab');
    if (viewParam === 'landing') return 'landing';
    if (viewParam && ['dashboard', 'transactions', 'splits', 'whatsapp', 'accounts', 'budgets', 'loans', 'wealth', 'cfo', 'planning', 'reports'].includes(viewParam)) {
      return viewParam as NavigationTab;
    }
    const hasSessionHint = typeof document !== 'undefined' && document.cookie.includes('artha_csrf=');
    const visited = localStorage.getItem('artha_visited');
    if (!hasSessionHint && !visited) {
      return 'landing';
    }
    return 'dashboard';
  });
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    return (localStorage.getItem('artha-theme') as 'light' | 'dark') || 'light';
  });

  const [user, setUser] = useState<AuthUser | null>(null);
  const [isAuthOpen, setIsAuthOpen] = useState<boolean>(false);

  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [dataVersion, setDataVersion] = useState(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  // Modals
  const [isQuickAddOpen, setIsQuickAddOpen] = useState<boolean>(false);
  const [isAddTxOpen, setIsAddTxOpen] = useState<boolean>(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState<boolean>(false);

  // Theme synchronization
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.setAttribute('data-theme', 'dark');
      root.classList.add('dark');
    } else {
      root.removeAttribute('data-theme');
      root.classList.remove('dark');
    }
    localStorage.setItem('artha-theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const openOnboardingIfNeeded = async (authenticatedUser: AuthUser) => {
    const onboardingKey = `artha_onboarded_${authenticatedUser.id}`;
    try {
      const setup = await api.getOnboardingCurrent();
      const hasCompletedSetup = Boolean(setup?.account && setup?.salary_profile);
      if (hasCompletedSetup) {
        localStorage.setItem(onboardingKey, 'true');
      }
      setIsOnboardingOpen(!hasCompletedSetup);
    } catch {
      setIsOnboardingOpen(localStorage.getItem(onboardingKey) !== 'true');
    }
  };

  const checkAuth = async () => {
    try {
      const u = await api.getMe();
      if (!u || u.id === 'usr_artha_demo') {
        setUser(null);
        return;
      }
      setUser(u);
      await openOnboardingIfNeeded(u);
    } catch (error) {
      if (!(error instanceof Error && 'status' in error && error.status === 401)) {
        setOverviewError('Could not restore your session. Please retry when the connection is available.');
        return;
      }
      setUser(null);
    }
  };

  const handleLogout = async () => {
    await api.logout().catch(() => undefined);
    setUser(null);
    refreshAllData();
  };

  const lastRefreshRef = React.useRef<number>(0);

  const refreshAllData = async (silent = false) => {
    lastRefreshRef.current = Date.now();
    if (!silent) {
      setLoading(true);
    }
    setOverviewError(null);
    try {
      // 12-second timeout to prevent permanent loading hang if server connection drops
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Connection timed out while loading financial telemetry. Please check your network or server status.')), 12000)
      );

      const fetchDataPromise = Promise.all([
        api.getDashboardOverview(),
        api.getAccounts(),
        categories.length === 0 ? api.getCategories() : Promise.resolve(categories),
      ]);

      const [ovData, accData, catData] = (await Promise.race([
        fetchDataPromise,
        timeoutPromise,
      ])) as [DashboardOverview, Account[], Category[]];

      setOverview(ovData);
      setAccounts(accData);
      setCategories(catData);
      setDataVersion((v) => v + 1);
      setOverviewError(null);
    } catch (err: any) {
      console.error('Data refresh error:', err);
      if (!silent) {
        setOverviewError(err?.message || 'Unable to retrieve financial telemetry. Please try again.');
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    const hasSessionHint = typeof document !== 'undefined' && document.cookie.includes('artha_csrf=');
    if (hasSessionHint) {
      checkAuth();
    }
    if (currentTab !== 'landing') {
      refreshAllData();
    } else {
      setLoading(false);
    }
  }, []);

  // Auto-refresh Overview silently when switching back to dashboard or returning to tab
  useEffect(() => {
    if (currentTab === 'dashboard' && overview !== null) {
      void refreshAllData(true);
    }
  }, [currentTab]);

  useEffect(() => {
    const handleFocusRefresh = () => {
      if (document.visibilityState === 'visible' && currentTab !== 'landing' && Date.now() - lastRefreshRef.current > 3000) {
        void refreshAllData(true);
      }
    };
    window.addEventListener('focus', handleFocusRefresh);
    document.addEventListener('visibilitychange', handleFocusRefresh);
    return () => {
      window.removeEventListener('focus', handleFocusRefresh);
      document.removeEventListener('visibilitychange', handleFocusRefresh);
    };
  }, [currentTab]);

  // Keyboard shortcut: Press 'e' or 'E' anywhere to open Quick Record (Journey B)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is typing in an input or textarea
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      if ((e.key === 'e' || e.key === 'E') && !isQuickAddOpen && !isAddTxOpen && !isOnboardingOpen) {
        e.preventDefault();
        setIsQuickAddOpen(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isQuickAddOpen, isAddTxOpen, isOnboardingOpen]);

  if (currentTab === 'landing') {
    return (
      <Suspense fallback={<div className="min-h-screen bg-slate-50 dark:bg-[#181818]" />}>
        <LandingPageView
          onOpenApp={() => {
            localStorage.setItem('artha_visited', 'true');
            setCurrentTab('dashboard');
            refreshAllData();
          }}
          onOpenWhatsApp={() => {
            localStorage.setItem('artha_visited', 'true');
            setCurrentTab('whatsapp');
          }}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#181818] text-slate-900 dark:text-[#F9FAFB] flex flex-col lg:flex-row transition-colors duration-300 ease-out-expo">
      {/* Sidebar Navigation */}
      <Sidebar
        currentTab={currentTab}
        onTabChange={setCurrentTab}
        onQuickAdd={() => setIsQuickAddOpen(true)}
        onStartOnboarding={() => setIsOnboardingOpen(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
        user={user}
        onOpenAuth={() => setIsAuthOpen(true)}
        onLogout={handleLogout}
      />

      {/* Main Content Area */}
      <main className="flex-1 px-4 sm:px-8 py-6 lg:py-8 max-w-7xl overflow-y-auto">
        <Suspense fallback={<div className="min-h-64 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" aria-label="Loading view" />}>
          {currentTab === 'dashboard' && (
            <DashboardView
              overview={overview}
              loading={loading}
              error={overviewError}
              onRetry={refreshAllData}
              onQuickAdd={() => setIsQuickAddOpen(true)}
              onAddTransaction={() => setIsAddTxOpen(true)}
              onNavigateTab={setCurrentTab}
              onStartOnboarding={() => setIsOnboardingOpen(true)}
            />
          )}

          {currentTab === 'transactions' && (
            <TransactionsView
              onAddTransaction={() => setIsAddTxOpen(true)}
              accounts={accounts}
              categories={categories}
              onRefresh={refreshAllData}
              refreshTrigger={dataVersion}
            />
          )}

          {currentTab === 'splits' && (
            <SplitsView
              accounts={accounts}
              onRefresh={refreshAllData}
              onRecordSplit={() => setIsAddTxOpen(true)}
            />
          )}

          {currentTab === 'whatsapp' && (
            <WhatsAppView
              onTransactionLogged={refreshAllData}
            />
          )}

          {currentTab === 'accounts' && (
            <AccountsView
              accounts={accounts}
              onRefresh={refreshAllData}
            />
          )}

          {currentTab === 'budgets' && (
            <BudgetsView
              categories={categories}
            />
          )}

          {currentTab === 'loans' && (
            <LoansView
              accounts={accounts}
            />
          )}

          {currentTab === 'wealth' && (
            <WealthView />
          )}

          {currentTab === 'cfo' && (
            <PersonalCfoView />
          )}

          {currentTab === 'planning' && (
            <PlanningView />
          )}

          {currentTab === 'reports' && (
            <ReportsView
              overview={overview}
            />
          )}
        </Suspense>
      </main>

      {/* Auth Modal (Multi-User) */}
      <Suspense fallback={null}>
        {isAuthOpen && (
          <AuthModal
            isOpen={isAuthOpen}
            onClose={() => setIsAuthOpen(false)}
            onSuccess={(u) => {
              setUser(u);
              refreshAllData();
              void openOnboardingIfNeeded(u);
            }}
          />
        )}

        {/* Quick Add Modal (Journey B) */}
        {isQuickAddOpen && (
          <QuickAddModal
            isOpen={isQuickAddOpen}
            onClose={() => setIsQuickAddOpen(false)}
            onSuccess={refreshAllData}
            accounts={accounts}
            onCreateAccount={() => {
              setIsQuickAddOpen(false);
              setCurrentTab('accounts');
            }}
          />
        )}

        {/* Comprehensive Add Transaction Modal */}
        {isAddTxOpen && (
          <AddTransactionModal
            isOpen={isAddTxOpen}
            onClose={() => setIsAddTxOpen(false)}
            onSuccess={refreshAllData}
            accounts={accounts}
            categories={categories}
            onCreateAccount={() => {
              setIsAddTxOpen(false);
              setCurrentTab('accounts');
            }}
          />
        )}

        {/* Onboarding Wizard Modal (Journey A) */}
        {isOnboardingOpen && (
          <OnboardingModal
            isOpen={isOnboardingOpen}
            onClose={() => setIsOnboardingOpen(false)}
            currentUser={user}
            onComplete={() => {
              refreshAllData();
              setCurrentTab('dashboard');
            }}
          />
        )}
      </Suspense>
    </div>
  );
};
