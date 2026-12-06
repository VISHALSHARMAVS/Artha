# Artha — Phase 1C: Financial Integrity & Regression Validation Report

**Date:** December 6, 2026  
**Scope:** Phase 1C Financial Integrity, Independent Fixtures, Migration Safety, and Security Validation  
**Deployment Status:** **NOT DEPLOYED** (Local commits on `master`: Phase 1A `49d1582`, Phase 1B `06f5dfd`, Phase 1C following).  
**Production Database:** Untouched.

---

## 1. Findings & Resolutions

### 1.1 Guilt-Free Spending & Liquidity (`packages/domain/src/safe-to-spend.ts`, `apps/api/src/services/dashboard.service.ts`)
- **Finding:** Phase 1B's `UnencumberedCash` formula omitted **remaining unpaid essential living expenses** (`essentialLivingExpensesPaise - essentialSpentMtdPaise`), which could report discretionary spending as affordable even when essential living costs were unfunded. Additionally, `DashboardService` passed total `expensePaise` instead of separating essential vs. discretionary MTD spending, and could double-deduct emergency reserves held in separate `INVESTMENT` accounts.
- **Resolution:**
  - Added `essentialSpentMtdPaise` and `emergencyReserveHeldSeparately` to `SafeToSpendInput`, and `remainingEssentialLivingPaise` to `SafeToSpendOutput`.
  - `TransactionRepository.getMonthEssentialAndDiscretionarySpend()` classifies MTD expenses (net of refunds) into essential categories (`Housing`, `Groceries`, `Bills & Utilities`, `Health & Wellness`, `Transportation`, `Debt & EMI`) vs. discretionary categories.
  - `UnencumberedCash` now deducts `remainingEssentialLiving = max(0, essentialLiving - essentialSpentMtd)`, while skipping reserve deduction when `emergencyReserveHeldSeparately === true` (`INVESTMENT` reserve accounts already excluded from `grossLiquidAssetsPaise`).
  - Irregular income (`incomeType === 'IRREGULAR'` with `monthlySalaryPaise === 0`) conservatively relies solely on `UnencumberedCash` without assuming unconfirmed future income.

### 1.2 Credit Card & Obligation Integrity (`apps/api/src/services/dashboard.service.ts`, `apps/api/src/services/loan.service.ts`)
- **Finding:** Aggregate `max(UnpaidCC, CCBills)` could mask an unrelated second credit card's statement bill when Card A had a larger balance, and recording a loan EMI payment did not advance the corresponding `recurring_obligation`.
- **Resolution:**
  - Added `linked_account_id`, `statement_balance_paise`, and `minimum_due_paise` to `recurring_obligations`.
  - `DashboardService` now evaluates `max(cardDebt, cardBills)` **per credit card** (falling back to normal obligations when no `CREDIT_CARD` account exists).
  - `LoanService.recordPayment(..., 'EMI')` atomically locates the matching active EMI obligation and calls `ObligationRepository.markPaidAndAdvance(...)` using `DateIST.addMonthsClamped`, preventing duplicate EMI deductions while keeping overdue unpaid obligations visible (`status: 'OVERDUE'`).

### 1.3 Historical Loan Accuracy (`packages/domain/src/loan.ts`)
- **Resolution & Validation:**
  - Verified against independent expected-value fixtures at **8%** (`₹10L / 120m → ₹12,132.76`), **12%** (`₹5L / 12m → ₹44,424.39`), **15%** (`₹2L / 24m → ₹9,697.33`), and **0%** (`₹1.2L / 12m → ₹10,000.00`).
  - Added `LoanCalculator.simulateLumpSumPrepayment()` supporting both `TENURE_REDUCTION` and `EMI_REDUCTION` modes.
  - Added explicit `negativeAmortization: boolean` flag and unpaid-interest capitalization when `actualEmiPaise < monthlyInterest`.
  - Month-end clamping (`2025-01-31 → 2025-02-28`) and leap-year (`2024-01-31 → 2024-02-29`) verified.

### 1.4 Budget Projection & Classification (`packages/domain/src/budget.ts`, `budget.service.ts`, `transaction.repository.ts`)
- **Resolution:**
  - Added explicit `mode: 'HISTORICAL' | 'CURRENT' | 'FUTURE'` to `BudgetEngine.evaluate()`:
    - `HISTORICAL`: actual completed spending (`projectedSpendPaise = spentPaise`).
    - `CURRENT`: elapsed-day projection.
    - `FUTURE`: planned cap (`limitPaise` when `spentPaise === 0`).
  - Added `is_refund` (`INTEGER DEFAULT 0`) on `transactions`: refund `INCOME` entries net against `EXPENSE` in `getMonthTotals()` and `BudgetRepository.listForMonth()` instead of inflating monthly income.

