import http from 'node:http';
import app, { initializeDatabase } from '../src/server.js';
import { DatabaseService } from '../src/database/db.js';
import { AuthService } from '../src/services/auth.service.js';
import { AccountService } from '../src/services/account.service.js';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function runConcurrencyLevel(
  baseUrl: string,
  concurrency: number,
  requestsPerUser: number,
  tokens: Array<{ token: string; accountId: string }>
) {
  const latencies: number[] = [];
  let errors = 0;
  const startedAt = performance.now();

  const workers = Array.from({ length: concurrency }, async (_, workerIdx) => {
    const { token, accountId } = tokens[workerIdx % tokens.length];
    for (let i = 0; i < requestsPerUser; i++) {
      const op = i % 5;
      const t0 = performance.now();
      try {
        let res: Response;
        if (op === 0) {
          res = await fetch(`${baseUrl}/api/v1/dashboard/overview`, {
            headers: { Authorization: `Bearer ${token}` },
          });
        } else if (op === 1) {
          res = await fetch(`${baseUrl}/api/v1/transactions?page=1&limit=20`, {
            headers: { Authorization: `Bearer ${token}` },
          });
        } else if (op === 2) {
          res = await fetch(`${baseUrl}/api/v1/reports/cash-flow?months=6`, {
            headers: { Authorization: `Bearer ${token}` },
          });
        } else if (op === 3) {
          res = await fetch(`${baseUrl}/api/ready`);
        } else {
          res = await fetch(`${baseUrl}/api/v1/transactions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
              'Idempotency-Key': `load_${concurrency}_${workerIdx}_${i}`,
            },
            body: JSON.stringify({
              account_id: accountId,
              type: 'EXPENSE',
              amount_paise: 15000,
              description: 'Load Test Coffee',
              transaction_date: '2026-12-06',
            }),
          });
        }
        await res.arrayBuffer();
        if (!res.ok) errors++;
      } catch {
        errors++;
      } finally {
        latencies.push(performance.now() - t0);
      }
    }
  });

  await Promise.all(workers);
  const totalMs = performance.now() - startedAt;
  const sorted = [...latencies].sort((a, b) => a - b);
  const totalRequests = concurrency * requestsPerUser;
  return {
    concurrency,
    totalRequests,
    totalMs: Number(totalMs.toFixed(1)),
    rps: Number(((totalRequests / totalMs) * 1000).toFixed(1)),
    p50Ms: Number(percentile(sorted, 50).toFixed(2)),
    p95Ms: Number(percentile(sorted, 95).toFixed(2)),
    p99Ms: Number(percentile(sorted, 99).toFixed(2)),
    errors,
  };
}

async function main() {
  process.env.NODE_ENV = 'test';
  DatabaseService.resetForTesting();
  await initializeDatabase();

  const tokens: Array<{ token: string; accountId: string }> = [];
  for (let u = 0; u < 10; u++) {
    const reg = await AuthService.register({
      email: `load_user_${u}_${Date.now()}@test.com`,
      password: 'StrongPassword@123',
      full_name: `Load User ${u}`,
    });
    const accs = await AccountService.getAccounts(reg.user.id);
    tokens.push({ token: reg.token, accountId: accs[0].id });
  }

  let server: http.Server;
  let baseUrl = '';
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  const levels = [1, 10, 25, 50, 100];
  const results = [];
  for (const c of levels) {
    const r = await runConcurrencyLevel(baseUrl, c, 10, tokens);
    results.push(r);
  }

  console.log(JSON.stringify({ dialect: DatabaseService.getDb().dialect, results }, null, 2));

  server!.closeAllConnections?.();
  server!.close();
  await DatabaseService.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
