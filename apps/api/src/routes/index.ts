import { Router } from 'express';
import { CardSyncController } from '../controllers/card-sync.controller.js';
import { AuthController } from '../controllers/auth.controller.js';
import { DashboardController } from '../controllers/dashboard.controller.js';
import { AccountController } from '../controllers/account.controller.js';
import { TransactionController } from '../controllers/transaction.controller.js';
import { CategoryController } from '../controllers/category.controller.js';
import { BudgetController } from '../controllers/budget.controller.js';
import { LoanController } from '../controllers/loan.controller.js';
import { ReportController } from '../controllers/report.controller.js';
import { SplitController } from '../controllers/split.controller.js';
import { StatementController } from '../controllers/statement.controller.js';
import { OnboardingController } from '../controllers/onboarding.controller.js';
import { WhatsAppController } from '../controllers/whatsapp.controller.js';
import { WealthController } from '../controllers/wealth.controller.js';
import { IntelligenceController } from '../controllers/intelligence.controller.js';
import { CfoController } from '../controllers/cfo.controller.js';
import { PlanningController } from '../controllers/planning.controller.js';
import { validateBody } from '../middleware/validate.js';
import { idempotencyMiddleware } from '../middleware/idempotency.js';
import {
  authIpRateLimiter,
  authAccountRateLimiter,
  pdfRateLimiter,
  whatsappRateLimiter,
  whatsappWebhookRateLimiter,
} from '../middleware/rate-limit.js';
import {
  RegisterSchema,
  LoginSchema,
  CreateAccountSchema,
  CreateTransactionSchema,
  UpdateTransactionSchema,
  QuickAddTransactionSchema,
  CreateBudgetSchema,
  CreateLoanSchema,
  UpdateLoanSchema,
  RecordLoanPaymentSchema,
  ReconcileLoanSchema,
  LoanPreviewSchema,
  SimulatePrepaymentSchema,
  CategorySuggestSchema,
  WhatsAppLinkSchema,
  WhatsAppSimulateSchema,
  ParseStatementSchema,
  BatchImportStatementSchema,
  OnboardingPayloadSchema,
  SettleSplitSchema,
  UpsertFinancialProfileSchema,
  CreateIncomeSourceSchema,
  CreateHoldingSchema,
  RecordAssetTransactionSchema,
  CreateGoalSchema,
  UpdateGoalSchema,
  CfoAskSchema,
  TaxCompareSchema,
  ScenarioSimulateSchema,
} from '@artha/domain';

export const router = Router();

// Authentication & Multi-User Management
router.post('/auth/register', authIpRateLimiter, validateBody(RegisterSchema), AuthController.register);
router.post('/auth/login', authIpRateLimiter, authAccountRateLimiter, validateBody(LoginSchema), AuthController.login);
router.post('/auth/logout', AuthController.logout);
router.get('/auth/me', AuthController.me);

// Dashboard overview
router.get('/dashboard/overview', DashboardController.getOverview);

// Accounts
router.get('/accounts', AccountController.list);
router.get('/accounts/:id', AccountController.getById);
router.post('/accounts', validateBody(CreateAccountSchema), AccountController.create);
router.delete('/accounts/:id', AccountController.delete);

// Card alert ingestion (scoped token only on ingest; account session on management)
router.post('/card-sync/ingest', whatsappRateLimiter, CardSyncController.ingest);
router.get('/card-sync/status', CardSyncController.status);
router.post('/card-sync/token', whatsappRateLimiter, CardSyncController.create);
router.delete('/card-sync/token', CardSyncController.revoke);
router.post('/card-sync/alerts/:id/dismiss', CardSyncController.dismiss);

// Transactions
router.get('/transactions', TransactionController.list);
router.post('/transactions/undo', TransactionController.undo);
router.get('/transactions/:id', TransactionController.getById);
router.post('/transactions', idempotencyMiddleware, validateBody(CreateTransactionSchema), TransactionController.create);
router.post('/transactions/quick-add', idempotencyMiddleware, validateBody(QuickAddTransactionSchema), TransactionController.quickAdd);
router.put('/transactions/:id', validateBody(UpdateTransactionSchema), TransactionController.update);
router.delete('/transactions/:id', TransactionController.delete);

// Splits & Friend Receivables
router.get('/splits', SplitController.list);
router.get('/splits/summary', SplitController.summary);
router.get('/splits/export', SplitController.exportCsv);
router.post('/splits/:id/settle', idempotencyMiddleware, validateBody(SettleSplitSchema), SplitController.settle);
router.delete('/splits/:id', SplitController.delete);

// Bank Statement PDF Import
router.post('/statements/parse-pdf', pdfRateLimiter, validateBody(ParseStatementSchema), StatementController.parsePdf);
router.post('/statements/batch-import', pdfRateLimiter, validateBody(BatchImportStatementSchema), StatementController.batchImport);

