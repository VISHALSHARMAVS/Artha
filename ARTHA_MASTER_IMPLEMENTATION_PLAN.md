# Artha — Master Implementation Plan (Phases 2–8)

**Branch:** `feat/personal-cfo-v2` (branched from `master` at `eb2e02b`)  
**Baseline:** Phase 0 Audit + Phase 1A (`49d1582`) + Phase 1B (`06f5dfd`) + Phase 1C (`eb2e02b`)  
**Goal:** Transform Artha into an accurate, secure, fast, and affordable Personal Finance Intelligence & Personal CFO platform for Indian users.

---

## Dependency Graph

```mermaid
flowchart TD
    P1[Phase 1A/1B/1C Baseline] --> P2[Phase 2: Async DB, Cookie Auth, CSRF, Migrations]
    P2 --> P3[Phase 3: Performance, Indexes, Observability, E2E & Load Tests]
    P2 --> P4[Phase 4: Wealth Foundation - Profile, Assets, Net Worth, Goals]
    P4 --> P5[Phase 5: Financial Intelligence Engine - Cash, Debt, Wealth, Risk, Goals, Behavioural, Health Score]
    P5 --> P6[Phase 6: Personal CFO & Hybrid AI Adapter]
    P4 --> P7[Phase 7: Tax, Insurance, FIRE, Scenarios & Education]
    P3 --> P8[Phase 8: Comprehensive QA, Benchmarks & Final Reports]
    P6 --> P8
    P7 --> P8
```

---

## Phase Breakdown & Acceptance Criteria

### Phase 2 — Database and Security Architecture
- **Scope:**
  - Replace synchronous `PostgresDatabase` (`Atomics.wait` + `postgres-worker.mjs`) with a native asynchronous `DatabaseAdapter` supporting `pg.Pool` (configurable `PG_POOL_MAX`, `PG_IDLE_TIMEOUT_MS`, `PG_QUERY_TIMEOUT_MS`, graceful shutdown) and `node:sqlite` (async-wrapped for dev/test).
  - Refactor all repositories, services, and controllers to `async/await` with atomic `transaction(async (tx) => ...)` using dedicated `PoolClient` sessions in PostgreSQL.
  - Introduce versioned database migrations (`schema_migrations` table + `apps/api/src/database/migrations.ts`).
  - Implement `HttpOnly`, `SameSite=Lax`, `Secure` (in HTTPS/prod) cookie-based authentication (`artha_session`), CSRF double-submit token protection (`X-CSRF-Token`), explicit `/auth/logout` with server-side session revocation (`sessions` table), and sensitive-data log redaction.
  - Add idempotency keys for critical financial mutations (`idempotency_keys` table) and concurrency-safe loan/obligation updates.
- **Acceptance Criteria:**
  - Zero `Atomics.wait` or `postgres-worker.mjs` usage.
  - All repositories/services/controllers operate cleanly via `async/await`.
  - Cookie auth + CSRF + logout revocation verified in API tests; Bearer header fallback preserved only where appropriate for non-browser API tests if needed or cookie-first across web client.

### Phase 3 — Performance and Reliability
- **Scope:**
  - Consolidate `ReportService.getCashFlowHistory` from 12 queries into a single `GROUP BY` query.
  - Add composite indexes (`idx_transactions_user_type_date`, `idx_obligations_user_active_due`).
  - Add request correlation IDs (`X-Request-Id`), structured JSON logging with PII/secret redaction, and `/api/health` + `/api/ready` readiness checks.
  - Add database backup/restore CLI utility (`apps/api/src/database/backup.ts`).
  - Optimize frontend `App.tsx` lazy fetching (avoid redundant re-fetches on unrelated tab switches).
  - Add Playwright browser E2E suite (if Chromium available, else document) and authenticated mixed-workload load test script (`1, 10, 25, 50, 100` concurrency).
- **Acceptance Criteria:**
  - Routine API p95 < 300 ms under local load benchmark; zero N+1 cash-flow queries.

