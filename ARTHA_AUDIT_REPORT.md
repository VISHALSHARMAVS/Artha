# Artha — Phase 0: Comprehensive Technical & Financial Audit Report

**Audit Date:** December 6, 2026  
**Scope:** Full-stack audit (Frontend, Backend API, Domain Engine, Database Layer, Security, Performance, Testing, and Future Readiness)  
**Mode:** Audit-Only (zero production database mutations, zero application code changes, zero deployments)  
**Priority Hierarchy:** Financial Accuracy → Security → Reliability → Performance → Affordability → User Experience  

---

## 1. Executive Summary

Artha has a clean monorepo foundation (`@artha/domain`, `@artha/api`, `@artha/web`) with integer-paise arithmetic in its core `Money` value object, Zod-validated request schemas on most write endpoints, scrypt password hashing, and 75 passing automated tests across domain and API suites.

However, this audit identified **multiple Critical and High-severity defects** that directly compromise **financial accuracy, concurrency/scalability, and production readiness**:

1. **[Critical — Financial] Historical Loan Registration & Double-Counting Risk:** Registering an existing/historical loan ignores `start_date` for elapsed-EMI amortization, defaults `current_outstanding_paise` to `original_principal_paise` and `remaining_months` to `tenure_months` in the UI (`LoansView.tsx` does not expose either field), and schedules the first `recurring_obligation` next month while `DashboardService` sums all `loans` into Net Worth liabilities and `ObligationRepository` deducts EMIs from Safe-to-Spend.
2. **[Critical — Financial] Guilt-Free Spending Ignores Essential Living Expenses & Collapses to ₹0:** `SafeToSpendCalculator.calculate()` equates `guiltFreePaise` 1:1 with `availableSpendingPoolPaise` and deducts `emergencyReserveBufferPaise` (defaulting to **₹50,000** in `DashboardService.ts:51` even if user set ₹0!) plus `plannedInvestmentsPaise` from *current liquid cash* (`grossLiquid`), without accounting for essential living expenses (groceries, transport, utilities not listed as fixed bills) or separating a multi-month Emergency Fund target from a single pay-cycle's cash pool.
3. **[Critical — Scalability & Reliability] Synchronous Worker-Thread PostgreSQL Bridge:** `PostgresDatabase` (`apps/api/src/database/postgres-db.ts:14-24`) serializes **all** database queries onto a **single `pg.Pool({ max: 1 })`** inside a Worker using `Atomics.wait(..., 20000)` on the Node.js main event loop—blocking the entire Express server per query and calling `process.exit(1)` on a 20-second timeout.
4. **[High — Security] Missing Global Rate Limiting, Helmet/Security Headers & Unvalidated Endpoints:** No rate limiting on `/api/v1/auth/login`, `/api/v1/auth/register`, or `/api/v1/statements/parse-pdf` (which accepts 25 MB JSON payloads); `POST /api/v1/loans/preview` and `POST /api/v1/loans/simulate-prepayment` bypass Zod validation; `zod@^3.24.2` has a known High-severity DoS advisory (`GHSA-mrhx-c7xc-m3w5`, CVSS 7.5).
5. **[High — Financial] Incomplete / Missing Core Wealth Modules:** `investments` and `net_worth_snapshots` tables exist in `schema.sql`, and `DashboardService` reads `investments`, yet there are **no API routes, services, or UI screens** to create/update/delete investments, financial goals, or net-worth snapshots.

---

## 2. Current Architecture

### 2.1 Technology Stack & Monorepo Structure
| Layer | Package / Path | Stack |
| :--- | :--- | :--- |
| **Domain Engine** | `packages/domain` (`@artha/domain`) | Pure TypeScript, `zod@^3.24.2`, zero runtime DB/HTTP dependencies |
| **Backend API** | `apps/api` (`@artha/api`) | Node.js (ESM), Express `^4.21.2`, `node:sqlite` (local/test), `pg` via Worker (prod), `pdf-parse@^2.4.5` |
| **Frontend Web** | `apps/web` (`@artha/web`) | React `^19.0.0`, Vite `^6.1.0`, Tailwind CSS `^3.4.17`, `lucide-react@^0.475.0` |
| **Deployment** | `render.yaml` | Unified Render Web Service + Free Managed PostgreSQL (`artha-db`) |

