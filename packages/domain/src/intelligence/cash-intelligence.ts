export interface CashIntelligenceInput {
  monthlyIncomePaise: number;
  monthlyExpensePaise: number;
  essentialLivingExpensesPaise: number;
  fixedObligationsPaise: number;
  liquidCashPaise: number;
}

export interface CashIntelligenceReport {
  savingsRatePercent: number;
  fixedCostRatioPercent: number;
  emergencyRunwayMonths: number;
  isNegativeCashFlow: boolean;
  monthlySurplusPaise: number;
  insights: string[];
}

export function analyzeCashIntelligence(input: CashIntelligenceInput): CashIntelligenceReport {
  const income = Math.max(0, input.monthlyIncomePaise);
  const expense = Math.max(0, input.monthlyExpensePaise);
  const surplus = income - expense;
  const savingsRatePercent = income > 0 ? Math.round((surplus / income) * 1000) / 10 : 0;
  const fixedCostRatioPercent = income > 0
    ? Math.round(((input.fixedObligationsPaise + input.essentialLivingExpensesPaise) / income) * 1000) / 10
    : 0;

  const monthlyBurnBase = Math.max(
    1,
    input.essentialLivingExpensesPaise + input.fixedObligationsPaise,
    expense
  );
  const emergencyRunwayMonths = Math.round((Math.max(0, input.liquidCashPaise) / monthlyBurnBase) * 10) / 10;
  const isNegativeCashFlow = surplus < 0;

  const insights: string[] = [];
  if (isNegativeCashFlow) {
    insights.push(`Monthly expenses exceed income by ₹${(Math.abs(surplus) / 100).toFixed(0)}; pause non-essential outflows immediately.`);
  } else if (savingsRatePercent >= 20) {
    insights.push(`Strong savings rate of ${savingsRatePercent}% supports accelerated wealth compounding.`);
  } else if (income > 0) {
    insights.push(`Savings rate is ${savingsRatePercent}%; aim for at least 20% of net monthly income.`);
  }

  if (emergencyRunwayMonths < 3) {
    insights.push(`Liquid runway is ${emergencyRunwayMonths} months, below the 3-month minimum safety floor.`);
  }

  return {
    savingsRatePercent,
    fixedCostRatioPercent,
    emergencyRunwayMonths,
    isNegativeCashFlow,
    monthlySurplusPaise: surplus,
    insights,
  };
}
