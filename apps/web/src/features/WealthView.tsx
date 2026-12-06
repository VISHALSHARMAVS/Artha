import React, { useEffect, useState } from 'react';
import { Briefcase, Target, TrendingUp, Plus, Trash2, Camera, ShieldCheck } from 'lucide-react';
import { api, formatPaise } from '../lib/api.js';
import { Card } from '../components/ui/Card.js';
import { Button } from '../components/ui/Button.js';
import { Badge } from '../components/ui/Badge.js';

export const WealthView: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [portfolio, setPortfolio] = useState<{ holdings: any[]; summary: any; allocation: any } | null>(null);
  const [netWorth, setNetWorth] = useState<{ current: any; snapshots: any[] } | null>(null);
  const [goals, setGoals] = useState<any[]>([]);
  const [profileData, setProfileData] = useState<{ profile: any; income_sources: any[] } | null>(null);

  const [newHolding, setNewHolding] = useState({
    name: '',
    asset_class: 'MUTUAL_FUND',
    invested_inr: '',
    current_inr: '',
    purchase_date: new Date().toISOString().slice(0, 10),
  });

  const [newGoal, setNewGoal] = useState({
    title: '',
    category: 'WEALTH',
    target_inr: '',
    allocated_inr: '0',
    sip_inr: '',
    target_date: `${new Date().getFullYear() + 5}-01-01`,
    priority: 'IMPORTANT',
    expected_return_pct: '12',
  });

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [h, nw, g, p] = await Promise.all([
        api.getHoldings(),
        api.getNetWorth(),
        api.getGoals(),
        api.getWealthProfile(),
      ]);
      setPortfolio(h);
      setNetWorth(nw);
      setGoals(g);
      setProfileData(p);
    } catch (err: any) {
      setError(err?.message || 'Failed to load wealth portfolio');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleAddHolding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHolding.name.trim()) return;
    try {
      await api.createHolding({
        name: newHolding.name.trim(),
        asset_class: newHolding.asset_class,
        invested_paise: Math.round(Number(newHolding.invested_inr || 0) * 100),
        current_value_paise: Math.round(Number(newHolding.current_inr || 0) * 100),
        purchase_date: newHolding.purchase_date,
      });
      setNewHolding({
        name: '',
        asset_class: 'MUTUAL_FUND',
        invested_inr: '',
        current_inr: '',
        purchase_date: new Date().toISOString().slice(0, 10),
      });
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Could not add holding');
    }
  };

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGoal.title.trim()) return;
    try {
      await api.createGoal({
        title: newGoal.title.trim(),
        category: newGoal.category,
        target_amount_paise: Math.round(Number(newGoal.target_inr || 0) * 100),
        current_allocated_paise: Math.round(Number(newGoal.allocated_inr || 0) * 100),
        monthly_sip_paise: Math.round(Number(newGoal.sip_inr || 0) * 100),
        target_date: newGoal.target_date,
        priority: newGoal.priority,
        expected_return_pct: Number(newGoal.expected_return_pct || 10),
      });
      setNewGoal({
        title: '',
        category: 'WEALTH',
        target_inr: '',
        allocated_inr: '0',
        sip_inr: '',
        target_date: `${new Date().getFullYear() + 5}-01-01`,
        priority: 'IMPORTANT',
        expected_return_pct: '12',
      });
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Could not create goal');
    }
  };

  if (loading && !portfolio) {
    return <div className="p-6 text-sm text-slate-500">Loading wealth & goals telemetry...</div>;
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="heading-4 sm:heading-3 tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Briefcase className="w-6 h-6 text-indigo-600" /> Wealth, Net Worth & Goals
          </h1>
          <p className="caption-1 text-slate-500 dark:text-slate-400 mt-1">
            Indian multi-asset portfolio with XIRR, anti-duplication net worth, and SIP goal feasibility.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={async () => {
            await api.captureNetWorthSnapshot();
            await loadAll();
          }}
        >
          <Camera className="w-4 h-4 mr-1.5" /> Capture Net Worth Snapshot
        </Button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/30 p-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Net Worth & Portfolio Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Net Worth</p>
          <p className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {formatPaise(netWorth?.current?.netWorthPaise ?? 0)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Assets {formatPaise(netWorth?.current?.totalAssetsPaise ?? 0)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Invested Portfolio</p>
          <p className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {formatPaise(portfolio?.summary?.total_current_value_paise ?? 0)}
          </p>
          <p className="text-xs text-emerald-600 mt-1">
            Gain: {formatPaise(portfolio?.summary?.total_gain_paise ?? 0)} ({portfolio?.summary?.total_gain_percent ?? 0}%)
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Total Liabilities</p>
          <p className="text-xl font-bold text-rose-600 mt-1 tabular-nums">
            {formatPaise(netWorth?.current?.totalLiabilitiesPaise ?? 0)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Loans + unpaid CC</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Protection Profile</p>
          <p className="text-sm font-semibold text-slate-900 dark:text-white mt-1 flex items-center gap-1">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            Age {profileData?.profile?.age ?? 30} • {profileData?.profile?.risk_appetite ?? 'MODERATE'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Tax: {profileData?.profile?.tax_regime ?? 'NEW'} Regime • {netWorth?.snapshots?.length ?? 0} snapshots
          </p>
        </Card>
      </div>

      {/* Asset Allocation */}
      {portfolio?.allocation?.buckets && portfolio.allocation.buckets.length > 0 && (
        <Card className="p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-indigo-600" /> Asset Allocation
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {portfolio.allocation.buckets.map((b: any) => (
              <div key={b.category} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                <p className="text-xs text-slate-500">{b.category}</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {b.percent}%
                </p>
                <p className="text-xs text-slate-500 tabular-nums">{formatPaise(b.amountPaise)}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Holdings List & Add Form */}
      <Card className="p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Asset & Investment Holdings</h2>
        <form onSubmit={handleAddHolding} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
          <input
            type="text"
            placeholder="Holding name (e.g. Nifty 50 Index)"
            value={newHolding.name}
            onChange={(e) => setNewHolding({ ...newHolding, name: e.target.value })}
            className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            required
          />
          <select
            value={newHolding.asset_class}
            onChange={(e) => setNewHolding({ ...newHolding, asset_class: e.target.value })}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-2 text-sm"
          >
            <option value="MUTUAL_FUND">Mutual Fund</option>
            <option value="EQUITY">Equity</option>
            <option value="ETF">ETF</option>
            <option value="FD">Fixed Deposit</option>
            <option value="PPF">PPF</option>
            <option value="EPF">EPF</option>
            <option value="NPS">NPS</option>
            <option value="GOLD">Gold</option>
            <option value="REAL_ESTATE">Real Estate</option>
            <option value="OTHER">Other</option>
          </select>
          <input
            type="number"
            placeholder="Invested (₹)"
            value={newHolding.invested_inr}
            onChange={(e) => setNewHolding({ ...newHolding, invested_inr: e.target.value })}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            required
          />
          <div className="flex gap-2">
            <input
              type="number"
              placeholder="Current (₹)"
              value={newHolding.current_inr}
              onChange={(e) => setNewHolding({ ...newHolding, current_inr: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              required
            />
            <Button type="submit" size="sm">
              <Plus className="w-4 h-4" />
            </Button>
          </div>
        </form>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {(portfolio?.holdings || []).length === 0 ? (
            <p className="text-sm text-slate-500 py-3">No holdings recorded yet. Add your first mutual fund, EPF, FD, or equity position above.</p>
          ) : (
            portfolio!.holdings.map((h: any) => (
              <div key={h.id} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">{h.name}</p>
                  <p className="text-xs text-slate-500">
                    {h.asset_class} • Invested {formatPaise(h.invested_paise)}
                    {h.xirr_percent !== null ? ` • XIRR ${h.xirr_percent}%` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                      {formatPaise(h.current_value_paise)}
                    </p>
                    <p className={`text-xs tabular-nums ${h.gain_paise >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {h.gain_paise >= 0 ? '+' : ''}{formatPaise(h.gain_paise)} ({h.gain_percent}%)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteHolding(h.id);
                      await loadAll();
                    }}
                    className="text-slate-400 hover:text-rose-600 p-1"
                    title="Delete holding"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Goals */}
      <Card className="p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
          <Target className="w-4 h-4 text-emerald-600" /> Financial Goals & SIP Feasibility
        </h2>
        <form onSubmit={handleAddGoal} className="grid grid-cols-1 sm:grid-cols-6 gap-2">
          <input
            type="text"
            placeholder="Goal title (e.g. Home Downpayment)"
            value={newGoal.title}
            onChange={(e) => setNewGoal({ ...newGoal, title: e.target.value })}
            className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            required
          />
          <input
            type="number"
            placeholder="Target (₹)"
            value={newGoal.target_inr}
            onChange={(e) => setNewGoal({ ...newGoal, target_inr: e.target.value })}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            required
          />
          <input
            type="number"
            placeholder="Monthly SIP (₹)"
            value={newGoal.sip_inr}
            onChange={(e) => setNewGoal({ ...newGoal, sip_inr: e.target.value })}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            required
          />
          <input
            type="date"
            value={newGoal.target_date}
            onChange={(e) => setNewGoal({ ...newGoal, target_date: e.target.value })}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            required
          />
          <Button type="submit" size="sm">Add Goal</Button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.map((g) => (
            <div key={g.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-2">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{g.title}</p>
                  <p className="text-xs text-slate-500">
                    Target {formatPaise(g.target_amount_paise)} by {g.target_date} ({g.months_remaining}m)
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={g.projection.status === 'AT_RISK' ? 'warning' : 'success'}>
                    {g.projection.status}
                  </Badge>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteGoal(g.id);
                      await loadAll();
                    }}
                    className="text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 flex justify-between">
                <span>Current SIP: {formatPaise(g.monthly_sip_paise)}/mo</span>
                <span>Required SIP: {formatPaise(g.projection.requiredMonthlySipPaise)}/mo</span>
              </div>
              <div className="text-xs text-slate-500">
                Projected Corpus: {formatPaise(g.projection.projectedCorpusPaise)}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};
