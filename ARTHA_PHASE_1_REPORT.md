# Artha — Phase 1: Financial Correctness & Immediate Security Containment Report

**Date:** December 6, 2026  
**Scope:** Phase 1A (Immediate Security Containment) & Phase 1B (Financial Algorithm Corrections)  
**Deployment Status:** **NOT DEPLOYED** (All changes committed locally in two separate reviewable commits on `master`: `49d1582` for Phase 1A and Phase 1B following immediately).  
**Production Database:** Untouched. PostgreSQL runtime behavior remains **UNVERIFIED** in this environment (see §8).

---

## 1. Bugs Fixed & Root Causes

### Phase 1A — Security Containment (`49d1582`)
1. **Unprotected Auth, PDF, and WhatsApp Endpoints (Missing Rate Limiting):**
   - *Root Cause:* No rate-limiting middleware existed on `/api/v1/auth/login`, `/api/v1/auth/register`, `/api/v1/statements/parse-pdf`, `/api/v1/whatsapp/*`, or `/webhooks/whatsapp`.
   - *Fix:* Added zero-dependency sliding/fixed-window rate limiters (`authRateLimiter`: 15 req/15m, `pdfRateLimiter`: 15 req/15m, `whatsappRateLimiter`: 40 req/1m) returning HTTP `429 RATE_LIMIT_EXCEEDED` with standard `X-RateLimit-*` and `Retry-After` headers.
