import type { CashIntelligenceReport } from './cash-intelligence.js';
import type { DebtIntelligenceReport } from './debt-intelligence.js';
import type { WealthIntelligenceReport } from './wealth-intelligence.js';
import type { RiskIntelligenceReport } from './risk-intelligence.js';
import type { GoalIntelligenceReport } from './goal-intelligence.js';

export interface ScorePillar {
  pillar: string;
  score: number;
  maxScore: number;
  rationale: string;
}

export interface FinancialHealthScoreResult {
  totalScore: number;
  grade: 'EXCELLENT' | 'STRONG' | 'FAIR' | 'FRAGILE';
  pillars: ScorePillar[];
}

export function computeFinancialHealthScore(input: {
  cash: CashIntelligenceReport;
  debt: DebtIntelligenceReport;
  wealth: WealthIntelligenceReport;
  risk: RiskIntelligenceReport;
  goals: GoalIntelligenceReport;
}): FinancialHealthScoreResult {
  // 1. Cashflow & Savings (25 pts)
  let cashScore = 5;
  if (!input.cash.isNegativeCashFlow) {
    cashScore = Math.min(25, Math.round(10 + Math.min(30, Math.max(0, input.cash.savingsRatePercent)) * 0.5));
  }

  // 2. Emergency & Risk Protection (25 pts)
  let riskScore = Math.round((Math.min(100, input.risk.emergencyCoveragePercent) / 100) * 15);
  if (input.risk.healthCoverageAdequate) riskScore += 5;
  if (input.risk.termLifeAdequate) riskScore += 5;

  // 3. Debt Health (20 pts)
  let debtScore = 20;
  if (input.debt.totalDebtPaise > 0) {
    debtScore = Math.max(0, Math.round(20 - input.debt.debtToIncomePercent * 0.3 - input.debt.highCostDebts.length * 4));
  }

  // 4. Wealth & Diversification (15 pts)
  let wealthScore = 0;
  if (input.wealth.totalInvestmentPaise > 0) {
    wealthScore = 10;
    if (Math.abs(input.wealth.rebalanceDriftPercent) <= 15) wealthScore += 3;
    if (input.wealth.concentrationAlerts.length === 0) wealthScore += 2;
  }

  // 5. Goals Alignment (15 pts)
  let goalScore = 5;
  if (input.goals.totalGoals > 0) {
    goalScore = Math.round((input.goals.onTrackCount / input.goals.totalGoals) * 15);
  }

  const pillars: ScorePillar[] = [
    {
      pillar: 'Cashflow & Savings',
      score: cashScore,
      maxScore: 25,
      rationale: `Savings rate ${input.cash.savingsRatePercent}% (${input.cash.isNegativeCashFlow ? 'deficit' : 'surplus'})`,
    },
    {
      pillar: 'Emergency & Protection',
      score: riskScore,
      maxScore: 25,
      rationale: `Emergency ${input.risk.emergencyCoveragePercent}%, Health ${input.risk.healthCoverageAdequate ? 'OK' : 'Gap'}, Term ${input.risk.termLifeAdequate ? 'OK' : 'Gap'}`,
    },
    {
      pillar: 'Debt Efficiency',
      score: debtScore,
      maxScore: 20,
      rationale: input.debt.totalDebtPaise === 0 ? 'Debt free' : `DTI ${input.debt.debtToIncomePercent}%, ${input.debt.highCostDebts.length} high-APR facility`,
    },
    {
      pillar: 'Wealth & Allocation',
      score: wealthScore,
      maxScore: 15,
      rationale: input.wealth.totalInvestmentPaise > 0 ? `Equity ${input.wealth.equityPercent}% vs ${input.wealth.targetEquityPercent}% target` : 'No investments yet',
    },
    {
      pillar: 'Goals Trajectory',
      score: goalScore,
      maxScore: 15,
      rationale: input.goals.totalGoals > 0 ? `${input.goals.onTrackCount}/${input.goals.totalGoals} goals on track` : 'No goals configured',
    },
  ];

  const totalScore = pillars.reduce((s, p) => s + p.score, 0);
  const grade: FinancialHealthScoreResult['grade'] =
    totalScore >= 80 ? 'EXCELLENT' : totalScore >= 65 ? 'STRONG' : totalScore >= 45 ? 'FAIR' : 'FRAGILE';

  return { totalScore, grade, pillars };
}
