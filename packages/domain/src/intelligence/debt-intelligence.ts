export interface DebtFacilityInput {
  id: string;
  name: string;
  outstandingPaise: number;
  annualInterestRate: number;
  emiPaise: number;
}

export interface DebtIntelligenceReport {
  totalDebtPaise: number;
  totalMonthlyEmiPaise: number;
  debtToIncomePercent: number;
  highCostDebts: DebtFacilityInput[];
  avalancheOrder: DebtFacilityInput[];
  snowballOrder: DebtFacilityInput[];
  recommendedStrategy: 'AVALANCHE' | 'SNOWBALL' | 'DEBT_FREE';
  insights: string[];
}

export function analyzeDebtIntelligence(
  loans: DebtFacilityInput[],
  unpaidCreditCardPaise: number,
  monthlyIncomePaise: number
): DebtIntelligenceReport {
  const facilities: DebtFacilityInput[] = loans.filter((l) => l.outstandingPaise > 0);
  if (unpaidCreditCardPaise > 0) {
    facilities.push({
      id: 'cc_revolving',
      name: 'Credit Card Revolving Balance',
      outstandingPaise: unpaidCreditCardPaise,
      annualInterestRate: 36,
      emiPaise: Math.round(unpaidCreditCardPaise * 0.05),
    });
  }

  const totalDebtPaise = facilities.reduce((s, f) => s + f.outstandingPaise, 0);
  const totalMonthlyEmiPaise = facilities.reduce((s, f) => s + f.emiPaise, 0);
  const debtToIncomePercent = monthlyIncomePaise > 0
    ? Math.round((totalMonthlyEmiPaise / monthlyIncomePaise) * 1000) / 10
    : 0;

  const highCostDebts = facilities.filter((f) => f.annualInterestRate >= 14);
  const avalancheOrder = [...facilities].sort((a, b) => b.annualInterestRate - a.annualInterestRate);
  const snowballOrder = [...facilities].sort((a, b) => a.outstandingPaise - b.outstandingPaise);

  const recommendedStrategy: DebtIntelligenceReport['recommendedStrategy'] =
    facilities.length === 0 ? 'DEBT_FREE' : highCostDebts.length > 0 ? 'AVALANCHE' : 'SNOWBALL';

  const insights: string[] = [];
  if (facilities.length === 0) {
    insights.push('Zero active debt facilities. Every rupee of surplus can go toward emergency reserves and wealth creation.');
  } else {
    if (highCostDebts.length > 0) {
      insights.push(`Prioritize ${avalancheOrder[0].name} (${avalancheOrder[0].annualInterestRate}% APR) via Avalanche payoff to stop interest leakage.`);
    }
    if (debtToIncomePercent > 40) {
      insights.push(`EMI burden is ${debtToIncomePercent}% of monthly income, above the 40% safe threshold.`);
    }
  }

  return {
    totalDebtPaise,
    totalMonthlyEmiPaise,
    debtToIncomePercent,
    highCostDebts,
    avalancheOrder,
    snowballOrder,
    recommendedStrategy,
    insights,
  };
}
