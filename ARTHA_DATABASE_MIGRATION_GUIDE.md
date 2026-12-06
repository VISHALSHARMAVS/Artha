# Artha — Database & Migration Guide

## 1. Dual-Dialect Async Architecture

- `apps/api/src/database/db.ts` provides a unified async `DbClient` (`queryOne`, `queryAll`, `execute`, `execRaw`) and `AsyncLocalStorage`-backed `transaction()` supporting nested `SAVEPOINT`s.
- **Development/Test:** `node:sqlite` (`DatabaseSync` wrapped in `SqliteDbClient`).
- **Production:** Native asynchronous `pg.Pool` (`PostgresService` in `postgres.ts`) with configurable `PG_POOL_MAX`, `PG_IDLE_TIMEOUT_MS`, `PG_CONNECTION_TIMEOUT_MS`, `PG_QUERY_TIMEOUT_MS`, and OID `20`/`1700` `Number` parsers. No `Atomics.wait` or worker bridge remains.

## 2. Versioned Migrations (`apps/api/src/database/migrations.ts`)

| Version | Name | Scope |
| :---: | :--- | :--- |
| `1` | `001_core_and_phase1_schema` | Core tables, `sessions`, `idempotency_keys`, `audit_logs`, `whatsapp_link_challenges` |
| `2` | `002_phase3_composite_indexes` | `idx_transactions_user_type_date`, `idx_obligations_user_active_due` |
| `3` | `003_phase4_wealth_foundation` | `financial_profiles`, `income_sources`, `asset_holdings`, `asset_transactions`, `financial_goals` |

- Migrations run automatically via `runMigrations()` during `initializeDatabase()`.
- `rollbackLastMigration()` reverts the latest applied migration cleanly.

## 3. Logical Backup & Restore (`apps/api/src/database/backup.ts`)

```bash
# Export full logical snapshot
npx tsx apps/api/src/database/backup.ts export ./backups/artha-snapshot.json

# Restore snapshot idempotently (ON CONFLICT DO NOTHING)
npx tsx apps/api/src/database/backup.ts restore ./backups/artha-snapshot.json
```

> **Local Environment Note:** `psql`, `pg_ctl`, and `docker` were not installed in this Windows test environment, so live PostgreSQL execution was not run locally; PostgreSQL compatibility is verified via SQL dialect parity (`$1..$n` parameter translation, `ON CONFLICT` upserts) and must be smoke-tested against a staging PostgreSQL instance before production cutover.
