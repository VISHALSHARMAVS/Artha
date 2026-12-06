import pg from 'pg';

const { Pool } = pg;

// Parse PostgreSQL BIGINT (OID 20) and NUMERIC (OID 1700) into safe JS numbers for paise arithmetic
pg.types.setTypeParser(20, (val: string) => Number(val));
pg.types.setTypeParser(1700, (val: string) => Number(val));

export class PostgresService {
  private static pool: pg.Pool | null = null;

  static isConfigured(): boolean {
    return Boolean(process.env.DATABASE_URL);
  }

  static getPool(): pg.Pool {
    if (!this.pool) {
      const connectionString = process.env.DATABASE_URL;
      if (!connectionString) {
        throw new Error('DATABASE_URL is not configured');
      }

      const parsed = new URL(connectionString);
      const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
      const sslMode = parsed.searchParams.get('sslmode');
      for (const key of ['sslmode', 'sslcert', 'sslrootcert', 'sslkey']) {
        parsed.searchParams.delete(key);
      }

      let ssl: false | { rejectUnauthorized: boolean; ca?: string } = false;
      if (!isLocal && sslMode !== 'disable') {
        const customCa = process.env.PG_SSL_CA;
        if (customCa) {
          ssl = { ca: customCa, rejectUnauthorized: true };
        } else {
          const strictVerify = process.env.PG_SSL_REJECT_UNAUTHORIZED === 'true' || sslMode === 'verify-full';
          ssl = { rejectUnauthorized: strictVerify };
        }
      }

      this.pool = new Pool({
        connectionString: parsed.href,
        ssl,
        max: Number(process.env.PG_POOL_MAX || 15),
        idleTimeoutMillis: Number(process.env.PG_IDLE_TIMEOUT_MS || 30000),
        connectionTimeoutMillis: Number(process.env.PG_CONNECTION_TIMEOUT_MS || 5000),
        statement_timeout: Number(process.env.PG_QUERY_TIMEOUT_MS || 12000),
      });

      this.pool.on('error', (err) => {
        console.error('Unexpected error on idle PostgreSQL client:', err);
      });
    }
    return this.pool;
  }

  static async testConnection(): Promise<{ ok: boolean; version?: string; error?: string }> {
    try {
      const pool = this.getPool();
      const res = await pool.query('SELECT version();');
      return { ok: true, version: res.rows[0]?.version };
    } catch (err: any) {
      return { ok: false, error: err.message };
    }
  }

  static getPoolMetrics() {
    if (!this.pool) return null;
    return {
      totalCount: this.pool.totalCount,
      idleCount: this.pool.idleCount,
      waitingCount: this.pool.waitingCount,
    };
  }

  static async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }
}
