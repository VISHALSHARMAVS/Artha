export interface BehaviouralTransactionInput {
  date: string; // YYYY-MM-DD
  amountPaise: number;
  categoryName?: string | null;
  type: 'INCOME' | 'EXPENSE' | 'TRANSFER';
}

export interface BehaviouralIntelligenceReport {
  weekendSpendSharePercent: number;
  diningAndDeliverySharePercent: number;
  creditUtilizationPercent: number;
  signals: string[];
}

export function analyzeBehaviouralIntelligence(input: {
  transactions: BehaviouralTransactionInput[];
  creditCardDebtPaise: number;
  creditCardLimitPaise: number;
}): BehaviouralIntelligenceReport {
  const expenses = input.transactions.filter((t) => t.type === 'EXPENSE' && t.amountPaise > 0);
  const totalSpend = expenses.reduce((s, t) => s + t.amountPaise, 0);

  let weekendSpend = 0;
  let diningSpend = 0;
  for (const t of expenses) {
    const day = new Date(`${t.date}T00:00:00Z`).getUTCDay();
    if (day === 0 || day === 6) weekendSpend += t.amountPaise;
    if ((t.categoryName || '').toLowerCase().includes('food')) diningSpend += t.amountPaise;
  }

  const weekendSpendSharePercent = totalSpend > 0 ? Math.round((weekendSpend / totalSpend) * 1000) / 10 : 0;
  const diningAndDeliverySharePercent = totalSpend > 0 ? Math.round((diningSpend / totalSpend) * 1000) / 10 : 0;
  const creditUtilizationPercent = input.creditCardLimitPaise > 0
    ? Math.round((input.creditCardDebtPaise / input.creditCardLimitPaise) * 1000) / 10
    : 0;

  const signals: string[] = [];
  if (creditUtilizationPercent > 30) {
    signals.push(`Credit utilization is ${creditUtilizationPercent}% (>30%), which can weigh on CIBIL credit score.`);
  }
  if (weekendSpendSharePercent > 45 && expenses.length >= 4) {
    signals.push(`${weekendSpendSharePercent}% of your recent spending occurs on weekends; consider a weekend discretionary cap.`);
  }
  if (diningAndDeliverySharePercent > 25 && expenses.length >= 4) {
    signals.push(`Food & Dining accounts for ${diningAndDeliverySharePercent}% of tracked expenses.`);
  }

  return {
    weekendSpendSharePercent,
    diningAndDeliverySharePercent,
    creditUtilizationPercent,
    signals,
  };
}
