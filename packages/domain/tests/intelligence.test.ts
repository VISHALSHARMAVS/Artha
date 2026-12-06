import { describe, test } from 'node:test';
import assert from 'node:assert';
import { FinancialIntelligenceEngine } from '../src/intelligence/index.js';

describe('Phase 5 — Deterministic Financial Intelligence Engine', () => {
  test('scores strong debt-free saver as EXCELLENT/STRONG with explainable pillars', () => {
    const report = FinancialIntelligenceEngine.analyze({
      cash: {
        monthlyIncomePaise: 15000000, // ₹1.5L
        monthlyExpensePaise: 7000000, // ₹70k
        essentialLivingExpensesPaise: 4500000,
        fixedObligationsPaise: 0,
        liquidCashPaise: 40000000, // ₹4L (>6m essential)
      },
      loans: [],
      unpaidCreditCardPaise: 0,
      creditCardLimitPaise: 30000000,
      age: 30,
      riskAppetite: 'MODERATE',
      holdings: [
        { id: '1', name: 'Nifty 50', assetClass: 'MUTUAL_FUND', currentValuePaise: 70000000 },
        { id: '2', name: 'PPF', assetClass: 'PPF', currentValuePaise: 35000000 },
      ],
      risk: {
        monthlyEssentialExpensePaise: 4500000,
        liquidEmergencyPaise: 40000000,
        annualGrossIncomePaise: 180000000,
        dependentsCount: 1,
        healthInsuranceCoverPaise: 100000000,
        termLifeCoverPaise: 2500000000,
      },
      goals: [
        {
          id: 'g1',
          title: 'Retirement',
          priority: 'ESSENTIAL',
          status: 'ON_TRACK',
          monthlySipPaise: 3000000,
          requiredMonthlySipPaise: 2500000,
          shortfallPaise: 0,
        },
      ],
      recentTransactions: [],
    });

    assert.ok(report.healthScore.totalScore >= 85);
    assert.strictEqual(report.healthScore.grade, 'EXCELLENT');
    assert.strictEqual(report.healthScore.pillars.length, 5);
    assert.strictEqual(report.debt.recommendedStrategy, 'DEBT_FREE');
  });

  test('flags negative cashflow, toxic debt, credit utilization >30%, and insurance gaps', () => {
    const report = FinancialIntelligenceEngine.analyze({
      cash: {
        monthlyIncomePaise: 6000000,
        monthlyExpensePaise: 7500000,
        essentialLivingExpensesPaise: 4000000,
        fixedObligationsPaise: 2500000,
        liquidCashPaise: 2000000,
      },
      loans: [
        { id: 'l1', name: 'Personal Loan', outstandingPaise: 50000000, annualInterestRate: 16.5, emiPaise: 1800000 },
      ],
      unpaidCreditCardPaise: 15000000,
      creditCardLimitPaise: 20000000,
      age: 35,
      riskAppetite: 'CONSERVATIVE',
      holdings: [],
      risk: {
        monthlyEssentialExpensePaise: 4000000,
        liquidEmergencyPaise: 2000000,
        annualGrossIncomePaise: 72000000,
        dependentsCount: 2,
        healthInsuranceCoverPaise: 0,
        termLifeCoverPaise: 0,
      },
      goals: [],
      recentTransactions: [],
    });

    assert.strictEqual(report.cash.isNegativeCashFlow, true);
    assert.strictEqual(report.debt.recommendedStrategy, 'AVALANCHE');
    assert.ok(report.debt.highCostDebts.length >= 1);
    assert.ok(report.behavioural.creditUtilizationPercent > 30);
    assert.strictEqual(report.risk.healthCoverageAdequate, false);
    assert.strictEqual(report.risk.termLifeAdequate, false);
    assert.strictEqual(report.healthScore.grade, 'FRAGILE');
  });
});