### 1.5 Existing User Migration (`schema.sql`, `db.ts`, `DashboardView.tsx`)
- **Resolution:**
  - Made `essential_living_expenses_paise` nullable (`NULL` = unknown/unreviewed vs. explicit `0` = confirmed ₹0).
  - `DashboardService` returns `profile_status: { needs_profile_review, missing_fields }` and `DashboardView.tsx` surfaces a non-blocking **"Review Financial Setup"** banner without mutating historical records or balances.

### 1.6 Security Validation (`apps/api/src/middleware/rate-limit.ts`, `pdf-statement.service.ts`)
- **Resolution:**
  - Added `maxEntries = 10,000` cap, oldest-entry eviction, and a 5-minute `.unref()` expired-bucket cleanup timer to prevent unbounded memory growth.
  - Proxy `x-forwarded-for` parsing is gated on `req.app.get('trust proxy')` and normalizes `::ffff:` IPv4-mapped addresses.
  - Split `/auth/login` rate limiting into `authIpRateLimiter` (60/15m shared-NAT friendly) + `authAccountRateLimiter` (10/15m per normalized email) so shared-IP users are not locked out by brute-force against another account.
  - Raised `whatsappWebhookRateLimiter` to `300 req/min` for Meta webhook retry compatibility.
  - Added an `18 MB` decoded buffer size check in `PdfStatementService.parseStatementPdf()` before invoking `PDFParse`.

---

## 2. Corrected Formulas

$$\text{RemainingEssentialLiving} = \max(0,\ \text{EssentialLivingExpenses} - \text{EssentialSpentMTD})$$
$$\text{UnencumberedCash} = \max\Big(0,\ \text{GrossLiquid} - \text{ProtectedLiquidReserve} - \text{NonCCObligations} - \text{RemainingEssentialLiving} - \sum_{\text{card}} \max(\text{CardDebt}_c, \text{CardBills}_c) - \text{MinBuffer}\Big)$$
$$\text{RemainingGuiltFree} = \begin{cases} 0 & \text{if DEFICIT} \\ \min(\text{UnencumberedCash},\ \max(0, \text{MonthlyGuiltFreeAllocation} - \text{DiscretionarySpentMTD})) & \text{if salaried \& essentials configured} \\ \text{UnencumberedCash} & \text{if irregular / legacy} \end{cases}$$

---

## 3. Test Results & Bundle Measurements

| Suite / Artifact | Type | Result | Notes |
| :--- | :--- | :---: | :--- |
| **Monorepo Build** (`npm run build`) | Build | **PASS (5.82s)** | Core JS `268.27 kB` (`81.80 kB` gzip); `DashboardView` `22.69 kB` (+0.64 kB); `LoansView` `121.69 kB` (+1.57 kB) |
| **Domain Tests** (`npm test --workspace=@artha/domain`) | Unit + Independent Fixtures | **36 / 36 PASS** | Includes 7 new Phase 1C fixtures (`phase1c-financial-integrity.test.ts`) |
| **API Tests** (`npm test --workspace=@artha/api`) | Integration (`:memory:` SQLite) | **70 / 70 PASS** (12.28s) | Includes 5 new Phase 1C tests (`phase1c-integrity-security.test.ts`) |
| **Frontend Checks** (`apps/web/tests/smoke.test.ts`) | **Static source & formatter smoke tests** | **4 / 4 PASS** (369 ms) | **Not a real browser test** (Playwright headless browser tests were not run in this phase) |

---

## 4. Unresolved Risks, Limitations & Phase 2 Readiness

1. **PostgreSQL Unverified in Runtime:** All 70 API tests ran against `:memory:` SQLite (`NODE_ENV=test`). The PostgreSQL worker bridge (`postgres-db.ts` / `postgres-worker.mjs`) and new `ALTER TABLE` migrations have **not** been executed against a live PostgreSQL instance.
2. **Real Browser E2E Not Executed:** `apps/web/tests/smoke.test.ts` performs static source and formatter checks only; live DOM rendering and Playwright browser flows remain unexecuted for Phase 1B/1C UI additions.
3. **Phase 2 Readiness:** Financial algorithms, security containment, and regression fixtures are now solid. The primary prerequisite before scaling to real users is **Phase 2: refactoring repositories/services to native `async/await` `pg.Pool` (eliminating `Atomics.wait`) and running integration tests against real PostgreSQL**.

---

## 5. Safe Rollback Instructions (Non-Destructive)

Use explicit `git revert` commands (avoiding destructive `git reset`):
- **Revert Phase 1C only:** `git revert HEAD --no-edit`
- **Revert Phase 1C and Phase 1B (keep Phase 1A security):** `git revert HEAD 06f5dfd --no-edit`
- **Revert all Phase 1 changes:** `git revert HEAD 06f5dfd 49d1582 --no-edit`