2. **Missing Security Headers & Permissive CORS:**
   - *Root Cause:* `app.use(cors())` allowed any origin (`*`), and no security headers were set.
   - *Fix:* Added `securityHeaders` middleware (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Content-Security-Policy`, and `Strict-Transport-Security` in HTTPS/production) and environment-scoped `ALLOWED_ORIGINS` CORS enforcement.
3. **Unvalidated Loan, Category, and WhatsApp Endpoints & 500 Leakage:**
   - *Root Cause:* `/loans/preview`, `/loans/simulate-prepayment`, `/categories/suggest`, `/whatsapp/link`, and `/whatsapp/simulate` bypassed `validateBody(...)`; `LoanService.getAmortizationSchedule` and `simulatePrepayment` threw plain `Error` (HTTP 500) instead of `AppError` (HTTP 404).
   - *Fix:* Added Zod schemas (`LoanPreviewSchema`, `SimulatePrepaymentSchema`, `CategorySuggestSchema`, `WhatsAppLinkSchema`, `WhatsAppSimulateSchema`) and wired `validateBody` on all routes; converted missing-loan errors to `AppError(..., 404, 'LOAN_NOT_FOUND')`; ensured `errorHandler` never leaks stack traces.
4. **Unsafe Startup Password Mutation & Hardcoded Meta Phone ID:**
   - *Root Cause:* `server.ts` wiped `password_hash` and `password_salt` for `usr_artha_demo` and `usr_founder_vishal` on every boot; `whatsapp.controller.ts` fell back to a hardcoded `phoneId`.
   - *Fix:* Removed the startup password `UPDATE` query while preserving `authMiddleware` rejection of seeded demo JWTs; removed hardcoded `phoneId` fallback.
5. **High-Severity Dependency Vulnerability (`zod < 4.6.6`, `GHSA-mrhx-c7xc-m3w5`):**
   - *Fix:* Upgraded `zod` to `^4.6.7` in `@artha/domain` and `@artha/api`, updated `errorHandler` to use `err.issues` and `validateQuery` cast for Zod v4 compatibility. `npm audit` now reports **0 vulnerabilities**.

### Phase 1B — Financial Algorithm Corrections
1. **Historical Loan Registration Ignored Elapsed EMIs & Outstanding Balance:**
   - *Root Cause:* `LoansView.tsx` lacked `start_date`, `first_emi_date`, `current_outstanding_paise`, and `remaining_months` inputs; `LoanService.createLoan()` defaulted `current_outstanding_paise = original_principal_paise` and `remaining_months = tenure_months`; `getAmortizationSchedule()` always amortized from `original_principal_paise`.
   - *Fix:* Added `LoanCalculator.calculateHistoricalState()` (`packages/domain/src/loan.ts`), `loan_payments` ledger table (`VERIFIED` vs `ESTIMATED`), `reconcileLoan()`, `recordPayment()`, and `updateLoan()` (`LoanService` + `LoansView.tsx`).
2. **Guilt-Free Spending Collapsed to ₹0 & Fabricated ₹50k/₹20k Assumptions:**
   - *Root Cause:* `DashboardService` injected an unconfigured ₹50,000 (`5000000` paise) emergency buffer whenever `emergency_fund_target_paise` was null/missing, `OnboardingPayloadSchema` defaulted `emergency_fund_target_paise` to ₹1,00,000 and `monthly_savings_target_paise` to ₹20,000, and `SafeToSpendCalculator` subtracted the entire multi-month emergency target from current liquid cash without modeling essential living expenses.
   - *Fix:* Separated `existing_emergency_reserve_paise` (cash kept untouched) from `emergency_fund_target_paise` (multi-month target), added `essential_living_expenses_paise` and `income_type` (`SALARIED` | `IRREGULAR`), removed ₹50k/₹20k fabricated defaults, and bounded remaining guilt-free spending by **both** monthly guilt-free allocation and actual unencumbered liquid cash.
3. **Credit Card + CC Bill Double-Counting & Unbounded Overdue Obligations:**
   - *Root Cause:* `DashboardService` subtracted both negative `CREDIT_CARD` account balances AND recurring CC bill obligations; `ObligationRepository.listDueBeforeDate` ignored `last_processed_date`.
   - *Fix:* Added `is_credit_card_bill` detection and `effectiveCcDebtPaise = max(unpaidCreditCardDebtPaise, ccBillObligationPaise)`; excluded already-processed occurrences (`last_processed_date < next_due_date`) and tagged `UPCOMING` vs `OVERDUE`.
4. **UTC Midnight Date-Shift & Historical Budget Projection Spike:**
   - *Root Cause:* `.toISOString().slice(0, 10)` shifted IST midnight dates backward by 1 day; `${monthYear}-31` was used for month-end; `BudgetService` passed today's `dayOfMonth` when evaluating past/future months.
   - *Fix:* Created deterministic `DateIST` (`packages/domain/src/date-ist.ts`) with `addMonthsClamped` (handles Jan 31 → Feb 28/29) and fixed `BudgetService.getBudgetsForMonth` to use `daysInMonth` for historical/future months.

---

## 2. Previous vs. Corrected Financial Formulas

### Guilt-Free Spending & Safe-to-Spend
- **Previous:**
  $$\text{Pool} = \text{Liquid} - \text{EmergencyTarget} - \text{UpcomingObligations} - \text{PlannedInvestments} - \text{UnpaidCC} - \text{MinBuffer}$$
  $$\text{GuiltFree} = \max(0, \text{Pool})$$
- **Corrected (Essential-Aware Mode):**
  $$\text{Disposable} = \text{MonthlyIncome} - \text{EssentialLiving} - \text{MandatoryObligations}$$
  $$\text{ProtectedGoals} = \min(\text{PlannedInvestments} + \text{EmergencyContrib},\ \max(0, \text{Disposable}))$$
  $$\text{MonthlyGuiltFreeAllocation} = \max(0, \text{Disposable} - \text{ProtectedGoals})$$
  $$\text{UnencumberedCash} = \max(0,\ \text{GrossLiquid} - \text{ExistingCashReserve} - \text{NonCCObligations} - \max(\text{UnpaidCC}, \text{CCBills}) - \text{MinBuffer})$$
  $$\text{RemainingGuiltFree} = \min(\text{UnencumberedCash},\ \max(0, \text{MonthlyGuiltFreeAllocation} - \text{SpentMTD}))$$
  *(If `status === 'DEFICIT'`, $\text{RemainingGuiltFree} = 0$ and a `goalRecommendation` is emitted instead of mutating user goals.)*

### Historical Loan Amortization
- **Previous:** $\text{Outstanding} = \text{OriginalPrincipal}$, $\text{RemainingMonths} = \text{TenureMonths}$.
- **Corrected:**
  For each elapsed monthly occurrence $m = 1 \dots k$ from `first_emi_date` $\le$ `as_of_date` (clamped for month-end):
  $$I_m = \begin{cases} 0 & r = 0 \\ \text{round}(B_{m-1} \cdot r) & r > 0 \end{cases}, \quad P_m = \min(B_{m-1},\ \max(0, \text{EMI} - I_m)), \quad B_m = B_{m-1} - P_m$$
  Remaining future schedules amortize from `current_outstanding_paise` over `remaining_months`.

---

## 3. Before-and-After Calculation Examples

### Example A: Salaried User with Multi-Month Emergency Target
- **Inputs:** Bank Cash = `₹80,000`, Monthly Salary = `₹1,00,000`, Essential Living = `₹30,000`, Rent = `₹20,000`, Monthly SIP = `₹10,000`, Existing Emergency Cash = `₹50,000`, Multi-Month Emergency Target = `₹3,00,000`, Spent MTD = `₹0`.
- **Before:** `80,000 - 3,00,000 - 20,000 - 10,000 = -₹2,50,000` → **`DEFICIT`, Guilt-Free = `₹0`**.
- **After:**
  - `MonthlyGuiltFreeAllocation = 1,00,000 - 30,000 - 20,000 - 10,000 = ₹40,000`
  - `UnencumberedCash = 80,000 - 50,000 - 20,000 = ₹10,000`
  - **`RemainingGuiltFree = min(10,000, 40,000) = ₹10,000`** (accurate, cash-backed, non-fabricated).

### Example B: Historical Zero-Interest Loan
- **Inputs:** Principal = `₹1,20,000`, Rate = `0%`, Tenure = `12 months`, `first_emi_date = 2026-01-15`, `asOfDate = 2026-04-20`.
- **Before:** `Outstanding = ₹1,20,000`, `RemainingMonths = 12`.
- **After:** 4 elapsed EMIs (`₹10,000 × 4 = ₹40,000`) → **`Outstanding = ₹80,000`**, **`RemainingMonths = 8`**.

---

## 4. Files Modified

### Phase 1A (`49d1582`)
- `package.json`, `package-lock.json`, `packages/domain/package.json`, `apps/api/package.json`
- `packages/domain/src/schemas.ts`
- `apps/api/src/middleware/rate-limit.ts` *(new)*
- `apps/api/src/middleware/security-headers.ts` *(new)*
- `apps/api/src/middleware/error-handler.ts`
- `apps/api/src/routes/index.ts`
- `apps/api/src/server.ts`
- `apps/api/src/controllers/whatsapp.controller.ts`
- `apps/api/src/services/loan.service.ts`
- `apps/api/tests/phase1a-security.test.ts` *(new)*

### Phase 1B
- `packages/domain/src/date-ist.ts` *(new)*
- `packages/domain/src/index.ts`, `loan.ts`, `safe-to-spend.ts`, `schemas.ts`
- `packages/domain/tests/phase1b-financial-regression.test.ts` *(new)*
- `apps/api/src/database/schema.sql`, `db.ts`
- `apps/api/src/repositories/loan.repository.ts`, `obligation.repository.ts`, `user.repository.ts`, `transaction.repository.ts`, `budget.repository.ts`
- `apps/api/src/services/loan.service.ts`, `dashboard.service.ts`, `budget.service.ts`, `onboarding.service.ts`
- `apps/api/src/controllers/loan.controller.ts`
- `apps/api/src/routes/index.ts`
- `apps/api/src/middleware/validate.ts`
- `apps/api/tests/phase1b-integrity.test.ts` *(new)*
- `apps/web/src/lib/api.ts`, `components/OnboardingModal.tsx`, `features/LoansView.tsx`
- `apps/web/tests/smoke.test.ts` *(new)*

---

## 5. Database Migration Requirements
- Backward-compatible `ALTER TABLE ... ADD COLUMN` statements added in `apps/api/src/database/db.ts` for both SQLite and PostgreSQL:
  - `salary_profiles`: `income_type`, `essential_living_expenses_paise`, `existing_emergency_reserve_paise`, `monthly_emergency_contribution_paise`
  - `loans`: `first_emi_date`, `reconciled_at`, `reconciled_balance_paise`, `balance_source`, `updated_at`
  - `recurring_obligations`: `is_credit_card_bill`
  - New table `loan_payments` (created via `CREATE TABLE IF NOT EXISTS` in `schema.sql`).
- **Existing User Records:** Preserved automatically; existing rows receive safe defaults (`0`, `'ESTIMATED'`, `'SALARIED'`).

---

## 6. Test Results & Coverage

| Suite | Command | Result | Duration |
| :--- | :--- | :---: | :---: |
| **Monorepo Build** | `npm run build` | **PASS** (`@artha/domain`, `@artha/api`, `@artha/web`) | 8.09s |
| **Domain Unit + Phase 1B Regressions** | `npm test --workspace=@artha/domain` | **29 / 29 PASS** (10 suites) | 1.05s |
| **API Integration + Phase 1A + Phase 1B** | `npm test --workspace=@artha/api` | **65 / 65 PASS** (11 suites, `:memory:` SQLite) | 13.45s |
| **Frontend Smoke Tests** | `npx tsx --test apps/web/tests/smoke.test.ts` | **3 / 3 PASS** (1 suite) | 0.47s |
| **Dependency Audit** | `npm audit` | **0 vulnerabilities** | — |

---

## 7. Security Improvements
- Brute-force & payload-flood containment via `authRateLimiter`, `pdfRateLimiter`, and `whatsappRateLimiter`.
- Defensive HTTP headers (`nosniff`, `DENY`, `CSP`, `Referrer-Policy`, `HSTS`) and origin-restricted CORS.
- Full Zod input validation on previously unvalidated loan/category/WhatsApp endpoints.
- Eliminated `zod` high-severity DoS vulnerability (`GHSA-mrhx-c7xc-m3w5`).
- Removed startup password-wiping query in `server.ts` and hardcoded Meta `phoneId` fallback.

---

## 8. Remaining Risks, Blockers & Unverified Areas
1. **PostgreSQL Runtime Unverified for Production:** All 65 API tests ran against isolated `:memory:` SQLite (`NODE_ENV=test`). The PostgreSQL worker bridge (`postgres-db.ts` / `postgres-worker.mjs`) and `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` migrations have **not** been executed against a live PostgreSQL instance in this audit/fix phase.
2. **Synchronous Worker-Thread DB Bottleneck Remains:** `PostgresDatabase` still uses `Atomics.wait` over a single `pg.Pool({ max: 1 })` (deferred to Phase 2 async refactor).
3. **JWT Storage in `localStorage`:** Moving JWTs to `HttpOnly` cookies and adding refresh/logout revocation remains for Phase 2.
4. **Incomplete `investments` & `net_worth_snapshots` CRUD:** Intentionally out of scope for Phase 1.

---

## 9. Performance Impact
- **Bundle Size:** `@artha/web` core JS is `268.27 kB` raw (`81.79 kB` gzip). `LoansView` chunk increased from `80.08 kB` to `120.12 kB` (`33.07 kB` gzip) due to Zod schema/domain sharing, still lazy-loaded on demand.
- **API Overhead:** Rate-limiter and security-header middlewares add negligible `< 0.1 ms` in-memory overhead per request.

---

## 10. Rollback Instructions
- **Phase 1B only:** `git revert HEAD` (reverts Phase 1B commit while keeping Phase 1A security containment intact).
- **Both Phase 1B and Phase 1A:** `git reset --hard 92e8e5f` (returns to pre-Phase 1 commit; note `npm install` needed to restore lockfile if reverting `zod`).

---

## 11. Phase 2 Recommendations
1. **Refactor Repositories/Services to `async/await` with Native `pg.Pool` (`max: 10-20`):** Eliminate `Atomics.wait` and `postgres-worker.mjs`, and add PostgreSQL integration tests in CI.
2. **Replace `INSERT OR REPLACE` in `seed.ts`** with PostgreSQL-compatible `ON CONFLICT ... DO UPDATE`.
3. **Move JWTs to `HttpOnly; Secure; SameSite=Lax` Cookies** with explicit `/auth/logout` and refresh token rotation.
4. **Consolidate `ReportService.getCashFlowHistory`** into a single `GROUP BY` SQL query and add composite index `(user_id, type, transaction_date)` on `transactions`.
