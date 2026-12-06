import { DatabaseSync } from 'node:sqlite';
import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PostgresService } from './postgres.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_DIR = path.resolve(__dirname, '../../data');
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const DB_PATH = process.env.NODE_ENV === 'test'
  ? ':memory:'
  : path.join(DB_DIR, 'artha.db');

export interface DbRunResult {
  changes: number;
}

export interface DbClient {
  readonly dialect: 'sqlite' | 'postgres';
  queryOne<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<T | undefined>;
  queryAll<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<T[]>;
  execute(sql: string, params?: unknown[]): Promise<DbRunResult>;
  execRaw(sql: string): Promise<void>;
}

function toPgPlaceholders(sql: string): string {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

class SqliteDbClient implements DbClient {
  readonly dialect = 'sqlite' as const;
  constructor(private readonly db: DatabaseSync) {}

  async queryOne<T = Record<string, any>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    return this.db.prepare(sql).get(...(params as any[])) as T | undefined;
  }

  async queryAll<T = Record<string, any>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.db.prepare(sql).all(...(params as any[])) as T[];
  }

  async execute(sql: string, params: unknown[] = []): Promise<DbRunResult> {
    const res = this.db.prepare(sql).run(...(params as any[]));
    return { changes: Number(res.changes ?? 0) };
  }

  async execRaw(sql: string): Promise<void> {
    this.db.exec(sql);
  }
}

class PostgresDbClient implements DbClient {
  readonly dialect = 'postgres' as const;
  constructor(private readonly runner: pg.Pool | pg.PoolClient) {}

  async queryOne<T = Record<string, any>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    const res = await this.runner.query(toPgPlaceholders(sql), params as any[]);
    return res.rows[0] as T | undefined;
  }

  async queryAll<T = Record<string, any>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const res = await this.runner.query(toPgPlaceholders(sql), params as any[]);
    return res.rows as T[];
  }

  async execute(sql: string, params: unknown[] = []): Promise<DbRunResult> {
    const res = await this.runner.query(toPgPlaceholders(sql), params as any[]);
    return { changes: res.rowCount ?? 0 };
  }

  async execRaw(sql: string): Promise<void> {
    await this.runner.query(sql);
  }
}

interface TxContext {
  client: DbClient;
  depth: number;
}

const txStorage = new AsyncLocalStorage<TxContext>();

export class DatabaseService {
  private static sqliteInstance: DatabaseSync | null = null;
  private static initialized = false;
  private static initPromise: Promise<void> | null = null;

  static isPostgresMode(): boolean {
    return Boolean(process.env.DATABASE_URL && process.env.NODE_ENV !== 'test');
  }

  private static getSqliteInstance(): DatabaseSync {
    if (!this.sqliteInstance) {
      this.sqliteInstance = new DatabaseSync(DB_PATH);
      this.sqliteInstance.exec('PRAGMA foreign_keys = ON;');
      this.sqliteInstance.exec('PRAGMA busy_timeout = 5000;');
      if (DB_PATH !== ':memory:') {
        this.sqliteInstance.exec('PRAGMA journal_mode = WAL;');
        this.sqliteInstance.exec('PRAGMA synchronous = NORMAL;');
      }
    }
    return this.sqliteInstance;
  }

  static getDb(): DbClient {
    const activeTx = txStorage.getStore();
    if (activeTx) {
      return activeTx.client;
    }
    if (this.isPostgresMode()) {
      return new PostgresDbClient(PostgresService.getPool());
    }
    const sqlite = this.getSqliteInstance();
    if (!this.initialized) {
      this.initSchemaSyncForSqlite(sqlite);
      this.initialized = true;
    }
    return new SqliteDbClient(sqlite);
  }

  static resolveSchemaPath(): string | null {
    const candidates = [
      path.resolve(__dirname, 'schema.sql'),
      path.resolve(__dirname, '../../src/database/schema.sql'),
      path.resolve(process.cwd(), 'apps/api/src/database/schema.sql'),
      path.resolve(process.cwd(), 'src/database/schema.sql'),
    ];
    return candidates.find((p) => fs.existsSync(p)) || null;
  }

