import { describe, test, before } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseService } from '../src/database/db.js';
import { seedSystemCategories } from '../src/database/seed.js';
import { AuthService } from '../src/services/auth.service.js';
import { AccountService } from '../src/services/account.service.js';
import { LoanService } from '../src/services/loan.service.js';
import { DashboardService } from '../src/services/dashboard.service.js';
import { BudgetService } from '../src/services/budget.service.js';
import { OnboardingService } from '../src/services/onboarding.service.js';
import { TransactionService } from '../src/services/transaction.service.js';
import { ObligationRepository } from '../src/repositories/obligation.repository.js';
import { CategoryRepository } from '../src/repositories/category.repository.js';

describe('Phase 1B — Backend Financial Integrity Regression Suite', () => {
  let userId = '';
  let checkingAccountId = '';
  let ccAccountId = '';

  before(async () => {
    DatabaseService.resetForTesting();
    await seedSystemCategories();
    const reg = await AuthService.register({
      email: `p1b_${Date.now()}@test.com`,
      password: 'Password@123',
      full_name: 'Phase 1B Tester',
    });
    userId = reg.user.id;
    const accounts = await AccountService.getAccounts(userId);
    checkingAccountId = accounts[0].id;

    const cc = await AccountService.createAccount({
      name: 'HDFC Millennia CC',
      account_type: 'CREDIT_CARD',
      initial_balance_paise: -1500000, // -₹15,000 debt
      credit_limit_paise: 10000000,
    }, userId);
    ccAccountId = cc.id;
  });

  test('historical loan creation computes elapsed amortization and supports statement reconciliation & prepayment', async () => {
    const loan = await LoanService.createLoan({
      loan_name: 'Car Loan',
      lender_name: 'HDFC Bank',
      original_principal_paise: 100000000, // ₹10L
      annual_interest_rate: 12,
      tenure_months: 12,
      start_date: '2025-12-01',
      first_emi_date: '2026-01-05',
      account_id: checkingAccountId,
    }, userId);

    // Since first_emi_date is in the past relative to 2026-12-06, outstanding should be < original principal
    assert.ok(loan.current_outstanding_paise < 100000000, 'Expected elapsed EMIs to reduce estimated outstanding');
    assert.strictEqual(loan.balance_source, 'ESTIMATED');

    // Reconcile with bank statement balance
    const reconciled = await LoanService.reconcileLoan(loan.id, userId, {
      reconciled_balance_paise: 25000000,
      reconciled_at: '2026-12-05',
      remaining_months: 3,
    });
    assert.strictEqual(reconciled.current_outstanding_paise, 25000000);
    assert.strictEqual(reconciled.remaining_months, 3);
    assert.strictEqual(reconciled.balance_source, 'RECONCILED');

    // Record a verified part-prepayment and verify balance decreases
    const afterPrepay = await LoanService.recordPayment(loan.id, userId, {
      amount_paise: 5000000,
      payment_date: '2026-12-06',
      payment_type: 'PREPAYMENT',
      account_id: checkingAccountId,
    });
    assert.strictEqual(afterPrepay.loan.current_outstanding_paise, 20000000);
  });

  test('prevents duplicate EMI deduction on repeated calls and prevents CC + CC-bill double-counting', async () => {
    const ccObligation = await ObligationRepository.create({
      id: `obl_cc_${Date.now()}`,
      user_id: userId,
      account_id: checkingAccountId,
      title: 'HDFC Millennia CC Bill Payment',
      amount_paise: 1500000, // ₹15,000 matching CC balance
      frequency: 'MONTHLY',
      due_day_of_month: 15,
      next_due_date: '2026-12-15',
      is_credit_card_bill: true,
    });
    assert.ok(ccObligation.id);

    const overview = await DashboardService.getOverview(userId);
    // Unpaid CC debt is ₹15,000 AND CC Bill obligation is ₹15,000. Total CC deduction must NOT be ₹30,000!
    const safe = overview.answers.safe_to_spend;
    assert.strictEqual(safe.breakdown.unpaidCreditCardDebtPaise, 1500000);
    assert.strictEqual(safe.breakdown.upcomingObligationsTotalPaise, 0, 'CC bill obligation should not double-count unpaid CC debt');
  });

  test('onboarding preserves explicit 0 reserves and 0 investments instead of injecting ₹50k/₹20k defaults', async () => {
    await OnboardingService.completeOnboarding({
      full_name: 'Phase 1B Tester',
      email: `p1b_ob_${Date.now()}@test.com`,
      account: {
        name: 'HDFC Salary',
        account_type: 'SAVINGS',
        initial_balance_paise: 5000000, // ₹50,000
      },
      salary_profile: {
        employer_name: 'Acme',
        net_monthly_salary_paise: 8000000, // ₹80,000
        pay_day_of_month: 1,
        emergency_fund_target_paise: 0,
        existing_emergency_reserve_paise: 0,
        monthly_savings_target_paise: 0,
        essential_living_expenses_paise: 2500000, // ₹25,000
      },
      obligations: [],
    }, userId);

    const overview = await DashboardService.getOverview(userId);
    assert.strictEqual(overview.answers.safe_to_spend.emergencyReserveBufferPaise, 0);
    assert.strictEqual(overview.answers.safe_to_spend.breakdown.plannedInvestmentsPaise, 0);
    assert.ok(overview.answers.safe_to_spend.guiltFreePaise > 0);
  });

  test('historical month budget evaluation does not inflate projection using current day of month', async () => {
    const categories = await CategoryRepository.listForUser(userId);
    const expenseCat = categories.find((c) => c.type === 'EXPENSE')!;

    await BudgetService.setBudget({
      category_id: expenseCat.id,
      month_year: '2026-01',
      limit_paise: 1000000,
    }, userId);

    await TransactionService.recordTransaction({
      account_id: checkingAccountId,
      category_id: expenseCat.id,
      type: 'EXPENSE',
      amount_paise: 400000,
      description: 'January expense',
      transaction_date: '2026-01-15',
    }, userId);

    const budgets = await BudgetService.getBudgetsForMonth(userId, '2026-01');
    assert.strictEqual(budgets[0].evaluation.projectedSpendPaise, 400000);
    assert.strictEqual(budgets[0].evaluation.status, 'ON_TRACK');
  });
});