### 2.2 Data Flow & Layering
```
React Views (apps/web/src/features/*)
  └─> fetch() wrapper (apps/web/src/lib/api.ts, Bearer JWT in localStorage)
        └─> Express Router (apps/api/src/routes/index.ts)
              ├─> requestLogger -> authMiddleware -> validateBody(Zod)
              └─> Controllers -> Services -> Repositories
                    ├─> Pure calculations (@artha/domain: Money, SafeToSpendCalculator, LoanCalculator, BudgetEngine)
                    └─> DatabaseService (apps/api/src/database/db.ts)
                          ├─> NODE_ENV=test / no DATABASE_URL -> node:sqlite (synchronous)
                          └─> DATABASE_URL set -> PostgresDatabase (Worker + Atomics.wait + pg Pool max:1)
```

### 2.3 Architectural Weaknesses & Technical Debt
- **[Critical] Main-Thread Blocking DB Bridge (`apps/api/src/database/postgres-db.ts:14-24`, `postgres-worker.mjs:8-11`):** Because all repositories use synchronous `.get()/.all()/.run()` calls designed for `node:sqlite`, PostgreSQL support was retrofitted by spawning a Worker thread and pausing the main Express thread with `Atomics.wait`. Under concurrent requests, this creates a single-connection bottleneck (`max: 1`) and stalls the entire Node.js event loop.
- **[High] SQLite-Specific SQL Dialect Leakage:**
  - `seed.ts:55-191` uses `INSERT OR REPLACE INTO ...`, which is invalid syntax in PostgreSQL (`ON CONFLICT ... DO UPDATE` is required).
  - `db.ts:62` attempts regex-rewriting `schema.sql` (`replace(/(\w+_paise) INTEGER/g, '$1 BIGINT')`) and adds a synthetic `rowid` identity column to `transactions`, which leaves `TEXT DEFAULT CURRENT_TIMESTAMP` and `INTEGER` boolean flags (`0`/`1`) inconsistent with native PostgreSQL types.
  - `transaction.repository.ts:387, 420` and `budget.repository.ts:23` construct month-end dates as `` `${monthYear}-31` `` (`TEXT` string comparison), relying on lexicographical ISO string ordering.
- **[Medium] In-Memory State in `WhatsAppLinkService` (`apps/api/src/services/whatsapp-link.service.ts:10`):** `challengeRequestsByUser` is stored in a process-local `Map`, which resets on server restart and does not scale horizontally.
- **[Medium] Duplicated Error-Handling & Validation Patterns:** Most routes use `validateBody(...)`, while `StatementController` parses manually (`statement.controller.ts:8,30`), `WhatsAppController` validates manually (`whatsapp.controller.ts:103,137`), and `LoanController.preview` / `simulatePrepayment` perform raw `Number(...)` casts without Zod (`loan.controller.ts:25-29,57-61`).
- **[Medium] Legacy Auth-Bypass Startup Mutation (`apps/api/src/server.ts:99-100`):** On every server boot, `server.ts` executes `UPDATE users SET password_hash = '', password_salt = '' WHERE id IN (?, 'usr_founder_vishal')`, clearing passwords for those two accounts on startup while `auth.middleware.ts:48-50` rejects any JWT belonging to them.

---

## 3. Feature Inventory

