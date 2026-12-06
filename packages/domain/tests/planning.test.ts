import { describe, test } from 'node:test';
import assert from 'node:assert';
import { IndianTaxCalculator } from '../src/planning/indian-tax.js';
import { PlanningEngine } from '../src/planning/fire-and-scenarios.js';

describe('Phase 7 — Indian Tax, FIRE & Non-Mutating Scenario Simulator', () => {
  test('FY 2025-26 New Regime grants 87A rebate up to ₹12L taxable income (₹12.75L salaried gross)', () => {
    const res = IndianTaxCalculator.compareRegimes({
      fiscalYear: 'FY_2025_26',
      annualGrossIncomePaise: 127500000, // ₹12,75,000
      isSalaried: true,
      deduction80CPaise: 0,
      deduction80DPaise: 0,
      nps80Ccd1bPaise: 0,
      hraExemptionPaise: 0,
      homeLoanInterest24bPaise: 0,
    });
    assert.strictEqual(res.newRegime.taxableIncomePaise, 120000000);
    assert.strictEqual(res.newRegime.totalTaxPaise, 0);
    assert.strictEqual(res.recommendedRegime, 'NEW');
  });

  test('Old Regime wins when large 80C + HRA + 24b deductions are claimed at ₹18L income', () => {
    const res = IndianTaxCalculator.compareRegimes({
      fiscalYear: 'FY_2025_26',
      annualGrossIncomePaise: 180000000, // ₹18L
      isSalaried: true,
      deduction80CPaise: 15000000,
      deduction80DPaise: 5000000,
      nps80Ccd1bPaise: 5000000,
      hraExemptionPaise: 30000000,
      homeLoanInterest24bPaise: 20000000,
    });
    assert.strictEqual(res.recommendedRegime, 'OLD');
    assert.ok(res.taxSavingsPaise > 0);
  });

  test('FIRE simulation & non-mutating scenario simulator compute deterministic outputs', () => {
    const fire = PlanningEngine.simulateFire({
      currentAge: 30,
      retirementAge: 50,
      monthlyExpensePaise: 6000000, // ₹60k/mo
      currentInvestedCorpusPaise: 200000000, // ₹20L
      monthlySipPaise: 5000000, // ₹50k/mo
    });
    assert.strictEqual(fire.yearsToRetirement, 20);
    assert.ok(fire.conservativeFireTargetPaise > fire.leanFireTargetPaise);
    assert.ok(fire.projectedCorpusAtRetirementPaise > 200000000);

    const scen = PlanningEngine.simulateScenario({
      baselineMonthlyIncomePaise: 15000000,
      baselineMonthlyExpensePaise: 6000000,
      baselineMonthlyEmiPaise: 2000000,
      baselineMonthlySipPaise: 3000000,
      deltaMonthlyExpensePaise: -1000000,
      deltaMonthlySipPaise: 1000000,
    });
    assert.strictEqual(scen.mutatedDatabase, false);
    assert.strictEqual(scen.simulatedMonthlySurplusPaise, 8000000);
    assert.ok(scen.fiveYearWealthDeltaPaise > 60000000);
  });
});