### Phase 4 — Complete Wealth Management Foundation
- **Scope:**
  - **Extended Financial Profile:** dependents, household expenses, insurance cover (`term_cover_paise`, `health_cover_paise`), risk preference (`CONSERVATIVE` | `MODERATE` | `AGGRESSIVE`), multiple income sources (`income_sources` table).
  - **Asset & Investment Management:** Full CRUD + investment transactions (`CONTRIBUTION`, `WITHDRAWAL`, `VALUATION`) supporting `SAVINGS`, `FD`, `RD`, `MUTUAL_FUND`, `EQUITY`, `ETF`, `EPF`, `PPF`, `NPS`, `GOLD`, `REAL_ESTATE`, `OTHER`; realized/unrealized gains, XIRR (Newton-Raphson in `@artha/domain`), asset allocation, duplicate-recognition prevention against `INVESTMENT` accounts.
  - **Net Worth:** Complete assets + liabilities + `split_receivables`, historical `net_worth_snapshots` (auto-capture & manual snapshot), liquid vs. illiquid wealth, debt-to-asset ratio.
  - **Financial Goals:** `financial_goals` CRUD (Emergency, House, Education, Marriage, Vehicle, Travel, Retirement, Custom), target amount, deadline, inflation rate, existing savings, required monthly contribution, funding gap, priority.
  - **Frontend:** Unified Wealth & Goals UI (`WealthView.tsx` / `GoalsView.tsx` / enhanced `ReportsView.tsx` & `OnboardingModal.tsx`).

### Phase 5 — Artha Financial Intelligence Engine (`@artha/domain`)
- **Scope:** Deterministic pure-TS modules inside `packages/domain/src/intelligence/`:
  - `cash-intelligence.ts` (adaptive budgeting, subscription detection, cash shortage forecast, essential vs. discretionary).
  - `debt-intelligence.ts` (avalanche vs. snowball multi-loan optimizer, refinancing/balance-transfer break-even with foreclosure/processing fees, CC repayment strategy, distress warnings).
  - `wealth-intelligence.ts` (compound growth, step-up SIP, inflation-adjusted wealth, portfolio concentration, conservative/base/optimistic scenarios).
  - `risk-intelligence.ts` (emergency adequacy, income disruption stress test, DTI, liquidity risk, dependency/insurance gap).
  - `goal-intelligence.ts` (goal affordability, competing goal prioritization, timeline adjustment).
  - `behavioural-intelligence.ts` (spending patterns, lifestyle inflation, recurring unnecessary spend, savings consistency — non-judgmental).
  - `health-score.ts` (versioned 0–100 Financial Health Score across 7 pillars with explainable components and missing-data disclosures).

### Phase 6 — Artha Personal CFO & Hybrid AI Architecture
- **Scope:**
  - Deterministic `PersonalCfoEngine` (`packages/domain/src/cfo/personal-cfo.ts`) answering core decision queries (*Can I afford this?*, *Pay debt or invest?*, *Refinance?*, *Why can't I save?*, *How to reach ₹1 Cr?*, *Job loss impact?*), applying the adaptive 8-tier recommendation hierarchy with structured recommendation objects.
  - Hybrid AI Adapter (`apps/api/src/services/ai/`): provider-independent interface (`MockDeterministicProvider` + optional `OpenAICompatibleProvider` when env credentials exist), privacy-minimized context builder (no raw statements/account numbers/PII), numerical consistency validator, per-user daily quota & cost tracker, prompt-injection sanitization.
  - Frontend `PersonalCfoView.tsx` (Action Centre, CFO Q&A decision simulator, Monthly CFO Review, Health Score drill-down).

### Phase 7 — Advanced Financial Planning (`@artha/domain` + API + UI)
- **Scope:**
  - **Indian Tax Intelligence:** Versioned FY 2025-26 / FY 2026-27 Old vs. New Regime comparison (80C, 80D, HRA, NPS 80CCD(1B), Standard Deduction, 87A rebate, 4% cess) with effective-date metadata & educational disclaimers.
  - **Insurance Intelligence:** Term life (HLV/income-multiple + liabilities − liquid assets) & Health cover adequacy gap analysis (no specific product recommendations).
  - **Retirement & FIRE:** Inflation-adjusted corpus, SWR / sequence-of-returns stress test, required SIP, early retirement scenarios.
  - **Scenario Planning:** Non-mutating what-if simulator (salary change, job loss, new loan, prepayment, major purchase, early retirement).
  - **Financial Education:** Contextual, verified educational cards (`PlanningView.tsx`).

### Phase 8 — Comprehensive QA & Final Deliverables
- **Scope:**
  - Run all unit, independent fixture, API integration, security, concurrency, migration/rollback, backup/restore, load (`1, 10, 25, 50, 100` users), and browser E2E tests.
  - Deliver all 10 required markdown reports.