| Feature | Status | Backend | Frontend | Notes / Gaps |
| :--- | :--- | :--- | :--- | :--- |
| **Auth (Register / Login / JWT)** | **Implemented** | `auth.controller.ts`, `auth.service.ts` | `AuthModal.tsx` | No password reset, no refresh tokens, no login rate limiting |
| **Demo Mode (Read-Only Fallback)** | **Implemented** | `auth.middleware.ts:70-85` | `DashboardView.tsx:162-167` | Only active when `NODE_ENV !== 'production'` or `ALLOW_DEMO_MODE=true` |
| **Onboarding Setup & Edit** | **Implemented** | `onboarding.service.ts` | `OnboardingModal.tsx` | Overwrites primary account balance; misses `monthly_savings_target_paise` UI input |
| **Dashboard (5 Core Questions)** | **Implemented** | `dashboard.service.ts` | `DashboardView.tsx` | Safe-to-Spend & Guilt-Free math has critical defects (see §5) |
| **Accounts (CRUD + 3-Bucket UI)** | **Implemented** | `account.service.ts` | `AccountsView.tsx` | Soft-deletes when transactions exist; no account edit UI |
| **Transactions (CRUD, Transfers, Quick-Add)** | **Implemented** | `transaction.service.ts` | `TransactionsView.tsx`, `AddTransactionModal.tsx`, `QuickAddModal.tsx`, `EditTransactionModal.tsx` | Transfer neutrality works; `TransactionsView` doesn't show `total` count properly |
| **Split Expenses & Settlements** | **Implemented** | `split.service.ts`, `split.repository.ts` | `SplitsView.tsx`, `SettleSplitModal.tsx` | Isolates `personal_share_paise`; partial settlement supported |
| **Category Budgets** | **Implemented** | `budget.service.ts`, `budget.repository.ts` | `BudgetsView.tsx` | No budget delete, no dynamic rollover, `dayOfMonth` uses today even for past months |
| **Loans & Prepayment Simulator** | **Partial / Buggy** | `loan.service.ts`, `LoanCalculator` | `LoansView.tsx` | Historical loans broken; no loan edit/delete/payment logging; `simulatePrepayment` unvalidated |
| **Reports (Cash Flow, Category, CSV/JSON Export)** | **Implemented** | `report.service.ts` | `ReportsView.tsx` | `net_worth_snapshots` table unused; 6-month loop runs 6 separate DB queries |
| **Bank Statement PDF Import** | **Implemented** | `pdf-statement.service.ts` | `ImportStatementModal.tsx` | Digital PDFs only (scanned PDFs rejected with 422); heuristic debit/credit parsing |
| **WhatsApp Bot & Simulator** | **Implemented** | `whatsapp-parser.service.ts`, `whatsapp.controller.ts`, `whatsapp-link.service.ts` | `WhatsAppView.tsx` | Supports expense, income, split, undo, balance, runway; webhook signature verified in prod |
| **Investments Portfolio** | **Non-Functional / Schema Only** | `investment.repository.ts` (read-only) | Displayed in `DashboardView.tsx:577` | No API routes, no UI to add/edit investments (`0` for all real users) |
| **Financial Goals / Net Worth Snapshots** | **Non-Functional / Schema Only** | `schema.sql:153-163` only | None | No repository, service, route, or UI |

---

## 4. Verified Bugs (With Reproduction Steps)

### Bug 1 [Critical]: Historical Loan Registration Ignores Elapsed Tenure & Outstanding Principal
- **Where:** `apps/web/src/features/LoansView.tsx:76-84, 135-143, 542-634`; `apps/api/src/services/loan.service.ts:46-84`.
- **Cause:**
  1. `LoansView.tsx` has **no input field** for `start_date` (hardcoded to today: `new Date().toISOString().slice(0, 10)` at line 82), `current_outstanding_paise`, or `remaining_months`.
  2. Even via API, `LoanService.createLoan()` never computes elapsed EMIs from `start_date` to today if `current_outstanding_paise` is omitted (`loan.service.ts:53,56`).
  3. `LoanService.getAmortizationSchedule()` (`loan.service.ts:20-24`) always regenerates from `original_principal_paise` and full `tenure_months` rather than remaining balance.
  4. `LoanService.createLoan()` (`loan.service.ts:67-70`) sets `next_due_date` to `today.getMonth() + 1`, skipping the current month's upcoming EMI if `dueDay > today.getDate()`.
- **Reproduction:**
  1. Open **Loans** → **Register Loan**.
  2. Observe there are no inputs for *Loan Start Date*, *Current Outstanding Principal*, or *Remaining Months*.
  3. Submit a ₹45L loan started 5 years ago. Artha records `current_outstanding_paise = ₹45,00,000`, `remaining_months = tenure_months`, and `start_date = today`.

### Bug 2 [Critical]: Guilt-Free Spending Collapses to ₹0 & Injects Unconfigured ₹50,000 Reserve
- **Where:** `apps/api/src/services/dashboard.service.ts:51-52, 83-94`; `packages/domain/src/safe-to-spend.ts:230-256`; `apps/web/src/components/OnboardingModal.tsx:92, 152-157`.
- **Cause:**
  1. `OnboardingModal.tsx` does not collect `monthly_savings_target_paise`, so `OnboardingPayloadSchema` defaults it to **₹20,000/month** (`2000000` paise at `schemas.ts:194`).
  2. `DashboardService.ts:51` uses `??` on `emergency_fund_target_paise` (defaulting to ₹50,000 if null), and `SafeToSpendCalculator.calculate()` subtracts the **entire multi-month Emergency Fund target** (e.g., ₹1,50,000 or ₹1,00,000) + `plannedInvestments` (₹20,000) + `upcomingObligations` + `unpaidCreditCardDebt` from **current liquid bank cash** (`grossLiquid`).
  3. For any typical salaried user with ₹60,000 in their bank account, subtracting ₹1,00,000 emergency target + ₹20,000 investment target + ₹25,000 rent yields `rawPoolPaise < 0`, forcing `availableSpendingPoolPaise = 0` and **`guiltFreePaise = 0`** (`safe-to-spend.ts:234, 256`), even when they have plenty of cash to buy groceries.
  4. Essential living expenses (groceries, fuel, utilities not in fixed obligations) are completely absent from the Safe-to-Spend / Guilt-Free calculation.