// Categories
router.get('/categories', CategoryController.list);
router.post('/categories/suggest', validateBody(CategorySuggestSchema), CategoryController.suggest);

// Budgets
router.get('/budgets', BudgetController.listForMonth);
router.post('/budgets', validateBody(CreateBudgetSchema), BudgetController.createOrUpdate);

// Loans & Debt
router.get('/loans', LoanController.list);
router.get('/loans/freedom-summary', LoanController.freedomSummary);
router.post('/loans/simulate-prepayment', validateBody(SimulatePrepaymentSchema), LoanController.simulatePrepayment);
router.get('/loans/:id/schedule', LoanController.getSchedule);
router.get('/loans/:id/payments', LoanController.listPayments);
router.post('/loans/:id/payments', idempotencyMiddleware, validateBody(RecordLoanPaymentSchema), LoanController.recordPayment);
router.post('/loans/:id/reconcile', validateBody(ReconcileLoanSchema), LoanController.reconcile);
router.put('/loans/:id', validateBody(UpdateLoanSchema), LoanController.update);
router.post('/loans/preview', validateBody(LoanPreviewSchema), LoanController.preview);
router.post('/loans', validateBody(CreateLoanSchema), LoanController.create);

// Reports
router.get('/reports/cash-flow', ReportController.getCashFlow);
router.get('/reports/category-breakdown', ReportController.getCategoryBreakdown);
router.get('/reports/export', ReportController.exportData);

// Journey A Onboarding
router.get('/onboarding/current', OnboardingController.getCurrent);
router.post('/onboarding', validateBody(OnboardingPayloadSchema), OnboardingController.submit);

// WhatsApp Expense Bot Integration & Webhooks
router.get('/webhooks/whatsapp', whatsappWebhookRateLimiter, WhatsAppController.verifyWebhook);
router.post('/webhooks/whatsapp', whatsappWebhookRateLimiter, WhatsAppController.handleWebhookMessage);
router.post('/whatsapp/link', whatsappRateLimiter, validateBody(WhatsAppLinkSchema), WhatsAppController.linkPhone);
router.post('/whatsapp/simulate', whatsappRateLimiter, validateBody(WhatsAppSimulateSchema), WhatsAppController.simulateMessage);
router.get('/whatsapp/status', WhatsAppController.getStatus);
router.get('/whatsapp/test-connection', WhatsAppController.testConnection);

// Phase 4: Wealth Foundation (Profile, Income Sources, Asset Holdings, Net Worth, Goals)
router.get('/wealth/profile', WealthController.getProfile);
router.put('/wealth/profile', validateBody(UpsertFinancialProfileSchema), WealthController.upsertProfile);
router.post('/wealth/income-sources', validateBody(CreateIncomeSourceSchema), WealthController.addIncomeSource);
router.delete('/wealth/income-sources/:id', WealthController.deleteIncomeSource);

router.get('/wealth/holdings', WealthController.getHoldings);
router.post('/wealth/holdings', validateBody(CreateHoldingSchema), WealthController.createHolding);
router.get('/wealth/holdings/:id/transactions', WealthController.listHoldingTransactions);
router.post('/wealth/holdings/:id/transactions', validateBody(RecordAssetTransactionSchema), WealthController.recordHoldingTransaction);
router.delete('/wealth/holdings/:id', WealthController.deleteHolding);

router.get('/wealth/net-worth', WealthController.getNetWorth);
router.post('/wealth/net-worth/snapshot', WealthController.captureSnapshot);

router.get('/wealth/goals', WealthController.listGoals);
router.post('/wealth/goals', validateBody(CreateGoalSchema), WealthController.createGoal);
router.put('/wealth/goals/:id', validateBody(UpdateGoalSchema), WealthController.updateGoal);
router.delete('/wealth/goals/:id', WealthController.deleteGoal);

// Phase 5: Financial Intelligence Engine
router.get('/intelligence/summary', IntelligenceController.getSummary);

// Phase 6: Personal CFO & Hybrid AI Engine
router.get('/cfo/briefing', CfoController.getBriefing);
router.post('/cfo/ask', validateBody(CfoAskSchema), CfoController.ask);

// Phase 7: Indian Tax, FIRE, Non-Mutating Scenarios & Education
router.get('/planning/tax-compare', PlanningController.getTaxComparison);
router.post('/planning/tax-compare', validateBody(TaxCompareSchema), PlanningController.compareTaxCustom);
router.get('/planning/fire', PlanningController.getFireProjection);
router.post('/planning/simulate', validateBody(ScenarioSimulateSchema), PlanningController.simulateScenario);
router.get('/planning/education', PlanningController.getEducation);
