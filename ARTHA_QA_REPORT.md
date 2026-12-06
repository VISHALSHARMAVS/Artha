# Artha — Comprehensive QA Report

## 1. Automated Test Execution Summary

| Workspace | Command | Passed | Failed | Scope |
| :--- | :--- | :---: | :---: | :--- |
| `@artha/domain` | `npm test --workspace=@artha/domain` | 45 | 0 | Money, SafeToSpend, Loan fixtures, Budget, Wealth/XIRR/Goals, 7 Intelligence modules, Tax/FIRE/Scenarios |
| `@artha/api` | `npm test --workspace=@artha/api` | 81 | 0 | Layered services, E2E HTTP, Auth/Isolation, WhatsApp, Phase 1A/1B/1C/2/3/4/6 suites |
| `@artha/web` | `npm run build --workspace=@artha/web` | Pass | 0 | TypeScript (`tsc`) + Vite 6 production bundle |

## 2. Known Local Environment Gaps (Unverified Locally)
- **Live PostgreSQL Integration:** `psql`, `pg_ctl`, and `docker` are not installed in this Windows environment; live PostgreSQL pool behavior must be verified against staging `DATABASE_URL` before production deployment.
- **Playwright Browser E2E:** `playwright` package / Chromium browser binary is not installed in `node_modules` (`CHROMIUM_UNAVAILABLE`), so interactive headless browser rendering tests were not executed locally.
