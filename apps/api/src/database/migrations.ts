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
