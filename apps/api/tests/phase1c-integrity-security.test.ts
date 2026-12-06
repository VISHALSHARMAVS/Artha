import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from '../src/server.js';
import { DatabaseService } from '../src/database/db.js';
import { seedSystemCategories } from '../src/database/seed.js';
import { AuthService } from '../src/services/auth.service.js';
import { AccountService } from '../src/services/account.service.js';
import { DashboardService } from '../src/services/dashboard.service.js';
import { LoanService } from '../src/services/loan.service.js';
import { TransactionService } from '../src/services/transaction.service.js';
import { BudgetService } from '../src/services/budget.service.js';
import { ObligationRepository } from '../src/repositories/obligation.repository.js';
import { CategoryRepository } from '../src/repositories/category.repository.js';
import { UserRepository } from '../src/repositories/user.repository.js';

let server: http.Server;
let baseUrl: string;

describe('Phase 1C — Multi-Card, Obligation Linkage, Refunds, Migration & Rate-Limit Suite', () => {
  let userId = '';
  let userToken = '';
  let bankId = '';
  let cardAId = '';
  let cardBId = '';

  before(async () => {
    DatabaseService.resetForTesting();
    await seedSystemCategories();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const reg = await AuthService.register({
      email: `p1c_${Date.now()}@test.com`,
      password: 'Password@123',
      full_name: 'Phase 1C User',
    });
    userId = reg.user.id;
    userToken = reg.token;
    bankId = (await AccountService.getAccounts(userId))[0].id;
    await AccountService.createAccount({
      name: 'HDFC Card A',
      account_type: 'CREDIT_CARD',
      initial_balance_paise: -1500000, // ₹15,000 total debt (₹10k billed + ₹5k unbilled)
      credit_limit_paise: 10000000,
    }, userId);
    await AccountService.createAccount({
      name: 'ICICI Card B',
      account_type: 'CREDIT_CARD',
      initial_balance_paise: 0, // ₹0 debt
      credit_limit_paise: 10000000,
    }, userId);
    const accs = await AccountService.getAccounts(userId);
    cardAId = accs.find((a) => a.name === 'HDFC Card A')!.id;
    cardBId = accs.find((a) => a.name === 'ICICI Card B')!.id;
  });

  after(() => {
    server.close();
  });

  test('per-card CC obligation linkage does not mask unrelated Card B bill with Card A debt', async () => {
    // Card A has ₹15,000 debt and a ₹10,000 linked CC bill (should cap Card A at ₹15,000, not ₹25,000).
    // Card B has ₹0 current balance, but a ₹8,000 linked CC bill due (must NOT be masked by Card A's ₹15k!).
    await ObligationRepository.create({
      id: `obl_card_a_${Date.now()}`,
      user_id: userId,
      account_id: bankId,
      linked_account_id: cardAId,
      title: 'HDFC Card A Statement Bill',
      amount_paise: 1000000,
      frequency: 'MONTHLY',
      due_day_of_month: 20,
      next_due_date: '2026-12-20',
      is_credit_card_bill: true,
    });
    await ObligationRepository.create({
      id: `obl_card_b_${Date.now()}`,
      user_id: userId,
      account_id: bankId,
      linked_account_id: cardBId,
      title: 'ICICI Card B Statement Bill',
      amount_paise: 800000,
      frequency: 'MONTHLY',
      due_day_of_month: 22,
      next_due_date: '2026-12-22',
      is_credit_card_bill: true,
    });

    const overview = await DashboardService.getOverview(userId);
    // Expected CC + CC-bill total = max(15k, 10k) + max(0, 8k) = 23,00,000 paise (₹23,000)
    const totalCcAndObl =
      overview.answers.safe_to_spend.breakdown.unpaidCreditCardDebtPaise +
      overview.answers.safe_to_spend.breakdown.upcomingObligationsTotalPaise;
    assert.strictEqual(totalCcAndObl, 2300000);
  });

  test('recording a loan EMI payment automatically advances its recurring obligation so it is not double-deducted', async () => {
    const loan = await LoanService.createLoan({
      loan_name: 'Bike Loan',
      lender_name: 'Bajaj',
      original_principal_paise: 12000000,
      annual_interest_rate: 0,
      tenure_months: 12,
      start_date: '2026-11-10',
      first_emi_date: '2026-12-10',
      account_id: bankId,
    }, userId);

    const beforeObls = (await ObligationRepository.listAll(userId)).filter((o) => o.title.includes('Bike Loan'));
    assert.strictEqual(beforeObls.length, 1);
    const dueBefore = beforeObls[0].next_due_date;

    await LoanService.recordPayment(loan.id, userId, {
      amount_paise: 1000000,
      payment_date: dueBefore,
      payment_type: 'EMI',
      account_id: bankId,
    });

    const afterObls = (await ObligationRepository.listAll(userId)).filter((o) => o.title.includes('Bike Loan'));
    assert.ok(afterObls[0].next_due_date > dueBefore, 'EMI payment must advance recurring obligation next_due_date');
  });

  test('refund transactions offset category spending instead of inflating monthly income', async () => {
    const cats = await CategoryRepository.listForUser(userId);
    const shoppingCat = cats.find((c) => c.name === 'Shopping')!;
    const month = '2026-05';

    await BudgetService.setBudget({ category_id: shoppingCat.id, month_year: month, limit_paise: 1000000 }, userId);
    await TransactionService.recordTransaction({
      account_id: bankId,
      category_id: shoppingCat.id,
      type: 'EXPENSE',
      amount_paise: 500000,
      description: 'Jacket order',
      transaction_date: `${month}-10`,
    }, userId);
    await TransactionService.recordTransaction({
      account_id: bankId,
      category_id: shoppingCat.id,
      type: 'INCOME',
      is_refund: true,
      amount_paise: 200000,
      description: 'Jacket partial refund',
      transaction_date: `${month}-12`,
    }, userId);

    const budgets = await BudgetService.getBudgetsForMonth(userId, month);
    const shopBudget = budgets.find((b) => b.category_id === shoppingCat.id)!;
    assert.strictEqual(shopBudget.spent_paise, 300000);
  });

  test('flags incomplete profile when essential_living_expenses_paise is null (unknown)', async () => {
    await UserRepository.upsertSalaryProfile({
      id: `sal_inc_${Date.now()}`,
      user_id: userId,
      employer_name: 'TechCo',
      net_monthly_salary_paise: 8000000,
      pay_day_of_month: 1,
      essential_living_expenses_paise: null,
    });
    const overview = await DashboardService.getOverview(userId);
    assert.strictEqual(overview.profile_status.needs_profile_review, true);
    assert.ok(overview.profile_status.missing_fields.includes('essential_living_expenses_paise'));
  });

  test('shared IP users on /auth/login are not locked out by another account brute-force', async () => {
    // Exhaust account-level limit for victim@test.com from shared IP 198.51.100.10
    for (let i = 0; i < 12; i++) {
      await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.10' },
        body: JSON.stringify({ email: 'victim@test.com', password: 'BadPassword1!' }),
      });
    }
    // Different user on the same shared office IP 198.51.100.10 must NOT be blocked at 12 requests
    const otherUserRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.10' },
      body: JSON.stringify({ email: 'innocent_colleague@test.com', password: 'BadPassword1!' }),
    });
    assert.notStrictEqual(otherUserRes.status, 429);
  });
});
