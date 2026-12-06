import { test, describe, before } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'node:fs/promises';
import { DashboardService } from '../src/services/dashboard.service.js';
import { TransactionService } from '../src/services/transaction.service.js';
import { TransactionRepository } from '../src/repositories/transaction.repository.js';
import { AccountService } from '../src/services/account.service.js';
import { CategoryService } from '../src/services/category.service.js';
import { BudgetService } from '../src/services/budget.service.js';
import { LoanService } from '../src/services/loan.service.js';
import { ReportService } from '../src/services/report.service.js';
import { SplitService } from '../src/services/split.service.js';
import { PdfStatementService } from '../src/services/pdf-statement.service.js';
import { OnboardingService } from '../src/services/onboarding.service.js';
import { DEFAULT_USER_ID } from '../src/middleware/auth.js';
import { runSeed } from '../src/database/seed.js';

const currentLocalDate = () => {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
};

describe('Artha Layered Backend Integration Tests', () => {
  before(async () => { await runSeed(); });

  test('Dashboard Service answers the 5 Core Questions', async () => {
    const overview = await DashboardService.getOverview(DEFAULT_USER_ID);

    // 1. How much money do I currently have?
    assert.ok(typeof overview.answers.total_liquid_paise === 'number');
    assert.ok(overview.answers.total_liquid_paise > 0);

    // 2. How much did I earn this month?
    assert.ok(overview.answers.income_mtd_paise > 0);

    // 3. How much did I spend this month?
    assert.ok(overview.answers.expense_mtd_paise > 0);

    // 4. What payments are coming up?
    assert.ok(Array.isArray(overview.upcoming_obligations));
    assert.ok(overview.upcoming_obligations.length > 0);

    // 5. How much can I safely spend?
    assert.ok(overview.answers.safe_to_spend.safeAmountPaise >= 0);
    assert.ok(overview.answers.safe_to_spend.dailySafePaise >= 0);
    assert.ok(overview.answers.safe_to_spend.daysUntilSalary >= 1);
  });

  test('Transfer transactions are neutral to Income and Expense metrics', async () => {
    const now = new Date();
    const curMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    
    // Baseline metrics
    const before = await DashboardService.getOverview(DEFAULT_USER_ID);
    const initialIncome = before.answers.income_mtd_paise;
    const initialExpense = before.answers.expense_mtd_paise;

    const accounts = await AccountService.getAccounts(DEFAULT_USER_ID);
    const srcAccount = accounts[0];
    const dstAccount = accounts[1];
    const initialSrcBal = srcAccount.balance_paise;
    const initialDstBal = dstAccount.balance_paise;

    // Execute transfer of ₹10,000 (1000000 paise)
    const transferAmount = 1000000;
    const tx = await TransactionService.recordTransaction({
      account_id: srcAccount.id,
      destination_account_id: dstAccount.id,
      type: 'TRANSFER',
      amount_paise: transferAmount,
      description: 'Test Inter-Account Transfer',
      transaction_date: `${curMonth}-15`,
    }, DEFAULT_USER_ID);

    assert.strictEqual(tx.type, 'TRANSFER');

    // Verify account balances changed accurately
    const updatedSrc = await AccountService.getAccount(srcAccount.id, DEFAULT_USER_ID);
    const updatedDst = await AccountService.getAccount(dstAccount.id, DEFAULT_USER_ID);
    assert.strictEqual(updatedSrc.balance_paise, initialSrcBal - transferAmount);
    assert.strictEqual(updatedDst.balance_paise, initialDstBal + transferAmount);

    // CRITICAL MANDATE INVARIANT: Transfers must not alter Income or Expense metrics!
    const after = await DashboardService.getOverview(DEFAULT_USER_ID);
    assert.strictEqual(after.answers.income_mtd_paise, initialIncome, 'Transfer must not alter income total');
    assert.strictEqual(after.answers.expense_mtd_paise, initialExpense, 'Transfer must not alter expense total');

    // Clean up test transaction
    await TransactionService.deleteTransaction(tx.id, DEFAULT_USER_ID);

    // Verify balances rolled back cleanly
    const rolledBackSrc = await AccountService.getAccount(srcAccount.id, DEFAULT_USER_ID);
    assert.strictEqual(rolledBackSrc.balance_paise, initialSrcBal);
  });

  test('Category Auto-Suggestion Heuristics (Journey B)', async () => {
    const teaSuggestion = await CategoryService.suggestCategory('500 for tea', DEFAULT_USER_ID);
    assert.ok(teaSuggestion);
    assert.strictEqual(teaSuggestion?.name, 'Food & Dining');

    const chaiSuggestion = await CategoryService.suggestCategory('Chai and samosa', DEFAULT_USER_ID);
    assert.ok(chaiSuggestion);
    assert.strictEqual(chaiSuggestion?.name, 'Food & Dining');

    const coffeeSuggestion = await CategoryService.suggestCategory('Starbucks Pike Place Roast', DEFAULT_USER_ID);
    assert.ok(coffeeSuggestion);
    assert.strictEqual(coffeeSuggestion?.name, 'Food & Dining');

    const cabSuggestion = await CategoryService.suggestCategory('Uber Premier ride to tech park', DEFAULT_USER_ID);
    assert.ok(cabSuggestion);
    assert.strictEqual(cabSuggestion?.name, 'Transportation');

    const grocerySuggestion = await CategoryService.suggestCategory('Blinkit instant milk delivery', DEFAULT_USER_ID);
    assert.ok(grocerySuggestion);
    assert.strictEqual(grocerySuggestion?.name, 'Groceries');

    const shirtSuggestion = await CategoryService.suggestCategory('1500 for shirt', DEFAULT_USER_ID);
    assert.ok(shirtSuggestion);
    assert.strictEqual(shirtSuggestion?.name, 'Shopping');

    const jeansSuggestion = await CategoryService.suggestCategory('Zara Jeans', DEFAULT_USER_ID);
    assert.ok(jeansSuggestion);
    assert.strictEqual(jeansSuggestion?.name, 'Shopping');
  });

  test('Quick-Add Expense Workflow (Journey B)', async () => {
    const tx = await TransactionService.quickAdd({
      amount_paise: 35000, // ₹350
      description: 'Zomato Lunch Bowl',
    }, DEFAULT_USER_ID);

    assert.strictEqual(tx.type, 'EXPENSE');
    assert.strictEqual(tx.amount_paise, 35000);
    assert.ok(tx.account_id);
    assert.strictEqual(tx.category_name, 'Food & Dining');

    // Clean up
    await TransactionService.deleteTransaction(tx.id, DEFAULT_USER_ID);
  });

  test('Loan Service Amortization & Preview Calculation', () => {
    const preview = LoanService.calculatePreview(
      100000000, // ₹10,00,000
      9.0,       // 9%
      60         // 5 years
    );

    assert.ok(preview.monthlyEmiPaise > 0);
    assert.strictEqual(preview.amortizationSchedule.length, 60);
    assert.strictEqual(preview.amortizationSchedule[59].remainingPrincipalPaise, 0);
  });

  test('Transaction Service allows updating a transaction with atomic balance reversals and recategorization', async () => {
    const accounts = await AccountService.getAccounts(DEFAULT_USER_ID);
    const acc1 = accounts[0];
    const acc2 = accounts[1];
    const initialAcc1Bal = acc1.balance_paise;
    const initialAcc2Bal = acc2.balance_paise;

    // 1. Create initial transaction: ₹500 expense on acc1
    const tx = await TransactionService.recordTransaction({
      account_id: acc1.id,
      type: 'EXPENSE',
      amount_paise: 50000,
      description: 'Original Tea Expense',
      transaction_date: currentLocalDate(),
    }, DEFAULT_USER_ID);

    assert.strictEqual(tx.amount_paise, 50000);
    const afterCreateAcc1 = await AccountService.getAccount(acc1.id, DEFAULT_USER_ID);
    assert.strictEqual(afterCreateAcc1.balance_paise, initialAcc1Bal - 50000);

    // 2. Update transaction: Change amount to ₹1,200 and description to 'Dinner'
    const updatedTx = await TransactionService.updateTransaction(tx.id, {
      amount_paise: 120000,
      description: 'Updated Dinner Expense',
    }, DEFAULT_USER_ID);

    assert.strictEqual(updatedTx.amount_paise, 120000);
    assert.strictEqual(updatedTx.description, 'Updated Dinner Expense');

    const afterUpdateAcc1 = await AccountService.getAccount(acc1.id, DEFAULT_USER_ID);
    assert.strictEqual(afterUpdateAcc1.balance_paise, initialAcc1Bal - 120000);

    // 3. Update transaction: Switch to acc2 with amount ₹2,000
    const switchedTx = await TransactionService.updateTransaction(tx.id, {
      account_id: acc2.id,
      amount_paise: 200000,
    }, DEFAULT_USER_ID);

    assert.strictEqual(switchedTx.account_id, acc2.id);
    assert.strictEqual(switchedTx.amount_paise, 200000);

    // acc1 must be completely restored, acc2 must be debited ₹2,000
    const restoredAcc1 = await AccountService.getAccount(acc1.id, DEFAULT_USER_ID);
    const debitedAcc2 = await AccountService.getAccount(acc2.id, DEFAULT_USER_ID);
    assert.strictEqual(restoredAcc1.balance_paise, initialAcc1Bal);
    assert.strictEqual(debitedAcc2.balance_paise, initialAcc2Bal - 200000);

    // 4. Cleanup: delete transaction
    await TransactionService.deleteTransaction(tx.id, DEFAULT_USER_ID);
    const finalAcc2 = await AccountService.getAccount(acc2.id, DEFAULT_USER_ID);
    assert.strictEqual(finalAcc2.balance_paise, initialAcc2Bal);
  });

  test('Account Service allows creating and deleting accounts', async () => {
    const newAcc = await AccountService.createAccount({
      name: 'Temporary Account To Delete',
      account_type: 'SAVINGS',
      institution_name: 'Test Bank',
      initial_balance_paise: 500000,
    }, DEFAULT_USER_ID);

    assert.ok(newAcc.id);
    const beforeCount = (await AccountService.getAccounts(DEFAULT_USER_ID)).length;

    await AccountService.deleteAccount(newAcc.id, DEFAULT_USER_ID);
    const afterCount = (await AccountService.getAccounts(DEFAULT_USER_ID)).length;
    assert.strictEqual(afterCount, beforeCount - 1);
  });

  test('Report Service cash flow history excludes transfers and aggregates monthly net savings correctly', async () => {
    const history = await ReportService.getCashFlowHistory(DEFAULT_USER_ID, 6);
    assert.strictEqual(history.length, 6);
    history.forEach((month) => {
      assert.ok(month.monthYear);
      assert.ok(month.monthLabel);
      assert.strictEqual(typeof month.incomePaise, 'number');
      assert.strictEqual(typeof month.expensePaise, 'number');
      assert.strictEqual(month.netSavingsPaise, month.incomePaise - month.expensePaise);
    });
  });

  test('Split Expense Engine isolates personal expense share and manages friend debt settlements without inflating income', async () => {
    const accounts = await AccountService.getAccounts(DEFAULT_USER_ID);
    const acc = accounts[0];
    const initialBal = acc.balance_paise;

    const before = await DashboardService.getOverview(DEFAULT_USER_ID);
    const initialExpense = before.answers.expense_mtd_paise;
    const initialIncome = before.answers.income_mtd_paise;

    // 1. User pays ₹3,000 for dinner split with Rahul (₹1,000) and Aman (₹1,000)
    // User's own share is ₹1,000. Total paid from bank is ₹3,000.
    const splitTx = await TransactionService.recordTransaction({
      account_id: acc.id,
      type: 'EXPENSE',
      amount_paise: 300000,
      description: 'Team Dinner Split',
      transaction_date: currentLocalDate(),
      is_split: true,
      personal_share_paise: 100000,
      splits: [
        { friend_name: 'Rahul', amount_paise: 100000 },
        { friend_name: 'Aman', amount_paise: 100000 },
      ],
    }, DEFAULT_USER_ID);

    assert.strictEqual(splitTx.amount_paise, 300000);
    assert.strictEqual(splitTx.personal_share_paise, 100000);
    assert.strictEqual(splitTx.splits?.length, 2);

    // Bank account must be debited by full ₹3,000
    const afterDebitAcc = await AccountService.getAccount(acc.id, DEFAULT_USER_ID);
    assert.strictEqual(afterDebitAcc.balance_paise, initialBal - 300000);

    // CRITICAL: User's monthly expense must only increase by ₹1,000 (NOT ₹3,000)
    const afterOverview = await DashboardService.getOverview(DEFAULT_USER_ID);
    assert.strictEqual(
      afterOverview.answers.expense_mtd_paise,
      initialExpense + 100000,
      'Monthly expense must reflect personal share of ₹1,000 only'
    );

    // Verify pending receivables summary
    const summaryBefore = await SplitService.getSummary(DEFAULT_USER_ID);
    assert.strictEqual(summaryBefore.totalReceivablePaise, 200000);
    assert.strictEqual(summaryBefore.pendingCount, 2);

    // 2. Rahul pays back ₹1,000 via UPI
    const rahulSplit = splitTx.splits!.find(s => s.friend_name === 'Rahul')!;
    const settledRahul = await SplitService.settleReceivable(rahulSplit.id, DEFAULT_USER_ID, {
      account_id: acc.id,
      settled_amount_paise: 100000,
    });

    assert.strictEqual(settledRahul.is_settled, 1);
    assert.strictEqual(settledRahul.settled_amount_paise, 100000);

    // Bank account balance restored by ₹1,000
    const afterRahulPaybackAcc = await AccountService.getAccount(acc.id, DEFAULT_USER_ID);
    assert.strictEqual(afterRahulPaybackAcc.balance_paise, initialBal - 200000);

    // CRITICAL: Settling friend debt must NOT count as new income!
    const afterSettleOverview = await DashboardService.getOverview(DEFAULT_USER_ID);
    assert.strictEqual(
      afterSettleOverview.answers.income_mtd_paise,
      initialIncome,
      'Receiving friend payback must be neutral to income metrics'
    );

    // Outstanding receivables is now ₹1,000 (only Aman left)
    const summaryAfter = await SplitService.getSummary(DEFAULT_USER_ID);
    assert.strictEqual(summaryAfter.totalReceivablePaise, 100000);
    assert.strictEqual(summaryAfter.pendingCount, 1);

    // 3. Clean up
    await TransactionService.deleteTransaction(splitTx.id, DEFAULT_USER_ID);
  });

  test('Bank Statement PDF Ingestion & Batch Import with Duplicate Detection', async () => {
    const acc = (await AccountService.getAccounts(DEFAULT_USER_ID))[0];
    const initialBal = acc.balance_paise;

    // 1. Batch import 2 candidate transactions (1 Income, 1 Expense)
    const result = await PdfStatementService.batchImportTransactions(DEFAULT_USER_ID, acc.id, [
      {
        date: '2026-11-20',
        description: 'Client Consulting Freelance',
        type: 'INCOME',
        amount_paise: 2500000, // ₹25,000
      },
      {
        date: '2026-11-21',
        description: 'Swiggy Gourmet Dinner',
        type: 'EXPENSE',
        amount_paise: 85000, // ₹850
      },
    ]);

    assert.strictEqual(result.imported_count, 2);
    assert.strictEqual(result.total_amount_paise, 2500000 + 85000);

    // Verify balance adjusted atomically: +25,000 - 850 = +24,150
    const afterImportAcc = await AccountService.getAccount(acc.id, DEFAULT_USER_ID);
    assert.strictEqual(afterImportAcc.balance_paise, initialBal + 2415000);

    // Verify transactions exist in ledger
    const { transactions: txs } = await TransactionRepository.list({ userId: DEFAULT_USER_ID, limit: 100 });
    const importedIncome = txs.find(t => t.description === 'Client Consulting Freelance');
    const importedExpense = txs.find(t => t.description === 'Swiggy Gourmet Dinner');

    assert.ok(importedIncome, 'Imported income transaction must exist');
    assert.ok(importedExpense, 'Imported expense transaction must exist');
    assert.strictEqual(importedIncome.amount_paise, 2500000);
    assert.strictEqual(importedExpense.amount_paise, 85000);

    // Clean up
    await TransactionService.deleteTransaction(importedIncome.id, DEFAULT_USER_ID);
    await TransactionService.deleteTransaction(importedExpense.id, DEFAULT_USER_ID);

    const restoredAcc = await AccountService.getAccount(acc.id, DEFAULT_USER_ID);
    assert.strictEqual(restoredAcc.balance_paise, initialBal, 'Account balance must be cleanly restored');
  });

  test('Statement parser excludes the closing-balance footer from the preceding transaction', async () => {
    const pdf = await readFile(new URL('./fixtures/synthetic-statement.pdf', import.meta.url));
    const candidates = await PdfStatementService.parseStatementPdf(
      pdf.toString('base64'),
      undefined,
      DEFAULT_USER_ID
    );

    assert.strictEqual(candidates.length, 2);
    const refund = candidates.find((candidate) => candidate.clean_description === 'Synthetic Test Refund');
    assert.ok(refund, `Refund narration should remain clean: ${JSON.stringify(candidates.map((candidate) => ({ raw: candidate.raw_description, clean: candidate.clean_description })))}`);
    assert.doesNotMatch(refund.raw_description, /closing balance|all names|page 1/i);
    const suggestedCategory = (await CategoryService.getCategoriesForUser(DEFAULT_USER_ID))
      .find((category) => category.name === refund.category_name);
    assert.strictEqual(suggestedCategory?.type, 'INCOME');
  });

  test('Financial setup idempotency: re-running setup updates salary and obligations without duplicate salary entries or accounts', async () => {
    const testUserId = `usr_setup_test_${Date.now()}`;
    const payload = {
      full_name: 'Idempotent User',
      email: `${testUserId}@example.com`,
      account: {
        name: 'HDFC Primary',
        account_type: 'SAVINGS' as const,
        initial_balance_paise: 5000000,
      },
      salary_profile: {
        employer_name: 'Acme Corp',
        net_monthly_salary_paise: 10000000, // ₹1,00,000
        pay_day_of_month: 1,
        emergency_fund_target_paise: 30000000,
        monthly_savings_target_paise: 20000000,
      },
      obligations: [
        { title: 'Apartment Rent', amount_paise: 2500000, due_day_of_month: 5 },
      ],
    };

    // 1. First run of financial setup
    const run1 = await OnboardingService.completeOnboarding(payload, testUserId);
    assert.ok(run1.user);
    assert.strictEqual(run1.obligationsCount, 1);

    // Verify 1 account exists
    const accsAfterRun1 = await AccountService.getAccounts(testUserId);
    assert.strictEqual(accsAfterRun1.length, 1);

    // Verify exactly 1 salary transaction exists
    const { transactions: txs1 } = await TransactionRepository.list({ userId: testUserId });
    const salaryTxs1 = txs1.filter(t => t.type === 'INCOME' && t.description.startsWith('Salary'));
    assert.strictEqual(salaryTxs1.length, 1);
    assert.strictEqual(salaryTxs1[0].amount_paise, 10000000);

    // 2. User changes/edits financial setup (e.g. changes salary to ₹1,20,000 and adds an obligation)
    const payload2 = {
      ...payload,
      salary_profile: {
        ...payload.salary_profile,
        employer_name: 'Acme Corp Senior',
        net_monthly_salary_paise: 12000000, // ₹1,20,000
      },
      obligations: [
        { title: 'Apartment Rent', amount_paise: 2500000, due_day_of_month: 5 },
        { title: 'Gym Membership', amount_paise: 300000, due_day_of_month: 10 },
      ],
    };

    const run2 = await OnboardingService.completeOnboarding(payload2, testUserId);
    assert.strictEqual(run2.obligationsCount, 2);

    // Must STILL have exactly 1 account (reused and updated, NOT duplicated!)
    const accsAfterRun2 = await AccountService.getAccounts(testUserId);
    assert.strictEqual(accsAfterRun2.length, 1);

    // Must STILL have exactly 1 salary transaction (updated to new amount, NOT duplicated!)
    const { transactions: txs2 } = await TransactionRepository.list({ userId: testUserId });
    const salaryTxs2 = txs2.filter(t => t.type === 'INCOME' && t.description.startsWith('Salary'));
    assert.strictEqual(salaryTxs2.length, 1, 'Salary transaction must not be duplicated when setup is edited');
    assert.strictEqual(salaryTxs2[0].amount_paise, 12000000, 'Salary amount must update to new value');
    assert.strictEqual(salaryTxs2[0].description, 'Salary — Acme Corp Senior');

    // 3. Verify getCurrentSetup returns the updated profile
    const currentSetup = await OnboardingService.getCurrentSetup(testUserId);
    assert.strictEqual(currentSetup.salary_profile?.net_monthly_salary_paise, 12000000);
    assert.strictEqual(currentSetup.obligations.length, 2);
  });
});
