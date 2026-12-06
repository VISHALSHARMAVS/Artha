import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SafeToSpendCalculator,
  LoanCalculator,
  BudgetEngine,
} from '../src/index.js';

describe('Phase 1C — Independent Financial Integrity Fixtures', () => {
  describe('1. Guilt-Free Spending & Essential Living Protection', () => {
    test('Example A: protects unpaid essential living expenses from liquid cash (never fabricates discretionary cash)', () => {
      // Bank Cash: ₹80,000, Existing Emergency Reserve: ₹50,000, Rent: ₹20,000,
      // Essential Living Expenses: ₹30,000 (₹0 paid MTD), Salary: ₹1,00,000, SIP: ₹10,000.
      // Required cash = 50,000 (reserve) + 20,000 (rent) + 30,000 (unpaid essentials) = ₹1,00,000 > ₹80,000 cash!
      // Therefore UnencumberedCash = ₹0, RemainingGuiltFree = ₹0 (must NOT report ₹10,000 guilt-free while essentials are unfunded!).
      const out = SafeToSpendCalculator.calculate({
        isSetupComplete: true,
        grossLiquidAssetsPaise: 8000000,
        existingEmergencyReservePaise: 5000000,
        emergencyReserveBufferPaise: 30000000,
        monthlySalaryPaise: 10000000,
        essentialLivingExpensesPaise: 3000000,
        essentialSpentMtdPaise: 0,
        discretionarySpentMtdPaise: 0,
        plannedInvestmentsPaise: 1000000,
        upcomingObligations: [
          { id: '1', title: 'Rent', amountPaise: 2000000, dueDate: '2026-12-10', daysRemaining: 4 },
        ],
        nextSalaryDate: '2026-12-31',
        currentDate: '2026-12-06',
      });

      assert.strictEqual(out.monthlyGuiltFreeAllocationPaise, 4000000);
      assert.strictEqual(out.remainingEssentialLivingPaise, 3000000);
      assert.strictEqual(out.availableSpendingPoolPaise, 0);
      assert.strictEqual(out.guiltFreePaise, 0);
      assert.strictEqual(out.status, 'DEFICIT');
    });

    test('Example A with essential expenses partially paid (₹15k paid) and completely paid (₹30k paid)', () => {
      // Partially paid ₹15,000 -> remaining essentials = ₹15,000. Cash left after ₹50k reserve + ₹20k rent = ₹10k < ₹15k -> ₹0 guilt-free.
      const partial = SafeToSpendCalculator.calculate({
        isSetupComplete: true,
        grossLiquidAssetsPaise: 8000000,
        existingEmergencyReservePaise: 5000000,
        monthlySalaryPaise: 10000000,
        essentialLivingExpensesPaise: 3000000,
        essentialSpentMtdPaise: 1500000,
        discretionarySpentMtdPaise: 0,
        plannedInvestmentsPaise: 1000000,
        upcomingObligations: [
          { id: '1', title: 'Rent', amountPaise: 2000000, dueDate: '2026-12-10', daysRemaining: 4 },
        ],
        nextSalaryDate: '2026-12-31',
        currentDate: '2026-12-06',
      });
      assert.strictEqual(partial.remainingEssentialLivingPaise, 1500000);
      assert.strictEqual(partial.guiltFreePaise, 0);

      // Completely paid ₹30,000 -> remaining essentials = ₹0. Cash left after ₹50k reserve + ₹20k rent = ₹10k -> ₹10k guilt-free!
      const paid = SafeToSpendCalculator.calculate({
        isSetupComplete: true,
        grossLiquidAssetsPaise: 8000000,
        existingEmergencyReservePaise: 5000000,
        monthlySalaryPaise: 10000000,
        essentialLivingExpensesPaise: 3000000,
        essentialSpentMtdPaise: 3000000,
        discretionarySpentMtdPaise: 500000, // ₹5,000 discretionary spent MTD
        plannedInvestmentsPaise: 1000000,
        upcomingObligations: [
          { id: '1', title: 'Rent', amountPaise: 2000000, dueDate: '2026-12-10', daysRemaining: 4 },
        ],
        nextSalaryDate: '2026-12-31',
        currentDate: '2026-12-06',
      });
      assert.strictEqual(paid.remainingEssentialLivingPaise, 0);
      // Monthly allocation = 40,000 - 5,000 discretionary spent = 35,000; cash = 10,000 -> min(35k, 10k) = 10,000
      assert.strictEqual(paid.guiltFreePaise, 1000000);
      assert.ok(paid.status !== 'DEFICIT');
    });

    test('does not double-deduct emergency reserve when held in a separate excluded account', () => {
      const out = SafeToSpendCalculator.calculate({
        isSetupComplete: true,
        grossLiquidAssetsPaise: 8000000,
        existingEmergencyReservePaise: 5000000,
        emergencyReserveHeldSeparately: true, // Held in excluded FD/Investment account
        monthlySalaryPaise: 10000000,
        essentialLivingExpensesPaise: 3000000,
        essentialSpentMtdPaise: 0,
        upcomingObligations: [
          { id: '1', title: 'Rent', amountPaise: 2000000, dueDate: '2026-12-10', daysRemaining: 4 },
        ],
        nextSalaryDate: '2026-12-31',
        currentDate: '2026-12-06',
      });
      // Liquid checking cash (80k) - Rent (20k) - Unpaid Essentials (30k) = 30k! Reserve is NOT deducted from checking cash.
      assert.strictEqual(out.breakdown.protectedReservesPaise, 0);
      assert.strictEqual(out.availableSpendingPoolPaise, 3000000);
    });
  });

  describe('2. Independent Loan Fixtures (8%, 12%, 15%, Lump-Sum, Modes, Negative Amort)', () => {
    test('matches independent EMI & amortization fixtures at 8%, 12%, and 15%', () => {
      // 1) ₹10,00,000 at 8% for 120 months: r = 0.08/12 = 0.0066666667
      // Independent formula: 1000000 * r * (1+r)^120 / ((1+r)^120 - 1) = ₹12,132.76 => 1213276 paise
      const emi8 = LoanCalculator.calculateEMI({ principalPaise: 100000000, annualInterestRatePercent: 8, tenureMonths: 120 });
      assert.strictEqual(emi8, 1213276);

      // 2) ₹5,00,000 at 12% for 12 months: r = 0.01
      // Independent formula: 500000 * 0.01 * (1.01^12) / (1.01^12 - 1) = ₹44,424.39 => 4442439 paise
      const emi12 = LoanCalculator.calculateEMI({ principalPaise: 50000000, annualInterestRatePercent: 12, tenureMonths: 12 });
      assert.strictEqual(emi12, 4442439);

      // 3) ₹2,00,000 at 15% for 24 months: r = 0.0125
      // Independent formula: 200000 * 0.0125 * (1.0125^24) / (1.0125^24 - 1) = ₹9,697.33 => 969733 paise
      const emi15 = LoanCalculator.calculateEMI({ principalPaise: 20000000, annualInterestRatePercent: 15, tenureMonths: 24 });
      assert.strictEqual(emi15, 969733);
    });

    test('supports lump-sum prepayment with TENURE_REDUCTION vs EMI_REDUCTION', () => {
      const tenureRed = LoanCalculator.simulateLumpSumPrepayment(
        { principalPaise: 50000000, annualInterestRatePercent: 12, tenureMonths: 12 },
        10000000, // ₹1,00,000 lump sum
        'TENURE_REDUCTION'
      );
      assert.ok(tenureRed.newTenureMonths < 12);
      assert.strictEqual(tenureRed.newEmiPaise, 4442439);
      assert.ok(tenureRed.interestSavedPaise > 0);

      const emiRed = LoanCalculator.simulateLumpSumPrepayment(
        { principalPaise: 50000000, annualInterestRatePercent: 12, tenureMonths: 12 },
        10000000,
        'EMI_REDUCTION'
      );
      assert.strictEqual(emiRed.newTenureMonths, 12);
      assert.ok(emiRed.newEmiPaise < 4442439);
      assert.ok(emiRed.interestSavedPaise > 0);
    });

    test('flags negative amortization when actual EMI is below monthly interest', () => {
      const state = LoanCalculator.calculateHistoricalState({
        originalPrincipalPaise: 100000000, // ₹10L
        annualInterestRatePercent: 12, // ₹10,000/mo interest
        tenureMonths: 120,
        firstEmiDate: '2026-01-05',
        asOfDate: '2026-02-10',
        actualEmiPaise: 800000, // ₹8,000 < ₹10,000 interest
      });
      assert.strictEqual(state.negativeAmortization, true);
      assert.ok(state.estimatedOutstandingPaise > 100000000);
    });
  });

  describe('3. BudgetEngine Mode Separation (HISTORICAL, CURRENT, FUTURE)', () => {
    test('uses distinct projection logic for HISTORICAL, CURRENT, and FUTURE modes', () => {
      const hist = BudgetEngine.evaluate({
        limitPaise: 1000000,
        spentPaise: 600000,
        dayOfMonth: 5,
        daysInMonth: 30,
        mode: 'HISTORICAL',
      });
      assert.strictEqual(hist.projectedSpendPaise, 600000);
      assert.strictEqual(hist.status, 'ON_TRACK');

      const future = BudgetEngine.evaluate({
        limitPaise: 1000000,
        spentPaise: 0,
        dayOfMonth: 1,
        daysInMonth: 31,
        mode: 'FUTURE',
      });
      assert.strictEqual(future.projectedSpendPaise, 1000000);
      assert.strictEqual(future.status, 'ON_TRACK');
    });
  });
});
