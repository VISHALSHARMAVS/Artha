import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LoanCalculator,
  SafeToSpendCalculator,
  BudgetEngine,
  DateIST,
} from '../src/index.js';

describe('Phase 1B — Financial Algorithm Regression Tests', () => {
  describe('IST Date & Month Boundary Helpers', () => {
    test('formats IST date without UTC day-shift near midnight', () => {
      // 2026-12-01 00:15:00 IST is 2026-11-30 18:45:00 UTC
      const istMidnight = new Date('2026-11-30T18:45:00.000Z');
      assert.strictEqual(DateIST.toDateString(istMidnight), '2026-12-01');
      assert.strictEqual(DateIST.toMonthYear(istMidnight), '2026-12');
    });

    test('handles month-end clamping for Jan 31 -> Feb 28/29', () => {
      assert.strictEqual(DateIST.addMonthsClamped('2025-01-31', 1), '2025-02-28');
      assert.strictEqual(DateIST.addMonthsClamped('2024-01-31', 1), '2024-02-29'); // leap year
      assert.strictEqual(DateIST.getLastDayOfMonth('2026-02'), '2026-02-28');
    });
  });

  describe('Historical Loan Amortization & Reconciliation', () => {
    test('calculates historical elapsed EMIs and remaining principal from first_emi_date', () => {
      // Independent fixture: ₹10,00,000 at 12% p.a. (1%/mo) for 12 months
      // EMI = 88,849 paise/100 => 8,884,879 paise (~₹88,849)
      // After 3 elapsed EMIs on 2026-01-05, 2026-02-05, 2026-03-05 (as of 2026-03-10):
      const state = LoanCalculator.calculateHistoricalState({
        originalPrincipalPaise: 100000000, // ₹10,00,000
        annualInterestRatePercent: 12,
        tenureMonths: 12,
        firstEmiDate: '2026-01-05',
        asOfDate: '2026-03-10',
      });

      assert.strictEqual(state.elapsedMonths, 3);
      assert.strictEqual(state.remainingMonths, 9);
      assert.ok(state.estimatedOutstandingPaise < 100000000);
      assert.ok(state.estimatedOutstandingPaise > 70000000 && state.estimatedOutstandingPaise < 80000000);
    });

    test('handles zero-interest historical loan accurately', () => {
      const state = LoanCalculator.calculateHistoricalState({
        originalPrincipalPaise: 12000000, // ₹1,20,000
        annualInterestRatePercent: 0,
        tenureMonths: 12,
        firstEmiDate: '2026-01-15',
        asOfDate: '2026-04-20',
      });
      assert.strictEqual(state.emiPaise, 1000000); // ₹10,000/mo
      assert.strictEqual(state.elapsedMonths, 4);
      assert.strictEqual(state.remainingMonths, 8);
      assert.strictEqual(state.estimatedOutstandingPaise, 8000000); // ₹80,000
    });
  });

  describe('Guilt-Free Spending & Essential Living Protection', () => {
    test('does not collapse guilt-free spending to 0 when emergency target is multi-month', () => {
      // User earns ₹1,00,000/mo, has ₹80,000 bank balance, ₹30,000 essential living expenses,
      // ₹20,000 upcoming rent/bills, ₹10,000 monthly SIP, and ₹3,00,000 multi-month emergency target (with ₹50,000 existing reserve).
      const out = SafeToSpendCalculator.calculate({
        isSetupComplete: true,
        grossLiquidAssetsPaise: 8000000, // ₹80,000
        existingEmergencyReservePaise: 5000000, // ₹50,000 already set aside in liquid
        emergencyReserveBufferPaise: 30000000, // ₹3,00,000 multi-month goal target (should NOT be deducted from current cash!)
        monthlySalaryPaise: 10000000, // ₹1,00,000
        essentialLivingExpensesPaise: 3000000, // ₹30,000
        essentialSpentMtdPaise: 3000000, // ₹30,000 essentials already paid MTD
        plannedInvestmentsPaise: 1000000, // ₹10,000
        upcomingObligations: [
          { id: '1', title: 'Rent', amountPaise: 2000000, dueDate: '2026-12-10', daysRemaining: 4 },
        ],
        nextSalaryDate: '2026-12-31',
        currentDate: '2026-12-06',
      });

      // Monthly guilt-free allocation = 1,00,000 - 30,000 - 20,000 - 10,000 = ₹40,000
      assert.strictEqual(out.monthlyGuiltFreeAllocationPaise, 4000000);
      // Remaining cash after ₹50,000 existing reserve & ₹20,000 rent = ₹10,000
      // So remaining guilt-free balance is capped by actual liquid cash (₹10,000), NOT ₹0 and NOT fabricated ₹40,000!
      assert.strictEqual(out.guiltFreePaise, 1000000);
      assert.ok(out.status !== 'DEFICIT');
    });

    test('preserves explicitly configured zero reserves and zero investments', () => {
      const out = SafeToSpendCalculator.calculate({
        isSetupComplete: true,
        grossLiquidAssetsPaise: 5000000,
        emergencyReserveBufferPaise: 0,
        existingEmergencyReservePaise: 0,
        plannedInvestmentsPaise: 0,
        monthlySalaryPaise: 6000000,
        essentialLivingExpensesPaise: 2000000,
        upcomingObligations: [],
        nextSalaryDate: '2026-12-31',
        currentDate: '2026-12-06',
      });

      assert.strictEqual(out.breakdown.protectedReservesPaise, 0);
      assert.strictEqual(out.breakdown.plannedInvestmentsPaise, 0);
      assert.strictEqual(out.monthlyGuiltFreeAllocationPaise, 4000000);
    });

    test('handles negative cash flow & never fabricates available spending money', () => {
      const out = SafeToSpendCalculator.calculate({
        isSetupComplete: true,
        grossLiquidAssetsPaise: 1500000, // ₹15,000
        monthlySalaryPaise: 4000000, // ₹40,000
        essentialLivingExpensesPaise: 2500000, // ₹25,000
        plannedInvestmentsPaise: 1000000, // ₹10,000 voluntary goal
        upcomingObligations: [
          { id: '1', title: 'Rent', amountPaise: 2000000, dueDate: '2026-12-10', daysRemaining: 4 },
        ],
        nextSalaryDate: '2026-12-31',
        currentDate: '2026-12-06',
      });

      assert.strictEqual(out.status, 'DEFICIT');
      assert.strictEqual(out.guiltFreePaise, 0);
      assert.strictEqual(out.availableSpendingPoolPaise, 0);
      assert.ok(out.goalRecommendation && out.goalRecommendation.length > 0);
    });

    test('supports irregular income without fixed salary day assumptions', () => {
      const out = SafeToSpendCalculator.calculate({
        isSetupComplete: true,
        incomeType: 'IRREGULAR',
        grossLiquidAssetsPaise: 12000000, // ₹1,20,000
        monthlySalaryPaise: 0, // irregular
        essentialLivingExpensesPaise: 3000000,
        upcomingObligations: [],
        nextSalaryDate: '2026-12-31',
        currentDate: '2026-12-06',
      });

      assert.strictEqual(out.isSetupComplete, true);
      assert.ok(out.guiltFreePaise > 0);
    });
  });

  describe('BudgetEngine Historical & Future Projections', () => {
    test('historical month uses full daysInMonth instead of current dayOfMonth', () => {
      const res = BudgetEngine.evaluate({
        limitPaise: 1000000,
        spentPaise: 600000,
        dayOfMonth: 30,
        daysInMonth: 30,
      });
      assert.strictEqual(res.projectedSpendPaise, 600000);
      assert.strictEqual(res.status, 'ON_TRACK');
    });
  });
});
