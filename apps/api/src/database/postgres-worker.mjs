import { workerData } from 'node:worker_threads';
import pg from 'pg';

const { port, signal } = workerData;
const url = new URL(process.env.DATABASE_URL);
const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
for (const key of ['sslmode', 'sslcert', 'sslrootcert', 'sslkey']) url.searchParams.delete(key);
const pool = new pg.Pool({
  connectionString: url.href, ssl: local ? false : { rejectUnauthorized: true },
  max: 1, connectionTimeoutMillis: 5000, statement_timeout: 12000,
});
pg.types.setTypeParser(20, Number);
pg.types.setTypeParser(1700, Number);
let session;
port.on('message', async ({ sql, params }) => {
  try {
    if (/^BEGIN/i.test(sql)) session = await pool.connect();
    const result = await (session || pool).query(sql, params);
    if (/^(COMMIT|ROLLBACK;)\b/i.test(sql) || sql === 'ROLLBACK;') {
      session.release();
      session = undefined;
    }
    port.postMessage({ rows: result.rows, count: result.rowCount });
  } catch (error) {
    port.postMessage({ error: error.message });
  } finally {
    Atomics.store(signal, 0, 1);
    Atomics.notify(signal, 0);
  }
});