- **Reproduction:**
  1. Complete Onboarding with ₹60,000 bank balance, ₹80,000 salary, default emergency reserve (₹1,00,000), and ₹20,000 rent.
  2. View Dashboard: `Safe-to-Spend` shows `DEFICIT`, `Daily Safe Velocity = ₹0/day`, and `Guilt-Free Capital = ₹0`.

### Bug 3 [High]: Double-Counting of Upcoming Obligations & Credit Card / Loan Liabilities
- **Where:** `apps/api/src/services/dashboard.service.ts:33-35, 68-94`; `apps/api/src/repositories/obligation.repository.ts:37-48`.
- **Cause:**
  1. Credit card spending already debits the `CREDIT_CARD` account (`balance_paise` becomes negative, e.g., `-₹42,500`), and `DashboardService` deducts `unpaidCreditCardDebtPaise` (`4250000`) from `SafeToSpendCalculator`. If a user also has a recurring obligation for their credit card bill, it is deducted **twice**.
  2. `ObligationRepository.listDueBeforeDate()` (`obligation.repository.ts:44`) filters only `next_due_date <= nextSalaryDateStr` with **no lower bound** (`>= todayStr`). Any past-due / unadvanced `next_due_date` (e.g., `2026-11-25` in `seed.ts:95` when today is `2026-12-06`) remains permanently included in `upcomingObligations`, even after the user pays it manually, because there is no auto-advance or bill-payment linkage.
  3. **Confirmed on `OnboardingService.ts:138-157`:** Re-saving onboarding creates obligations with `next_due_date` in local time converted via `.toISOString().slice(0, 10)` (UTC shift risk in IST `+05:30`: midnight IST becomes previous day `18:30Z`, shifting `due_day_of_month` back by 1 day!).

### Bug 4 [High]: `BudgetService.getBudgetsForMonth` Uses Today's Day-of-Month for Historical Months
- **Where:** `apps/api/src/services/budget.service.ts:9-21`.
- **Cause:** `const dayOfMonth = now.getDate();` is passed to `BudgetEngine.evaluate()` regardless of whether `monthYear` is a past month (where `dayOfMonth` should equal `daysInMonth`) or a future month. Viewing last month's budgets on the 1st of the new month projects `spent * 30` as if only 1 day has elapsed!

### Bug 5 [Medium]: `LoansView.tsx` Prepayment Simulator Unvalidated & Silent Error Swallowing
- **Where:** `apps/api/src/controllers/loan.controller.ts:23-35, 55-67`; `apps/web/src/features/LoansView.tsx:108-116`.
- **Cause:** `POST /api/v1/loans/preview` and `POST /api/v1/loans/simulate-prepayment` have no Zod middleware. Sending `principal_paise: "abc"` or `extra_monthly_paise: -5000` is accepted without 400 validation. In `LoansView.tsx:116`, `.catch(() => {})` silently swallows failures.

### Bug 6 [Medium]: `PdfStatementService` Duplicate Key Collision & Ambiguous Column Parsing
- **Where:** `apps/api/src/services/pdf-statement.service.ts:181-184, 216-222`.
- **Cause:**
  1. Duplicate detection key is `${tx.transaction_date}_${tx.amount_paise}_${tx.type}` (ignoring description/time), so two legitimate UPI payments of ₹100 on the same day are falsely flagged as duplicates.
  2. `numericValues[0]` is always assumed to be `txAmount` and `numericValues[last]` as `balanceAmt`. If a bank statement line contains a reference number with `.00` or two columns (Debit & Credit), it can misread the transaction amount.

