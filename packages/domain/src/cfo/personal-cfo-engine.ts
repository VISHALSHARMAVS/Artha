import type { FullIntelligenceReport } from '../intelligence/index.js';

export interface CfoRecommendation {
  tier: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  tierName: string;
  priority: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  title: string;
  rationale: string;
  monthlyTargetPaise?: number;
}

export interface CfoDecisionResponse {
  verdict: 'APPROVED' | 'CAUTION' | 'DEFER' | 'INFO';
  headline: string;
  deterministicSummary: string;
  keyFiguresInr: Record<string, number>;
  recommendations: CfoRecommendation[];
  disclaimer: string;
}

const EDUCATION_DISCLAIMER =
  'Educational financial planning guidance based on your recorded figures. Not SEBI-registered investment advice.';

export class PersonalCfoEngine {
  /**
   * Generates an ordered action plan following the 8-tier Personal CFO hierarchy.
   */
  static generateActionPlan(
    report: FullIntelligenceReport,
    guiltFreeBalancePaise: number
  ): CfoRecommendation[] {
    const recs: CfoRecommendation[] = [];

    // Tier 1: Essential Living & Cashflow Stability
    if (report.cash.isNegativeCashFlow) {
      recs.push({
        tier: 1,
        tierName: 'Essential Living & Cashflow',
        priority: 'CRITICAL',
        title: 'Eliminate Monthly Cashflow Deficit',
        rationale: `Monthly outflows exceed income by ₹${Math.round(Math.abs(report.cash.monthlySurplusPaise) / 100).toLocaleString('en-IN')}. Protect essentials and pause discretionary spend.`,
        monthlyTargetPaise: Math.abs(report.cash.monthlySurplusPaise),
      });
    }

    // Tier 2: High-APR / Revolving Debt (>14%)
    if (report.debt.highCostDebts.length > 0) {
      const top = report.debt.avalancheOrder[0];
      recs.push({
        tier: 2,
        tierName: 'Toxic & High-APR Debt',
        priority: 'CRITICAL',
        title: `Clear ${top.name} (${top.annualInterestRate}% APR)`,
        rationale: `High-interest debt compounds faster than typical market returns. Allocate surplus to clear ₹${Math.round(top.outstandingPaise / 100).toLocaleString('en-IN')} via Avalanche payoff.`,
        monthlyTargetPaise: top.emiPaise,
      });
    }

    // Tier 3: Emergency Reserve
    if (report.risk.emergencyCoveragePercent < 100 && report.risk.recommendedEmergencyFundPaise > 0) {
      const gap = Math.max(0, report.risk.recommendedEmergencyFundPaise - Math.round((report.risk.emergencyCoveragePercent / 100) * report.risk.recommendedEmergencyFundPaise));
      recs.push({
        tier: 3,
        tierName: 'Emergency Reserve (6 Months)',
        priority: report.risk.emergencyCoveragePercent < 50 ? 'CRITICAL' : 'HIGH',
        title: 'Fund 6-Month Emergency Runway',
        rationale: `Your emergency fund is ${report.risk.emergencyCoveragePercent}% funded. Build ₹${Math.round(gap / 100).toLocaleString('en-IN')} in liquid savings/sweep FD.`,
      });
    }

    // Tier 4: Risk Protection (Health & Term Life)
    if (!report.risk.healthCoverageAdequate || !report.risk.termLifeAdequate) {
      recs.push({
        tier: 4,
        tierName: 'Insurance & Family Protection',
        priority: 'HIGH',
        title: 'Close Health & Term Life Cover Gaps',
        rationale: !report.risk.healthCoverageAdequate
          ? `Health cover is below the ₹${Math.round(report.risk.recommendedHealthCoverPaise / 10000000)}L benchmark.`
          : 'Secure pure term life protection (12x annual income) for your dependents.',
      });
    }

    // Tier 5: Tax & Retirement Foundation
    if (report.cash.monthlySurplusPaise > 0 && report.wealth.totalInvestmentPaise === 0) {
      recs.push({
        tier: 5,
        tierName: 'Tax & Retirement Foundation',
        priority: 'MEDIUM',
        title: 'Start Core Index / PPF / NPS Allocation',
        rationale: 'Establish automated monthly investing toward long-term tax-efficient compounding.',
        monthlyTargetPaise: Math.round(report.cash.monthlySurplusPaise * 0.4),
      });
    }

    // Tier 6: Goal SIP Alignment
    if (report.goals.atRiskCount > 0) {
      recs.push({
        tier: 6,
        tierName: 'Goal SIP Funding',
        priority: 'MEDIUM',
        title: `Bridge ₹${Math.round(report.goals.sipGapPaise / 100).toLocaleString('en-IN')}/mo Goal SIP Gap`,
        rationale: `${report.goals.atRiskCount} goal(s) need higher monthly SIPs to stay on schedule.`,
        monthlyTargetPaise: report.goals.sipGapPaise,
      });
    }

    // Tier 7: Portfolio Rebalance
    if (Math.abs(report.wealth.rebalanceDriftPercent) >= 10 && report.wealth.totalInvestmentPaise > 0) {
      recs.push({
        tier: 7,
        tierName: 'Asset Allocation & Rebalancing',
        priority: 'LOW',
        title: `Rebalance Equity (${report.wealth.equityPercent}% vs ${report.wealth.targetEquityPercent}% target)`,
        rationale: 'Direct new SIP inflows toward underweight asset classes rather than triggering unnecessary exit loads/taxes.',
      });
    }

    // Tier 8: Guilt-Free Capital
    if (guiltFreeBalancePaise > 0 && !report.cash.isNegativeCashFlow && report.debt.highCostDebts.length === 0) {
      recs.push({
        tier: 8,
        tierName: 'Guilt-Free Discretionary Pool',
        priority: 'LOW',
        title: `Enjoy ₹${Math.round(guiltFreeBalancePaise / 100).toLocaleString('en-IN')} Guilt-Free`,
        rationale: 'Mandatory obligations and essential buffers are protected; spend this pool freely.',
      });
    }

    return recs;
  }

