import React, { useEffect, useState } from 'react';
import { BrainCircuit, Send, ShieldAlert, CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import { api, formatPaise } from '../lib/api.js';
import { Card } from '../components/ui/Card.js';
import { Button } from '../components/ui/Button.js';
import { Badge } from '../components/ui/Badge.js';

export const PersonalCfoView: React.FC = () => {
  const [briefing, setBriefing] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getCfoBriefing()
      .then((data) => setBriefing(data))
      .catch((err) => setError(err?.message || 'Failed to load Personal CFO briefing'))
      .finally(() => setLoading(false));
  }, []);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setAsking(true);
    setError(null);
    try {
      const res = await api.askCfo(question.trim());
      setAnswer(res);
    } catch (err: any) {
      setError(err?.message || 'Could not evaluate CFO question');
    } finally {
      setAsking(false);
    }
  };

  if (loading) {
    return <div className="p-6 text-sm text-slate-500">Computing Personal CFO financial health briefing...</div>;
  }

  const score = briefing?.health_score;
  const actions = briefing?.action_plan || [];

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      <div>
        <h1 className="heading-4 sm:heading-3 tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
          <BrainCircuit className="w-6 h-6 text-indigo-600" /> Personal CFO & Decision Intelligence
        </h1>
        <p className="caption-1 text-slate-500 dark:text-slate-400 mt-1">
          Deterministic 8-tier capital allocation hierarchy, explainable Financial Health Score, and guarded Q&A.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/30 p-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Health Score & Pillars */}
      {score && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Financial Health Score</p>
              <div className="flex items-baseline gap-3 mt-1">
                <span className="text-4xl font-bold text-slate-900 dark:text-white tabular-nums">
                  {score.totalScore}
                </span>
                <span className="text-sm text-slate-500">/ 100</span>
                <Badge variant={score.totalScore >= 65 ? 'success' : 'warning'}>{score.grade}</Badge>
              </div>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500">Guilt-Free Pool</p>
              <p className="text-lg font-bold text-emerald-600 tabular-nums">
                {formatPaise(briefing?.guilt_free_paise ?? 0)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {score.pillars.map((p: any) => (
              <div key={p.pillar} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                <div className="flex justify-between items-center text-xs font-semibold text-slate-900 dark:text-white">
                  <span>{p.pillar}</span>
                  <span className="tabular-nums">{p.score}/{p.maxScore}</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">{p.rationale}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Decision Q&A Console */}
      <Card className="p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Ask Your Personal CFO</h2>
        <form onSubmit={handleAsk} className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder='e.g. "Can I afford ₹25,000 phone?" or "Should I prepay my loan or invest in SIP?"'
            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
          />
          <Button type="submit" disabled={asking}>
            <Send className="w-4 h-4 mr-1.5" /> {asking ? 'Analyzing...' : 'Ask CFO'}
          </Button>
        </form>

        {answer && (
          <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/20 p-4 space-y-2">
            <div className="flex items-center gap-2">
              {answer.verdict === 'APPROVED' && <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
              {answer.verdict === 'CAUTION' && <AlertTriangle className="w-5 h-5 text-amber-600" />}
              {answer.verdict === 'DEFER' && <ShieldAlert className="w-5 h-5 text-rose-600" />}
              {answer.verdict === 'INFO' && <Info className="w-5 h-5 text-indigo-600" />}
              <span className="text-sm font-bold text-slate-900 dark:text-white">{answer.headline}</span>
              <Badge variant="neutral">{answer.verdict}</Badge>
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-300">{answer.narrative}</p>
            <p className="text-[11px] text-slate-500">
              {answer.disclaimer} • Provider: {answer.provider} • Verified: {String(answer.consistency_verified)}
            </p>
          </div>
        )}
      </Card>

      {/* 8-Tier Action Plan */}
      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">8-Tier Capital Allocation Priority Plan</h2>
        {actions.length === 0 ? (
          <p className="text-sm text-slate-500">All 8 capital tiers are balanced and healthy.</p>
        ) : (
          <div className="space-y-2">
            {actions.map((a: any, idx: number) => (
              <div key={idx} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-indigo-600">
                    Tier {a.tier}: {a.tierName}
                  </p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">{a.title}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{a.rationale}</p>
                </div>
                <Badge variant={a.priority === 'CRITICAL' ? 'warning' : 'neutral'}>{a.priority}</Badge>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
