import React, { useEffect, useState } from 'react';
import { Calculator, Flame, Sliders, BookOpen, X, CheckCircle2, ArrowRight } from 'lucide-react';
import { api, formatPaise } from '../lib/api.js';
import { Card } from '../components/ui/Card.js';
import { Button } from '../components/ui/Button.js';
import { Badge } from '../components/ui/Badge.js';

export const PlanningView: React.FC = () => {
  const [tax, setTax] = useState<any>(null);
  const [fire, setFire] = useState<any>(null);
  const [education, setEducation] = useState<any[]>([]);
  const [selectedLesson, setSelectedLesson] = useState<any | null>(null);
  const [scenarioRes, setScenarioRes] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [incomeInr, setIncomeInr] = useState('1500000');
  const [ded80cInr, setDed80cInr] = useState('150000');
  const [deltaSipInr, setDeltaSipInr] = useState('10000');
  const [deltaExpenseInr, setDeltaExpenseInr] = useState('-5000');

  useEffect(() => {
    Promise.all([api.getTaxComparison(), api.getFireProjection(), api.getEducation()])
      .then(([t, f, e]) => {
        setTax(t);
        setFire(f);
        setEducation(e);
      })
      .catch((err) => setError(err?.message || 'Failed to load planning telemetry'))
      .finally(() => setLoading(false));
  }, []);

  const handleRecalcTax = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await api.compareTaxCustom({
        annual_gross_income_paise: Math.round(Number(incomeInr || 0) * 100),
        deduction_80c_paise: Math.round(Number(ded80cInr || 0) * 100),
        is_salaried: true,
      });
      setTax(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to calculate tax comparison');
    }
  };

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await api.simulateScenario({
        delta_monthly_expense_paise: Math.round(Number(deltaExpenseInr || 0) * 100),
        delta_monthly_sip_paise: Math.round(Number(deltaSipInr || 0) * 100),
      });
      setScenarioRes(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to run scenario simulation');
    }
  };

  if (loading) {
    return <div className="p-6 text-sm text-slate-500">Loading tax, FIRE, and scenario planners...</div>;
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      <div>
        <h1 className="heading-4 sm:heading-3 tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
          <Calculator className="w-6 h-6 text-emerald-600" /> Tax, FIRE & Scenario Planning
        </h1>
        <p className="caption-1 text-slate-500 dark:text-slate-400 mt-1">
          FY 2025-26 Old vs New Tax Regime optimizer, inflation-adjusted FIRE readiness, and non-mutating what-if simulator.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/30 p-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Tax Comparison */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Indian Income Tax Optimizer ({tax?.fiscalYear || 'FY_2025_26'})
          </h2>
          {tax && (
            <Badge variant="success">
              Recommended: {tax.recommendedRegime} REGIME (Saves {formatPaise(tax.taxSavingsPaise)})
            </Badge>
          )}
        </div>

        <form onSubmit={handleRecalcTax} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="number"
            value={incomeInr}
            onChange={(e) => setIncomeInr(e.target.value)}
            placeholder="Annual Gross Income (₹)"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
          />
          <input
            type="number"
            value={ded80cInr}
            onChange={(e) => setDed80cInr(e.target.value)}
            placeholder="80C Deductions (₹)"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
          />
          <Button type="submit" size="sm">Compare Old vs New</Button>
        </form>

        {tax && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[tax.newRegime, tax.oldRegime].map((r: any) => (
              <div key={r.regime} className="rounded-lg border border-slate-200 dark:border-slate-700 p-4 space-y-1">
                <p className="text-xs font-semibold text-indigo-600">{r.regime} REGIME</p>
                <p className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                  {formatPaise(r.totalTaxPaise)}
                </p>
                <p className="text-xs text-slate-500">
                  Taxable: {formatPaise(r.taxableIncomePaise)} • Effective Rate: {r.effectiveTaxRatePercent}%
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* FIRE & What-If Scenario Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Flame className="w-4 h-4 text-amber-500" /> Retirement & FIRE Readiness
          </h2>
          {fire && (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Horizon</span>
                <span className="font-semibold">{fire.yearsToRetirement} years</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Conservative FIRE Target (30x)</span>
                <span className="font-semibold tabular-nums">{formatPaise(fire.conservativeFireTargetPaise)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Projected Corpus</span>
                <span className="font-semibold tabular-nums">{formatPaise(fire.projectedCorpusAtRetirementPaise)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Readiness</span>
                <Badge variant={fire.fireReadinessPercent >= 80 ? 'success' : 'warning'}>
                  {fire.fireReadinessPercent}%
                </Badge>
              </div>
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-indigo-600" /> Non-Mutating What-If Simulator
          </h2>
          <form onSubmit={handleSimulate} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="number"
              value={deltaExpenseInr}
              onChange={(e) => setDeltaExpenseInr(e.target.value)}
              placeholder="Expense Δ/mo (₹)"
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            />
            <input
              type="number"
              value={deltaSipInr}
              onChange={(e) => setDeltaSipInr(e.target.value)}
              placeholder="Extra SIP/mo (₹)"
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            />
            <Button type="submit" size="sm">Simulate</Button>
          </form>
          {scenarioRes && (
            <div className="text-xs space-y-1 text-slate-600 dark:text-slate-300 pt-2">
              <p>Simulated Monthly Surplus: <strong>{formatPaise(scenarioRes.simulatedMonthlySurplusPaise)}</strong> ({scenarioRes.simulatedSavingsRatePercent}%)</p>
              <p>5-Year Wealth Impact: <strong>{formatPaise(scenarioRes.fiveYearWealthDeltaPaise)}</strong> (Read-only simulation)</p>
            </div>
          )}
        </Card>
      </div>

      {/* Education */}
      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-emerald-600" /> Financial Education Library
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {education.map((lesson) => (
            <button
              key={lesson.id}
              type="button"
              onClick={() => setSelectedLesson(lesson)}
              className="text-left rounded-lg border border-slate-200 dark:border-slate-700 p-4 space-y-1.5 hover:border-indigo-400 dark:hover:border-indigo-500 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-indigo-600">{lesson.category}</span>
                <span className="text-xs text-slate-400">{lesson.readTimeMinutes} min read</span>
              </div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">{lesson.title}</p>
              <p className="text-xs text-slate-600 dark:text-slate-400">{lesson.summary}</p>
              <div className="pt-1 flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                <span>Read guide</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </button>
          ))}
        </div>
      </Card>

      {/* Education Reader Modal */}
      {selectedLesson && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSelectedLesson(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1e1e] p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <Badge variant="neutral">{selectedLesson.category}</Badge>
                  <span className="text-xs text-slate-400">{selectedLesson.readTimeMinutes} min read</span>
                </div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-2">
                  {selectedLesson.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLesson(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-600"
                aria-label="Close article"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {selectedLesson.summary}
            </p>

            {Array.isArray(selectedLesson.keyTakeaways) && selectedLesson.keyTakeaways.length > 0 && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Key Actionable Takeaways
                </p>
                <ul className="space-y-2">
                  {selectedLesson.keyTakeaways.map((point: string, i: number) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <Button size="sm" onClick={() => setSelectedLesson(null)}>
                Got it
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
