# Artha — Performance & Load Benchmark Report

## 1. Optimizations Implemented
- **Event-Loop Unblocking:** Removed synchronous `Atomics.wait` / `postgres-worker.mjs` bridge in favor of native async `pg.Pool` (`Phase 2`).
- **Query Consolidation (`ReportService.getCashFlowHistory`):** Replaced 6 sequential per-month queries with a single `GROUP BY substr(transaction_date, 1, 7)` query (`Phase 3`).
- **Composite Indexes:** Added `idx_transactions_user_type_date` and `idx_obligations_user_active_due`.
- **Frontend Lazy Loading & Fetch Reduction:** Route views are code-split via `React.lazy`; `App.tsx` skips dashboard/accounts/categories fetches while on the landing view and caches categories across refreshes.

## 2. Measured Authenticated Load Benchmark (`apps/api/scripts/load-test.ts`)
Mixed authenticated workload (`GET /dashboard/overview`, `GET /transactions`, `GET /reports/cash-flow`, `GET /api/ready`, `POST /transactions` with `Idempotency-Key`) against local SQLite runtime:

| Concurrency | Total Requests | Total Time (ms) | Throughput (req/s) | p50 (ms) | p95 (ms) | p99 (ms) | Errors |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | 10 | 120.5 | 83.0 | 4.64 | 53.00 | 53.00 | 0 |
| 10 | 100 | 210.1 | 475.9 | 20.22 | 33.80 | 37.64 | 0 |
| 25 | 250 | 493.5 | 506.6 | 41.91 | 83.98 | 87.05 | 0 |
| 50 | 500 | 807.5 | 619.2 | 81.97 | 115.88 | 129.23 | 0 |
| 100 | 1,000 | 1,427.7 | 700.4 | 144.88 | 207.05 | 295.59 | 0 |

## 3. Production Web Bundle Sizes (`vite build`)
- Main entry `index-*.js`: `272.73 kB` (`83.09 kB` gzip)
- Lazy-loaded feature chunks: `PersonalCfoView` (`2.27 kB` gzip), `PlanningView` (`2.50 kB` gzip), `WealthView` (`3.45 kB` gzip), `DashboardView` (`5.50 kB` gzip).