### Bug 7 [Low]: `TransactionRepository.getMonthTotals` Uses `YYYY-MM-31` & `server.ts` Clears Seeded Passwords
- **Where:** `apps/api/src/repositories/transaction.repository.ts:387, 420`; `apps/api/src/server.ts:99-100`.
- **Cause:** `server.ts:99-100` wipes `password_hash` for `usr_artha_demo` and `usr_founder_vishal` on every server boot, making `usr_founder_vishal` unable to log in via `/auth/login` despite `seed.ts` creating it.

---

## 5. Financial Algorithm Audit

| Algorithm | Implementation | Validation Verdict | Key Issues & Edge Cases |
| :--- | :--- | :--- | :--- |
| **Money Value Object** | `packages/domain/src/money.ts` | **Strong** | Enforces integer paise invariant; `en-IN` formatting & Indian word conversion (`Lakhs`/`Crores`) verified. Minor risk: `fromRupees(float)` uses `Math.round(rupees * 100)` where binary floats like `19.99 * 100` are safe via `Math.round`, though `Number.MAX_SAFE_INTEGER` is unchecked. |
| **Income & Expense MTD** | `transaction.repository.ts:384-405` | **Correct for Transfers/Splits, Untested for Refunds** | Transfers strictly excluded (`type IN ('INCOME','EXPENSE')`); split expenses use `COALESCE(personal_share_paise, amount_paise)`. Edge case: refunds logged as `INCOME` inflate `income_mtd_paise` instead of offsetting category expense. |
| **Monthly Budget Allocation** | `budget.service.ts`, `budget.ts` | **Partial / Buggy** | Uses `BudgetEngine.evaluate()` with burn-rate projection. **Bug:** passes current `now.getDate()` for past/future months; no category-group (50/30/20 Needs/Wants/Savings) allocation; no rollover. |
| **Guilt-Free & Essential Living** | `safe-to-spend.ts:230-256`, `dashboard.service.ts:44-94` | **Critically Flawed** | Equates `guiltFreePaise = availableSpendingPoolPaise`; deducts full multi-month emergency fund target from current cash; **zero allocation for essential living expenses** (food/groceries/commute). Collapses to ₹0 for normal users. |
| **Loan Amortization & EMI** | `packages/domain/src/loan.ts` | **Formula Correct, Lifecycle Broken** | Reducing-balance EMI formula $P \cdot r \cdot (1+r)^n / ((1+r)^n - 1)$ and `0%` fallback are mathematically sound. **Broken:** no historical catch-up from `start_date`, no missed-EMI penalty/capitalization, no floating/changing interest rate support, no EMI payment posting reducing `current_outstanding_paise` and `remaining_months`. |
| **Prepayment Simulator** | `loan.ts:114-169` | **Mostly Correct** | Simulates extra monthly principal payment accurately; loop caps at `tenureMonths * 2` (safe). Does not support lump-sum prepayments or tenure-vs-EMI reduction choice. |
| **Splits & Reimbursements** | `split.repository.ts`, `transaction.repository.ts` | **Sound** | Personal share isolated in expense totals; settling a split credits `account_id` directly without creating fake `INCOME`. Untested edge case: deleting an already-settled split reverses account balance (`split.repository.ts:155-157`), which is good, but editing a transaction with settled splits leaves settled rows orphaned from `personal_share_paise` recalculation. |
| **Net Worth** | `dashboard.service.ts:103-116` | **Incomplete** | Computes `(bank/cash/investment_accounts + investments) - (loans.current_outstanding_paise + credit_card_debt)`. **Gap:** `split_receivables` (money owed to user) are omitted from assets; `investments` has no CRUD UI/API; `LOAN` type accounts (if created) are excluded from assets AND not summed into liabilities unless in `loans` table. |

### Untested Financial Edge Cases
- **Negative cash flow / Insufficient income:** `savingsRatePercent` returns `0` when `incomePaise === 0`, and negative percentage when `expensePaise > incomePaise` (no floor/UI warning).
- **Irregular / freelance income:** `SafeToSpendCalculator` assumes a fixed `pay_day_of_month` (`daysUntilSalary = Math.max(1, ...)`), which miscalculates daily safe spend for gig workers/freelancers.
- **Historical loans, missed EMIs, changing interest rates:** Completely unsupported in `LoanCalculator` and `LoanService`.
- **Incomplete financial data:** Handled via `SETUP_REQUIRED` in `SafeToSpendCalculator`, **except** `DashboardService.ts:46-48` marks setup complete if `accounts.length > 0` even when `salaryProfile` is null (`payDay` silently defaults to `1`, `emergencyBufferPaise` silently defaults to `₹50,000`).

