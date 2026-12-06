import type { WealthAssetClass } from '../wealth.js';

export interface WealthHoldingInput {
  id: string;
  name: string;
  assetClass: WealthAssetClass;
  currentValuePaise: number;
}

export interface WealthIntelligenceReport {
  totalInvestmentPaise: number;
  equityPercent: number;
  debtPercent: number;
  goldPercent: number;
  targetEquityPercent: number;
  rebalanceDriftPercent: number;
  concentrationAlerts: Array<{ name: string; sharePercent: number }>;
  insights: string[];
}

export function analyzeWealthIntelligence(input: {
  age: number;
  riskAppetite: 'CONSERVATIVE' | 'MODERATE' | 'AGGRESSIVE';
  holdings: WealthHoldingInput[];
}): WealthIntelligenceReport {
  const total = input.holdings.reduce((s, h) => s + Math.max(0, h.currentValuePaise), 0);
  let equity = 0;
  let debt = 0;
  let gold = 0;

  for (const h of input.holdings) {
    const v = Math.max(0, h.currentValuePaise);
    if (h.assetClass === 'EQUITY' || h.assetClass === 'MUTUAL_FUND' || h.assetClass === 'ETF') equity += v;
    else if (h.assetClass === 'FD' || h.assetClass === 'RD' || h.assetClass === 'EPF' || h.assetClass === 'PPF' || h.assetClass === 'NPS') debt += v;
    else if (h.assetClass === 'GOLD') gold += v;
  }

  const equityPercent = total > 0 ? Math.round((equity / total) * 1000) / 10 : 0;
  const debtPercent = total > 0 ? Math.round((debt / total) * 1000) / 10 : 0;
  const goldPercent = total > 0 ? Math.round((gold / total) * 1000) / 10 : 0;

  const baseTarget = Math.max(20, Math.min(80, 100 - input.age));
  const riskAdj = input.riskAppetite === 'AGGRESSIVE' ? 10 : input.riskAppetite === 'CONSERVATIVE' ? -15 : 0;
  const targetEquityPercent = Math.max(15, Math.min(85, baseTarget + riskAdj));
  const rebalanceDriftPercent = Math.round((equityPercent - targetEquityPercent) * 10) / 10;

  const concentrationAlerts = total > 0
    ? input.holdings
        .map((h) => ({ name: h.name, sharePercent: Math.round((h.currentValuePaise / total) * 1000) / 10 }))
        .filter((h) => h.sharePercent > 35)
    : [];

  const insights: string[] = [];
  if (total === 0) {
    insights.push('No investment holdings tracked yet. Start systematic index/PPF investing once your emergency reserve is funded.');
  } else {
    if (Math.abs(rebalanceDriftPercent) >= 10) {
      insights.push(`Equity allocation (${equityPercent}%) differs from your ${targetEquityPercent}% target by ${Math.abs(rebalanceDriftPercent)} percentage points.`);
    }
    for (const c of concentrationAlerts) {
      insights.push(`Concentration risk: ${c.name} represents ${c.sharePercent}% of your portfolio (>35%).`);
    }
  }

  return {
    totalInvestmentPaise: total,
    equityPercent,
    debtPercent,
    goldPercent,
    targetEquityPercent,
    rebalanceDriftPercent,
    concentrationAlerts,
    insights,
  };
}
