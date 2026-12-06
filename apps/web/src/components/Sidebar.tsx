import React, { useState } from 'react';
import {
  LayoutDashboard,
  Receipt,
  Landmark,
  PiggyBank,
  TrendingDown,
  LineChart,
  Plus,
  Sun,
  Moon,
  Sparkles,
  MessageSquare,
  User as UserIcon,
  LogOut,
  Users,
  MoreHorizontal,
  X,
  Shield,
  Briefcase,
  BrainCircuit,
  Calculator,
} from 'lucide-react';
import { AuthUser } from '../lib/api.js';
import { ArthaBrandLockup } from './brand/ArthaLogo.js';
import { LegalModal, LegalDocType } from './legal/LegalModal.js';

export type NavigationTab = 'landing' | 'dashboard' | 'transactions' | 'splits' | 'whatsapp' | 'accounts' | 'budgets' | 'loans' | 'wealth' | 'cfo' | 'planning' | 'reports';

interface SidebarProps {
  currentTab: NavigationTab;
  onTabChange: (tab: NavigationTab) => void;
  onQuickAdd: () => void;
  onStartOnboarding: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  user?: AuthUser | null;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onTabChange,
  onQuickAdd,
  onStartOnboarding,
  theme,
  onToggleTheme,
  user,
  onOpenAuth,
  onLogout,
}) => {
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isLegalOpen, setIsLegalOpen] = useState(false);
  const [legalDocType, setLegalDocType] = useState<LegalDocType>('dpdp');

  const navItems: Array<{ id: NavigationTab; label: string; icon: React.ReactNode }> = [
    { id: 'landing', label: 'Landing page', icon: <Sparkles className="w-4 h-4 text-amber-500" /> },
    { id: 'dashboard', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'transactions', label: 'Transactions', icon: <Receipt className="w-4 h-4" /> },
    { id: 'splits', label: 'Splits and dues', icon: <Users className="w-4 h-4 text-indigo-500" /> },
    { id: 'whatsapp', label: 'WhatsApp bot', icon: <MessageSquare className="w-4 h-4 text-emerald-500" /> },
    { id: 'accounts', label: 'Accounts', icon: <Landmark className="w-4 h-4" /> },
    { id: 'budgets', label: 'Budgets', icon: <PiggyBank className="w-4 h-4" /> },
    { id: 'loans', label: 'Loans and EMI', icon: <TrendingDown className="w-4 h-4" /> },
    { id: 'wealth', label: 'Wealth and goals', icon: <Briefcase className="w-4 h-4 text-indigo-500" /> },
    { id: 'cfo', label: 'Personal CFO', icon: <BrainCircuit className="w-4 h-4 text-purple-500" /> },
    { id: 'planning', label: 'Tax & FIRE', icon: <Calculator className="w-4 h-4 text-emerald-500" /> },
    { id: 'reports', label: 'Net worth and analytics', icon: <LineChart className="w-4 h-4" /> },
  ];

  return (
    <>
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 border-r border-slate-200 dark:border-[#313131] bg-white dark:bg-[#181818] shrink-0 h-screen sticky top-0 transition-colors duration-300 ease-out-expo">
        {/* Brand Header */}
        <div className="flex items-center justify-between px-6 h-16 border-b border-slate-200 dark:border-[#313131]">
          <div
            onClick={() => onTabChange('landing')}
            className="cursor-pointer hover:opacity-85 transition-opacity"
            title="View landing page"
          >
            <ArthaBrandLockup size="md" />
          </div>

          <button
            onClick={onToggleTheme}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-md hover:bg-slate-100 dark:hover:bg-[#272727] active:scale-[0.98] transition-all duration-300 ease-out-expo focus-visible:ring-2 focus-visible:ring-blue-500"
            title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        {/* Quick Action Buttons */}
        <div className="p-3 space-y-2">
          <button
            onClick={onQuickAdd}
            className="w-full py-2 px-3 button-md flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white rounded-md transition-all duration-300 ease-out-expo shadow-subtle active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500"
          >
            <Plus className="w-4 h-4" />
            <span>Quick record</span>
          </button>

          <button
            onClick={onStartOnboarding}
            className="w-full py-1.5 px-3 button-sm flex items-center justify-between bg-blue-50 hover:bg-blue-100 dark:bg-[#272727] dark:hover:bg-[#313131] text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-[#313131] rounded-md transition-all duration-300 ease-out-expo shadow-sm active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            title="Configure or re-run your financial setup"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Financial setup</span>
            </div>
            <span className="caption-5 px-1.5 py-0.5 rounded bg-blue-200/60 dark:bg-[#313131] text-blue-800 dark:text-blue-200 font-mono">
              Setup
            </span>
          </button>
        </div>

        {/* Navigation Items */}
        <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onTabChange(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2 title-4 rounded-md transition-all duration-300 ease-out-expo active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  isActive
                    ? 'bg-slate-100 dark:bg-[#272727] text-blue-600 dark:text-blue-400 font-medium'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-[#272727]/60 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span className={isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}>
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom User / Onboarding Trigger */}
        <div className="p-3 border-t border-slate-200 dark:border-[#313131] space-y-2">
          {user ? (
            <div className="p-2 rounded-md bg-slate-50 dark:bg-[#272727] border border-slate-200/70 dark:border-[#313131] flex items-center justify-between">
              <div className="min-w-0 pr-2">
                <p className="caption-3 text-slate-900 dark:text-white truncate">
                  {user.full_name}
                </p>
                <p className="caption-5 text-slate-500 dark:text-slate-400 truncate">
                  {user.email}
                </p>
              </div>
              <button
                onClick={onLogout}
                className="p-1.5 text-slate-400 hover:text-rose-500 active:scale-[0.98] transition-all duration-300 ease-out-expo rounded-md focus-visible:ring-2 focus-visible:ring-rose-500"
                title="Sign out"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={onOpenAuth}
              className="w-full flex items-center justify-center gap-2 py-2 px-3 button-sm text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-[#272727] hover:bg-blue-100 dark:hover:bg-[#313131] rounded-md transition-all duration-300 ease-out-expo border border-blue-200 dark:border-[#313131] active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <UserIcon className="w-3.5 h-3.5" />
              <span>Sign in / register</span>
            </button>
          )}

          <button
            onClick={onStartOnboarding}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 caption-4 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#272727] rounded-md active:scale-[0.98] transition-all duration-300 ease-out-expo"
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-500" />
            <span>Re-run onboarding</span>
          </button>

          <button
            onClick={() => {
              setLegalDocType('dpdp');
              setIsLegalOpen(true);
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 caption-4 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md transition-colors"
          >
            <Shield className="w-3.5 h-3.5 text-slate-400" />
            <span>DPDP compliance</span>
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="lg:hidden flex items-center justify-between px-4 h-14 bg-white/95 dark:bg-[#181818]/95 backdrop-blur-md border-b border-slate-200 dark:border-[#313131] sticky top-0 z-40 transition-colors duration-300 ease-out-expo">
        <div
          onClick={() => onTabChange('landing')}
          className="cursor-pointer hover:opacity-85 transition-opacity"
          title="View landing page"
        >
          <ArthaBrandLockup size="sm" showDescriptor={false} />
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={onStartOnboarding}
            className="py-1 px-2 flex items-center gap-1 bg-blue-50 dark:bg-[#272727] text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-[#313131] rounded-md caption-4 active:scale-[0.98] transition-all duration-300 ease-out-expo"
            title="Financial setup"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Setup</span>
          </button>
          <button
            onClick={onQuickAdd}
            className="py-1 px-2.5 flex items-center gap-1.5 bg-blue-600 text-white rounded-md caption-3 shadow-sm active:scale-[0.98] transition-all duration-300 ease-out-expo"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
          <button
            onClick={onOpenAuth}
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white active:scale-[0.98] transition-all duration-300 ease-out-expo"
            title={user ? user.full_name : 'Sign in'}
          >
            <UserIcon className="w-4 h-4" />
          </button>
          <button
            onClick={onToggleTheme}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 active:scale-[0.98] transition-all duration-300 ease-out-expo"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Mobile More Drawer Overlay & Bottom Sheet */}
      {isMobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
            onClick={() => setIsMobileDrawerOpen(false)}
          />

          {/* Drawer Sheet */}
          <div className="relative bg-white dark:bg-[#1F1F1F] border-t border-slate-200 dark:border-[#313131] rounded-t-2xl p-5 shadow-2xl z-10 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-[#272727] mb-3">
              <span className="title-4 font-semibold text-slate-900 dark:text-white">
                More features & telemetry
              </span>
              <button
                onClick={() => setIsMobileDrawerOpen(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-white"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {navItems
                .filter((item) => item.id !== 'dashboard' && item.id !== 'splits')
                .map((item) => {
                  const isActive = currentTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        onTabChange(item.id);
                        setIsMobileDrawerOpen(false);
                      }}
                      className={`flex items-center gap-2.5 p-3 rounded-xl border text-left caption-2 transition-all duration-300 ${
                        isActive
                          ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-900/60 text-blue-700 dark:text-blue-300 font-semibold'
                          : 'bg-slate-50 dark:bg-[#272727] border-slate-200 dark:border-[#313131] text-slate-700 dark:text-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <span className="shrink-0">{item.icon}</span>
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Consolidated 4-Tab Bottom Navigation Bar (Section 12.1) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#181818]/95 backdrop-blur-md border-t border-slate-200 dark:border-[#313131] flex items-center justify-around h-16 px-4 transition-colors duration-300 ease-out-expo">
        {/* Tab 1: Overview */}
        <button
          onClick={() => onTabChange('dashboard')}
          className={`flex flex-col items-center justify-center py-1 text-xs font-medium active:scale-[0.98] transition-all duration-300 ${
            currentTab === 'dashboard' ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <LayoutDashboard className="w-5 h-5 mb-0.5" />
          <span>Overview</span>
        </button>

        {/* Tab 2: Splits */}
        <button
          onClick={() => onTabChange('splits')}
          className={`flex flex-col items-center justify-center py-1 text-xs font-medium active:scale-[0.98] transition-all duration-300 ${
            currentTab === 'splits' ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Users className="w-5 h-5 text-indigo-500 mb-0.5" />
          <span>Splits</span>
        </button>

        {/* Tab 3: Quick Log (Action Button) */}
        <button
          onClick={onQuickAdd}
          className="flex flex-col items-center justify-center -mt-5"
          title="Quick record expense"
        >
          <div className="w-12 h-12 rounded-full bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shadow-lg active:scale-95 transition-all duration-300">
            <Plus className="w-6 h-6" />
          </div>
          <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 mt-1">Quick log</span>
        </button>

        {/* Tab 4: More Drawer */}
        <button
          onClick={() => setIsMobileDrawerOpen(true)}
          className={`flex flex-col items-center justify-center py-1 text-xs font-medium active:scale-[0.98] transition-all duration-300 ${
            isMobileDrawerOpen || (currentTab !== 'dashboard' && currentTab !== 'splits')
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <MoreHorizontal className="w-5 h-5 mb-0.5" />
          <span>More</span>
        </button>
      </nav>

      {/* DPDP Legal & Compliance Modal */}
      <LegalModal
        isOpen={isLegalOpen}
        docType={legalDocType}
        onClose={() => setIsLegalOpen(false)}
        onSelectDocType={setLegalDocType}
      />
    </>
  );
};