---

## 6. Security Audit

| Area | Severity | Status / Evidence | Details |
| :--- | :--- | :--- | :--- |
| **Rate Limiting & Brute-Force Protection** | **Critical** | **Confirmed Missing** | Zero rate limiting on `POST /api/v1/auth/login`, `POST /api/v1/auth/register`, `POST /api/v1/statements/parse-pdf` (25 MB limit in `server.ts:48`), or `POST /api/v1/whatsapp/simulate`. Only `WhatsAppLinkService` has an in-memory 5/hr challenge limit (`whatsapp-link.service.ts:9-10`). |
| **HTTP Security Headers & CORS** | **High** | **Confirmed Missing / Permissive** | `app.use(cors())` (`server.ts:36`) allows `*` (any origin). No `helmet` middleware, no `Content-Security-Policy`, no `X-Frame-Options`, no `Strict-Transport-Security`. |
| **Dependency Vulnerability (`zod`)** | **High** | **Confirmed (`npm audit`)** | `zod` `<4.6.6` (`GHSA-mrhx-c7xc-m3w5`, CVSS 7.5, CWE-770): memory exhaustion via oversized constrained collections. Fix available: `zod@4.6.7` (major version bump). |
| **Token Storage & Session Revocation** | **High** | **Confirmed** | JWTs (7-day expiry, `security.ts:80`) are stored in `localStorage` (`AuthModal.tsx:42`), exposing them to XSS. No logout endpoint, token blocklist, or refresh token rotation exists. |
| **Unvalidated API Endpoints** | **High** | **Confirmed** | `LoanController.preview` (`loan.controller.ts:25`), `LoanController.simulatePrepayment` (`loan.controller.ts:57`), `CategoryController.suggest`, and `WhatsAppController.simulateMessage` lack Zod schemas. |
| **Diagnostic & Error Disclosure** | **Medium** | **Confirmed** | `error-handler.ts:57-65` returns raw `err.message` and `err.stack` (`details: err.stack`) in HTTP 500 responses to all clients in production (`commit 1fb2074`). |
| **Secrets & `.env` Hygiene** | **Medium** | **Confirmed** | `.env` exists in workspace root (verified gitignored? Needs verification in `.gitignore`; **do not expose values**). `WhatsAppController.ts:239,306` hardcodes a fallback `phoneId` string (`'1463067220221626'`). |
| **User Isolation (Multi-Tenancy)** | **Low Risk (Strong)** | **Verified** | All core repositories (`Transaction`, `Account`, `Budget`, `Loan`, `Split`, `Obligation`) filter by `user_id = ?`. `authMiddleware` enforces Bearer JWT in production (`auth.middleware.ts:88`) and blocks anonymous mutations in demo mode (`auth.middleware.ts:75-81`). |
| **SQL Injection** | **Low Risk (Strong)** | **Verified** | Queries use parameterized placeholders (`?` / `$1`). Dynamic column updates in `AccountRepository.updateDetails` use an explicit whitelist. |
| **Password Hashing & Webhook Auth** | **Low Risk (Strong)** | **Verified** | `scryptSync` with 16-byte random salt + `timingSafeEqual` (`security.ts:39-59`). Meta webhook verifies `x-hub-signature-256` HMAC-SHA256 in production (`whatsapp.controller.ts:46-65`). |

---

## 7. Performance Audit

### 7.1 Measured Results (Direct Observation)
- **Web Bundle Sizes (`apps/web/dist/assets`, measured via PowerShell `Get-ChildItem`):**
  - Core JS (`index-D4x3yvbw.js`): **268.09 KB** (raw)
  - Core CSS (`index-q04QU8ot.css`): **60.72 KB** (raw)
  - Lazy-loaded feature chunks: `LoansView` **80.08 KB**, `LandingPageView` **39.05 KB**, `TransactionsView` **37.64 KB**, `DashboardView` **22.05 KB**, `WhatsAppView` **15.82 KB**, `SplitsView` **14.14 KB**, `OnboardingModal` **13.74 KB**, `AccountsView` **13.09 KB**.
  - **Assessment:** Code splitting via `React.lazy()` in `App.tsx:5-17` keeps initial load lean; `LoansView` (80 KB) is the heaviest view chunk.
- **Test Execution Timings (Isolated `:memory:` SQLite):**
  - `@artha/domain`: 20/20 tests in **744 ms**.
  - `@artha/api`: 55/55 tests in **33.40 s** (includes scrypt key derivation across auth tests and PDF parsing of `synthetic-statement.pdf` in 497 ms).