  private static initSchemaSyncForSqlite(db: DatabaseSync): void {
    const schemaPath = this.resolveSchemaPath();
    if (!schemaPath) return;
    const sql = fs.readFileSync(schemaPath, 'utf8');
    db.exec(sql);
    const sqliteMigrations = [
      "ALTER TABLE users ADD COLUMN password_hash TEXT DEFAULT '';",
      "ALTER TABLE users ADD COLUMN password_salt TEXT DEFAULT '';",
      "ALTER TABLE users ADD COLUMN phone_number TEXT UNIQUE;",
      "ALTER TABLE users ADD COLUMN whatsapp_linked INTEGER DEFAULT 0;",
      "ALTER TABLE transactions ADD COLUMN is_split INTEGER DEFAULT 0;",
      "ALTER TABLE transactions ADD COLUMN is_refund INTEGER DEFAULT 0;",
      "ALTER TABLE transactions ADD COLUMN personal_share_paise INTEGER;",
      "ALTER TABLE salary_profiles ADD COLUMN income_type TEXT NOT NULL DEFAULT 'SALARIED';",
      "ALTER TABLE salary_profiles ADD COLUMN essential_living_expenses_paise INTEGER;",
      "ALTER TABLE salary_profiles ADD COLUMN existing_emergency_reserve_paise INTEGER DEFAULT 0;",
      "ALTER TABLE salary_profiles ADD COLUMN monthly_emergency_contribution_paise INTEGER DEFAULT 0;",
      "ALTER TABLE loans ADD COLUMN first_emi_date TEXT;",
      "ALTER TABLE loans ADD COLUMN reconciled_at TEXT;",
      "ALTER TABLE loans ADD COLUMN reconciled_balance_paise INTEGER;",
      "ALTER TABLE loans ADD COLUMN balance_source TEXT DEFAULT 'ESTIMATED';",
      "ALTER TABLE loans ADD COLUMN updated_at TEXT DEFAULT CURRENT_TIMESTAMP;",
      "ALTER TABLE recurring_obligations ADD COLUMN is_credit_card_bill INTEGER NOT NULL DEFAULT 0;",
      "ALTER TABLE recurring_obligations ADD COLUMN linked_account_id TEXT;",
      "ALTER TABLE recurring_obligations ADD COLUMN statement_balance_paise INTEGER;",
      "ALTER TABLE recurring_obligations ADD COLUMN minimum_due_paise INTEGER;",
    ];
    for (const stmt of sqliteMigrations) {
      try {
        db.exec(stmt);
      } catch {
        // Column already exists
      }
    }
  }

