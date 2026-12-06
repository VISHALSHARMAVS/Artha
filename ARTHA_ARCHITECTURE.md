# Artha — System Architecture

**Branch:** `feat/personal-cfo-v2`  
**Stack:** TypeScript Monorepo (`@artha/domain`, `@artha/api`, `@artha/web`), Express 4, SQLite (`node:sqlite`) / PostgreSQL (`pg.Pool`), React 19 + Vite 6 + Tailwind CSS.

## 1. Monorepo Package Architecture

- **`packages/domain` (`@artha/domain`)**: Zero-dependency deterministic financial & intelligence core + Zod v4 schemas.
  - `money.ts`: Integer paise arithmetic (`Money`) and Indian numbering formatting (`en-IN`).
  - `date-ist.ts`: IST (`Asia/Kolkata`) date boundaries and month-end clamping (`addMonthsClamped`).
  - `safe-to-spend.ts`: Essential-living-protected Guilt-Free & Safe-to-Spend calculator.
  - `loan.ts`: Reducing-balance EMI, historical amortization, prepayment (`TENURE_REDUCTION` / `EMI_REDUCTION`), negative-amortization detection.
  - `budget.ts`: Mode-separated (`HISTORICAL`, `CURRENT`, `FUTURE`) budget pacing.
  - `wealth.ts`: Annualized XIRR (Newton-Raphson + bisection fallback), asset allocation, goal SIP projections, anti-duplication `computeNetWorth`.
  - `intelligence/`: 7 deterministic modules (`cash`, `debt`, `wealth`, `risk`, `goal`, `behavioural`, `health-score`).
  - `cfo/personal-cfo-engine.ts`: 8-tier capital allocation hierarchy & deterministic Decision Q&A.
  - `planning/`: FY 2025-26 Old vs New Indian Tax comparison, FIRE simulator, non-mutating scenario simulator, financial education catalog.
- **`apps/api` (`@artha/api`)**: Layered Express API (`routes` -> `middleware` -> `controllers` -> `services` -> `repositories` -> `database`).
  - Async `DbClient` (`db.ts`) supporting `SqliteDbClient` and `PostgresDbClient` (`pg.Pool` via `postgres.ts`) with `AsyncLocalStorage`-backed `transaction()` & `SAVEPOINT` nesting.
  - Versioned migrations (`migrations.ts`), logical backup/restore CLI (`backup.ts`), hybrid AI adapter + guardrails (`services/ai/`).
- **`apps/web` (`@artha/web`)**: Code-split React 19 SPA with lazy-loaded views (`DashboardView`, `TransactionsView`, `SplitsView`, `AccountsView`, `BudgetsView`, `LoansView`, `WealthView`, `PersonalCfoView`, `PlanningView`, `ReportsView`, `WhatsAppView`).