### 7.2 Architectural & Database Bottlenecks (Code-Verified, Production Load Untested)
1. **[Critical] PostgreSQL Event-Loop Blocking & Single-Connection Serialization (`postgres-db.ts`, `postgres-worker.mjs`):**
   - Every DB query calls `Atomics.wait()` on the main thread and routes through a single `pg.Pool({ max: 1 })`.
   - **Estimated Impact:** Under 10–20 concurrent users, API response times will queue linearly behind each `10-50 ms` network round-trip to Render PostgreSQL, causing event-loop stalls and 20s timeouts (`process.exit(1)`).
2. **[Medium] N+1 / Repeated Queries:**
   - `ReportService.getCashFlowHistory(userId, 6)` (`report.service.ts:10-27`) executes **12 sequential SQL queries** (6 × 2 queries in `getMonthTotals`) instead of a single `GROUP BY` query.
   - `App.tsx:100-104` fetches `getDashboardOverview()`, `getAccounts()`, and `getCategories()` together on every `refreshAllData()` call, triggering `dataVersion` increments (`App.tsx:114`) that re-fetch `TransactionsView` even when the user is on another tab.
3. **[Medium] Missing Composite Indexes:**
   - `transactions` has `(user_id, transaction_date DESC)` and `(user_id, type)`, but `getMonthTotals` and `getCategorySpending` filter on `(user_id, type, transaction_date)` simultaneously.
4. **[Low] Infrastructure & AI Operating Cost:**
   - Currently **$0 AI cost** (WhatsApp parser and category auto-suggest are 100% deterministic regex/keyword rules).
   - Render Free tier sleeps after 15 min inactivity (observed cold-start >25s in earlier session logs); Render Free PostgreSQL has 90-day / storage limits requiring upgrade for production scale.

---

## 8. Testing Audit

### 8.1 Isolated Test Run Results (Executed During Audit)
- `@artha/domain` (`npm test --workspace=@artha/domain`): **20 / 20 passed** (5 suites, 0 failed, 0 skipped).
- `@artha/api` (`npm test --workspace=@artha/api` using isolated `:memory:` SQLite): **55 / 55 passed** (9 suites, 0 failed, 0 skipped).
- `@artha/web`: **0 automated tests** (no unit, component, or Playwright E2E suite in repo).
- **Untested Environment:** PostgreSQL worker (`postgres-db.ts` / `postgres-worker.mjs`) is **not exercised by any test suite** (`NODE_ENV=test` forces `node:sqlite`), leaving PostgreSQL SQL compatibility (e.g. `INSERT OR REPLACE` in `seed.ts`) completely untested in CI!

### 8.2 Missing Financial & Security Tests
1. Historical loan registration (`start_date` in the past, elapsed EMIs, partial remaining tenure, missed EMIs, rate changes).
2. Guilt-free spending with realistic essential living expenses, ₹0 emergency reserve, negative cash flow, and irregular income.
3. `BudgetService.getBudgetsForMonth` for historical vs. current vs. future months.
4. `LoanController.preview` and `simulatePrepayment` invalid/negative input rejection.
5. Production PostgreSQL integration tests (constraints, `BIGINT` paise, `ON CONFLICT`, concurrent transactions).
6. Frontend component & E2E tests (onboarding edit flow, login/logout, split settlements).

---

## 9. Future Architecture Readiness

| Target Capability | Readiness | Gap Analysis |
| :--- | :---: | :--- |
| **Financial Intelligence Engine** | **Medium** | Pure `@artha/domain` package is the right home for deterministic rules, but needs an `EssentialExpenses` + `CashFlowModel` abstraction and async service layer. |
| **Dynamic Budgeting** | **Low–Medium** | `BudgetEngine` is stateless and month-scoped; needs rollover, category groups (Needs/Wants/Savings), and income-linked auto-allocation. |
| **Debt Optimization** | **Medium** | `LoanCalculator` already has reducing-balance EMI & single-loan prepayment. Needs multi-loan Avalanche vs. Snowball deterministic optimizer and historical loan state tracking. |
| **Personal CFO AI** | **Low** | No LLM orchestration, RAG/context builder, or cost/token budget guardrails exist. **Recommendation:** Keep all math deterministic in `@artha/domain`; feed pre-computed JSON telemetry to AI strictly for explanation/coaching. |
| **Financial Health Score** | **Low** | No scoring engine yet; requires emergency-fund ratio, debt-to-income (DTI), savings rate, and insurance coverage inputs. |
| **Wealth / FIRE / Tax / Insurance / Portfolio** | **Low** | `investments` table exists without CRUD/XIRR/asset-allocation; no tax engine (80C/NPS/New vs Old Regime), no insurance adequacy, no inflation-adjusted Monte Carlo/FIRE simulator. |