  static async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      if (this.isPostgresMode()) {
        const schemaPath = this.resolveSchemaPath();
        if (schemaPath) {
          const sql = fs.readFileSync(schemaPath, 'utf8');
          const pgSql = sql
            .replace('PRAGMA foreign_keys = ON;', '')
            .replace(/(\w+_paise) INTEGER/g, '$1 BIGINT');
          const pool = PostgresService.getPool();
          await pool.query(pgSql);
          await pool.query('ALTER TABLE transactions ADD COLUMN IF NOT EXISTS rowid BIGINT GENERATED BY DEFAULT AS IDENTITY');
          await pool.query("ALTER TABLE salary_profiles ADD COLUMN IF NOT EXISTS income_type TEXT NOT NULL DEFAULT 'SALARIED'");
          await pool.query('ALTER TABLE salary_profiles ADD COLUMN IF NOT EXISTS essential_living_expenses_paise BIGINT');
          await pool.query('ALTER TABLE salary_profiles ADD COLUMN IF NOT EXISTS existing_emergency_reserve_paise BIGINT DEFAULT 0');
          await pool.query('ALTER TABLE salary_profiles ADD COLUMN IF NOT EXISTS monthly_emergency_contribution_paise BIGINT DEFAULT 0');
          await pool.query('ALTER TABLE loans ADD COLUMN IF NOT EXISTS first_emi_date TEXT');
          await pool.query('ALTER TABLE loans ADD COLUMN IF NOT EXISTS reconciled_at TEXT');
          await pool.query('ALTER TABLE loans ADD COLUMN IF NOT EXISTS reconciled_balance_paise BIGINT');
          await pool.query("ALTER TABLE loans ADD COLUMN IF NOT EXISTS balance_source TEXT DEFAULT 'ESTIMATED'");
          await pool.query('ALTER TABLE loans ADD COLUMN IF NOT EXISTS updated_at TEXT DEFAULT CURRENT_TIMESTAMP');
          await pool.query('ALTER TABLE recurring_obligations ADD COLUMN IF NOT EXISTS is_credit_card_bill INTEGER NOT NULL DEFAULT 0');
          await pool.query('ALTER TABLE recurring_obligations ADD COLUMN IF NOT EXISTS linked_account_id TEXT');
          await pool.query('ALTER TABLE recurring_obligations ADD COLUMN IF NOT EXISTS statement_balance_paise BIGINT');
          await pool.query('ALTER TABLE recurring_obligations ADD COLUMN IF NOT EXISTS minimum_due_paise BIGINT');
          await pool.query('ALTER TABLE transactions ADD COLUMN IF NOT EXISTS is_refund INTEGER DEFAULT 0');
        }
      } else {
        const sqlite = this.getSqliteInstance();
        this.initSchemaSyncForSqlite(sqlite);
      }
      this.initialized = true;
    })();

    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  /**
   * Executes an atomic async transaction with dedicated connection binding via AsyncLocalStorage.
   * Supports nested transactions via SQL SAVEPOINTs.
   */
  static async transaction<T>(callback: () => Promise<T> | T): Promise<T> {
    await this.ensureInitialized();
    const existingCtx = txStorage.getStore();

    if (existingCtx) {
      const nextDepth = existingCtx.depth + 1;
      const spName = `sp_${nextDepth}`;
      await existingCtx.client.execRaw(`SAVEPOINT ${spName};`);
      try {
        const result = await txStorage.run({ client: existingCtx.client, depth: nextDepth }, callback);
        await existingCtx.client.execRaw(`RELEASE SAVEPOINT ${spName};`);
        return result;
      } catch (err) {
        try { await existingCtx.client.execRaw(`ROLLBACK TO SAVEPOINT ${spName};`); } catch {}
        throw err;
      }
    }

    if (this.isPostgresMode()) {
      const poolClient = await PostgresService.getPool().connect();
      const client = new PostgresDbClient(poolClient);
      await client.execRaw('BEGIN;');
      try {
        const result = await txStorage.run({ client, depth: 1 }, callback);
        await client.execRaw('COMMIT;');
        return result;
      } catch (err) {
        try { await client.execRaw('ROLLBACK;'); } catch {}
        throw err;
      } finally {
        poolClient.release();
      }
    } else {
      const client = new SqliteDbClient(this.getSqliteInstance());
      await client.execRaw('BEGIN TRANSACTION;');
      try {
        const result = await txStorage.run({ client, depth: 1 }, callback);
        await client.execRaw('COMMIT;');
        return result;
      } catch (err) {
        try { await client.execRaw('ROLLBACK;'); } catch {}
        throw err;
      }
    }
  }

  static async close(): Promise<void> {
    if (this.sqliteInstance) {
      this.sqliteInstance.close();
      this.sqliteInstance = null;
    }
    await PostgresService.close();
    this.initialized = false;
  }

  static resetForTesting(): void {
    if (this.sqliteInstance) {
      this.sqliteInstance.close();
      this.sqliteInstance = null;
    }
    this.initialized = false;
    this.initPromise = null;
  }
}

export const getDb = () => DatabaseService.getDb();
export const transaction = <T>(cb: () => Promise<T> | T) => DatabaseService.transaction(cb);