  /**
   * Evaluates a natural-language financial decision question deterministically.
   */
  static evaluateQuestion(
    question: string,
    report: FullIntelligenceReport,
    guiltFreeBalancePaise: number
  ): CfoDecisionResponse {
    const q = question.toLowerCase();
    const recommendations = this.generateActionPlan(report, guiltFreeBalancePaise);
    const guiltFreeInr = Math.round(guiltFreeBalancePaise / 100);
    const surplusInr = Math.round(report.cash.monthlySurplusPaise / 100);

    // 1. Purchase affordability check ("buy", "afford", "spend", "phone", "laptop", "car", "trip")
    const amountMatch = q.match(/(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|l|lakh|lakhs|cr)?/i);
    if (amountMatch && /\b(buy|afford|spend|purchase|phone|laptop|trip|vacation|bike|car|watch)\b/i.test(q)) {
      let amountInr = parseFloat(amountMatch[1].replace(/,/g, ''));
      const unit = (amountMatch[2] || '').toLowerCase();
      if (unit === 'k') amountInr *= 1000;
      else if (unit === 'l' || unit.startsWith('lakh')) amountInr *= 100000;
      else if (unit === 'cr') amountInr *= 10000000;

      const amountPaise = Math.round(amountInr * 100);
      if (report.cash.isNegativeCashFlow) {
        return {
          verdict: 'DEFER',
          headline: `Defer ₹${Math.round(amountInr).toLocaleString('en-IN')} purchase — monthly cashflow is negative`,
          deterministicSummary: `Your monthly deficit is ₹${Math.abs(surplusInr).toLocaleString('en-IN')} and guilt-free pool is ₹${guiltFreeInr.toLocaleString('en-IN')}. Deferring protects essential living needs.`,
          keyFiguresInr: { requestedPurchaseInr: Math.round(amountInr), guiltFreeInr, monthlySurplusInr: surplusInr },
          recommendations: recommendations.slice(0, 3),
          disclaimer: EDUCATION_DISCLAIMER,
        };
      }

      if (amountPaise <= guiltFreeBalancePaise) {
        return {
          verdict: 'APPROVED',
          headline: `Affordable within your ₹${guiltFreeInr.toLocaleString('en-IN')} guilt-free pool`,
          deterministicSummary: `Spending ₹${Math.round(amountInr).toLocaleString('en-IN')} leaves ₹${Math.round((guiltFreeBalancePaise - amountPaise) / 100).toLocaleString('en-IN')} in your guilt-free pool without touching essentials, obligations, or emergency reserves.`,
          keyFiguresInr: {
            requestedPurchaseInr: Math.round(amountInr),
            guiltFreeInr,
            remainingGuiltFreeInr: Math.round((guiltFreeBalancePaise - amountPaise) / 100),
          },
          recommendations: recommendations.slice(0, 3),
          disclaimer: EDUCATION_DISCLAIMER,
        };
      }

      const monthsNeeded = surplusInr > 0 ? Math.ceil((amountInr - guiltFreeInr) / Math.max(1, surplusInr)) : null;
      return {
        verdict: 'CAUTION',
        headline: `Exceeds current guilt-free pool (₹${guiltFreeInr.toLocaleString('en-IN')})`,
        deterministicSummary: monthsNeeded
          ? `This ₹${Math.round(amountInr).toLocaleString('en-IN')} purchase exceeds your current guilt-free balance by ₹${Math.round(amountInr - guiltFreeInr).toLocaleString('en-IN')}. Saving your monthly surplus (~₹${surplusInr.toLocaleString('en-IN')}/mo) funds it in ~${monthsNeeded} month(s).`
          : `This ₹${Math.round(amountInr).toLocaleString('en-IN')} purchase exceeds your current guilt-free balance of ₹${guiltFreeInr.toLocaleString('en-IN')}.`,
        keyFiguresInr: { requestedPurchaseInr: Math.round(amountInr), guiltFreeInr, monthlySurplusInr: surplusInr },
        recommendations: recommendations.slice(0, 3),
        disclaimer: EDUCATION_DISCLAIMER,
      };
    }

    // 2. Debt prepay vs invest
    if (/\b(prepay|loan|emi|debt|invest|sip)\b/i.test(q)) {
      const topDebt = report.debt.avalancheOrder[0];
      if (!topDebt) {
        return {
          verdict: 'INFO',
          headline: 'You are debt-free — prioritize emergency reserves & goal SIPs',
          deterministicSummary: `With ₹0 debt and a ${report.cash.savingsRatePercent}% savings rate, direct surplus toward your 6-month emergency fund (${report.risk.emergencyCoveragePercent}% funded) and diversified goal SIPs.`,
          keyFiguresInr: { totalDebtInr: 0, monthlySurplusInr: surplusInr, healthScore: report.healthScore.totalScore },
          recommendations: recommendations.slice(0, 3),
          disclaimer: EDUCATION_DISCLAIMER,
        };
      }

      const highRate = topDebt.annualInterestRate >= 10.5;
      return {
        verdict: highRate ? 'APPROVED' : 'CAUTION',
        headline: highRate
          ? `Prepay ${topDebt.name} (${topDebt.annualInterestRate}% APR) before adding equity risk`
          : `Balanced split: ${topDebt.name} is ${topDebt.annualInterestRate}% APR`,
        deterministicSummary: highRate
          ? `Paying down ${topDebt.name} at ${topDebt.annualInterestRate}% gives a guaranteed risk-free return above most post-tax debt yields.`
          : `Once your 6-month emergency fund (${report.risk.emergencyCoveragePercent}% funded) is complete, splitting surplus between ${topDebt.name} prepayment and long-term index SIPs optimizes both certainty and compounding.`,
        keyFiguresInr: {
          topLoanOutstandingInr: Math.round(topDebt.outstandingPaise / 100),
          topLoanRatePct: topDebt.annualInterestRate,
          monthlySurplusInr: surplusInr,
        },
        recommendations: recommendations.slice(0, 3),
        disclaimer: EDUCATION_DISCLAIMER,
      };
    }

    // 3. General health / briefing query
    return {
      verdict: 'INFO',
      headline: `Financial Health Score: ${report.healthScore.totalScore}/100 (${report.healthScore.grade})`,
      deterministicSummary: `Monthly surplus is ₹${surplusInr.toLocaleString('en-IN')} (${report.cash.savingsRatePercent}% savings rate), emergency coverage is ${report.risk.emergencyCoveragePercent}%, and guilt-free spending pool is ₹${guiltFreeInr.toLocaleString('en-IN')}.`,
      keyFiguresInr: {
        healthScore: report.healthScore.totalScore,
        guiltFreeInr,
        monthlySurplusInr: surplusInr,
        emergencyCoveragePct: report.risk.emergencyCoveragePercent,
      },
      recommendations: recommendations.slice(0, 4),
      disclaimer: EDUCATION_DISCLAIMER,
    };
  }
}
