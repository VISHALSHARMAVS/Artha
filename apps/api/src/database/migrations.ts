import { DatabaseService, getDb } from './db.js';

export interface Migration {
  version: number;
  name: string;
  up: () => Promise<void>;
  down: () => Promise<void>;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: '001_core_and_phase1_schema',
    up: async () => {
      await DatabaseService.ensureInitialized();
    },
    down: async () => {
      // Base schema rollback is intentionally a no-op to preserve user records
    },
  },
  {
    version: 2,
    name: '002_phase3_composite_indexes',
    up: async () => {
      const db = getDb();
      await db.execRaw('CREATE INDEX IF NOT EXISTS idx_transactions_user_type_date ON transactions(user_id, type, transaction_date DESC);');
      await db.execRaw('CREATE INDEX IF NOT EXISTS idx_obligations_user_active_due ON recurring_obligations(user_id, is_active, next_due_date);');
    },
    down: async () => {
      const db = getDb();
      await db.execRaw('DROP INDEX IF EXISTS idx_transactions_user_type_date;');
      await db.execRaw('DROP INDEX IF EXISTS idx_obligations_user_active_due;');
    },
  },
  {
    version: 3,
    name: '003_phase4_wealth_foundation',
    up: async () => {
      const db = getDb();
      await db.execRaw(`
        CREATE TABLE IF NOT EXISTS financial_profiles (
          user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          age INTEGER NOT NULL DEFAULT 30,
          retirement_age INTEGER NOT NULL DEFAULT 60,
          risk_appetite TEXT NOT NULL DEFAULT 'MODERATE',
          dependents_count INTEGER NOT NULL DEFAULT 0,
          tax_regime TEXT NOT NULL DEFAULT 'NEW',
          annual_gross_income_paise INTEGER NOT NULL DEFAULT 0,
          health_insurance_cover_paise INTEGER NOT NULL DEFAULT 0,
          term_life_cover_paise INTEGER NOT NULL DEFAULT 0,
          annual_80c_paise INTEGER NOT NULL DEFAULT 0,
          annual_80d_paise INTEGER NOT NULL DEFAULT 0,
          annual_nps_80ccd1b_paise INTEGER NOT NULL DEFAULT 0,
          hra_exemption_paise INTEGER NOT NULL DEFAULT 0,
          home_loan_interest_24b_paise INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
        );
        CREATE TABLE IF NOT EXISTS income_sources (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          source_name TEXT NOT NULL,
          income_type TEXT NOT NULL DEFAULT 'SALARIED',
          monthly_amount_paise INTEGER NOT NULL,
          is_stable INTEGER NOT NULL DEFAULT 1,
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
        );
        CREATE TABLE IF NOT EXISTS asset_holdings (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
          name TEXT NOT NULL,
          asset_class TEXT NOT NULL,
          sub_type TEXT DEFAULT '',
          institution_or_folio TEXT DEFAULT '',
          invested_paise INTEGER NOT NULL DEFAULT 0,
          current_value_paise INTEGER NOT NULL DEFAULT 0,
          units REAL NOT NULL DEFAULT 0,
          expected_annual_return_pct REAL NOT NULL DEFAULT 10,
          maturity_date TEXT,
          lock_in_end_date TEXT,
          is_emergency_reserve INTEGER NOT NULL DEFAULT 0,
          last_valued_at TEXT NOT NULL,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
          updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
        );
        CREATE TABLE IF NOT EXISTS asset_transactions (
          id TEXT PRIMARY KEY,
          holding_id TEXT NOT NULL REFERENCES asset_holdings(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          tx_type TEXT NOT NULL,
          tx_date TEXT NOT NULL,
          amount_paise INTEGER NOT NULL,
          units REAL NOT NULL DEFAULT 0,
          notes TEXT DEFAULT '',
          created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
        );
        CREATE TABLE IF NOT EXISTS financial_goals (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'WEALTH',
          target_amount_paise INTEGER NOT NULL,
          current_allocated_paise INTEGER NOT NULL DEFAULT 0,
          monthly_sip_paise INTEGER NOT NULL DEFAULT 0,
          target_date TEXT NOT NULL,
          priority TEXT NOT NULL DEFAULT 'IMPORTANT',
          expected_return_pct REAL NOT NULL DEFAULT 10,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
          updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
        );
      `);
    },
    down: async () => {
      const db = getDb();
      await db.execRaw(`
        DROP TABLE IF EXISTS financial_goals;
        DROP TABLE IF EXISTS asset_transactions;
        DROP TABLE IF EXISTS asset_holdings;
        DROP TABLE IF EXISTS income_sources;
        DROP TABLE IF EXISTS financial_profiles;
      `);
    },
  },
];

export async function runMigrations(): Promise<number[]> {
  await DatabaseService.ensureInitialized();
  const db = getDb();
  await db.execRaw(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    );
  `);

  const appliedRows = await db.queryAll<{ version: number }>('SELECT version FROM schema_migrations ORDER BY version ASC');
  const applied = new Set(appliedRows.map((r) => Number(r.version)));
  const newlyApplied: number[] = [];

  for (const migration of MIGRATIONS) {
    if (!applied.has(migration.version)) {
      await migration.up();
      await db.execute(
        'INSERT INTO schema_migrations (version, name) VALUES (?, ?) ON CONFLICT (version) DO NOTHING',
        [migration.version, migration.name]
      );
      newlyApplied.push(migration.version);
    }
  }

  return newlyApplied;
}

export async function rollbackLastMigration(): Promise<number | null> {
  const db = getDb();
  const last = await db.queryOne<{ version: number }>('SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1');
  if (!last) return null;
  const migration = MIGRATIONS.find((m) => m.version === Number(last.version));
  if (migration) {
    await migration.down();
    await db.execute('DELETE FROM schema_migrations WHERE version = ?', [migration.version]);
    return migration.version;
  }
  return null;
}