---

## 10. Recommended Solutions & Prioritized Roadmap

### Phase 1: Financial Correctness & Integrity (Week 1–2)
- **Tasks:**
  1. Fix `SafeToSpendCalculator` & `DashboardService`: separate *Monthly Surplus / Guilt-Free* from *Multi-Month Emergency Fund*; stop injecting unconfigured ₹50,000 emergency buffer or ₹20,000 investment defaults; incorporate essential living expense baseline; fix `ObligationRepository` date bounds & IST timezone `.toISOString()` shift.
  2. Fix Historical Loans: add `start_date`, `current_outstanding_paise`, and `remaining_months` inputs to `LoansView.tsx`; compute elapsed amortization deterministically from `start_date` when omitted; support EMI payment posting & loan edit/delete.
  3. Fix `BudgetService.getBudgetsForMonth` day-of-month projection for past/future months.
  4. Remove the startup password wipe in `server.ts:99-100`.
- **Dependencies:** None.
- **Acceptance Criteria:**
  - All existing 75 tests pass + ≥15 new domain/API tests covering historical loans, guilt-free edge cases, negative cash flow, and past-month budgets.
  - Zero double-counting between credit card balances, loans, and recurring obligations.

### Phase 2: Async PostgreSQL & Security Hardening (Week 3–4)
- **Tasks:**
  1. Refactor Repositories/Services to `async/await` and replace `PostgresDatabase` (`Atomics.wait` + `Worker` + `max: 1`) with direct async `pg.Pool` (`max: 10-20`).
  2. Replace all SQLite-only SQL (`INSERT OR REPLACE`, `-31` date hacks) with ANSI/PostgreSQL-compatible SQL (`ON CONFLICT`, proper date ranges) and add composite index `(user_id, type, transaction_date)` on `transactions`.
  3. Security hardening: add `helmet`, restrictive `cors({ origin })`, `express-rate-limit` on auth/PDF/WhatsApp endpoints, Zod validation on `LoanController` & `CategoryController`, strip `err.stack` from production 500s (`error-handler.ts`), upgrade `zod` to `>=4.6.7`, and move JWTs to `HttpOnly; Secure; SameSite=Lax` cookies.
- **Dependencies:** Phase 1 complete.
- **Acceptance Criteria:**
  - `npm audit` reports 0 High/Critical vulnerabilities.
  - Integration test suite runs against both SQLite and PostgreSQL without event-loop blocking.
  - Unauthenticated/brute-force login attempts are rate-limited (`429`).

### Phase 3: Performance, Observability & Core Wealth Foundations (Week 5–6)
- **Tasks:**
  1. Optimize `ReportService.getCashFlowHistory` into a single `GROUP BY` query; implement `investments` CRUD + XIRR/asset-allocation and `net_worth_snapshots` monthly cron/job.
  2. Decouple `App.tsx` global `refreshAllData` so views fetch incrementally; add Playwright smoke/E2E tests in CI.
- **Dependencies:** Phase 2 async DB layer.
- **Acceptance Criteria:**
  - Dashboard & Reports API p95 latency < 100 ms under 50 concurrent simulated users.
  - Automated E2E CI pipeline verifying critical user journeys.

### Phase 4: Personal CFO & Intelligence Engine (Week 7+)
- **Tasks:**
  1. Build deterministic `@artha/domain` modules: Financial Health Score (0–100), Avalanche/Snowball Debt Optimizer, Dynamic 50/30/20 Budgeting, FIRE/Retirement Simulator, and Indian Tax (Old vs New Regime) & Term/Health Insurance Adequacy calculator.
  2. Add Personal CFO AI layer consuming *only* deterministic domain outputs (never letting the LLM perform arithmetic), with per-user token quotas and caching.
- **Dependencies:** Phase 3 wealth data & async architecture.
- **Acceptance Criteria:**
  - 100% of numeric figures in AI advisories trace directly to deterministic `@artha/domain` outputs.
  - Sub-2s advisory generation with bounded per-user AI cost.
