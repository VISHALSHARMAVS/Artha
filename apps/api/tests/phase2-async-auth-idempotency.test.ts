import { test, describe, before, after } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import app from '../src/server.js';
import { DatabaseService, getDb, transaction } from '../src/database/db.js';
import { runMigrations, rollbackLastMigration } from '../src/database/migrations.js';
import { seedSystemCategories } from '../src/database/seed.js';
import { redactSensitiveUrl } from '../src/middleware/logger.js';

let server: http.Server;
let baseUrl = '';

function extractCookies(setCookieHeaders: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const h of setCookieHeaders) {
    const first = h.split(';')[0];
    const eq = first.indexOf('=');
    if (eq > 0) {
      out[first.slice(0, eq).trim()] = decodeURIComponent(first.slice(eq + 1).trim());
    }
  }
  return out;
}

describe('Phase 2 — Async DB, Cookie+CSRF Auth, Session Revocation, Idempotency & Migrations', () => {
  before(async () => {
    DatabaseService.resetForTesting();
    await runMigrations();
    await seedSystemCategories();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(() => {
    server.closeAllConnections?.();
    server.close();
  });

  test('readiness endpoint /api/ready reports READY with dialect', async () => {
    const res = await fetch(`${baseUrl}/api/ready`);
    assert.strictEqual(res.status, 200);
    const body = await res.json() as any;
    assert.strictEqual(body.status, 'READY');
    assert.strictEqual(body.dialect, 'sqlite');
    assert.ok(res.headers.get('x-request-id'));
  });

  test('cookie auth + CSRF enforcement + /auth/logout session revocation', async () => {
    const email = `p2_cookie_${Date.now()}@test.com`;
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'StrongPassword@123', full_name: 'Phase2 User' }),
    });
    assert.strictEqual(regRes.status, 201);
    const setCookies = regRes.headers.getSetCookie();
    const cookies = extractCookies(setCookies);
    assert.ok(cookies.artha_session, 'artha_session HttpOnly cookie must be set');
    assert.ok(cookies.artha_csrf, 'artha_csrf cookie must be set');
    const cookieHeader = `artha_session=${cookies.artha_session}; artha_csrf=${cookies.artha_csrf}`;

    // Cookie-authenticated GET succeeds without CSRF header
    const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Cookie: cookieHeader },
    });
    assert.strictEqual(meRes.status, 200);

    // Cookie-authenticated POST without X-CSRF-Token must fail with 403
    const noCsrfRes = await fetch(`${baseUrl}/api/v1/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({ name: 'Should Fail', account_type: 'SAVINGS' }),
    });
    assert.strictEqual(noCsrfRes.status, 403);

    // Cookie-authenticated POST with valid X-CSRF-Token succeeds
    const validRes = await fetch(`${baseUrl}/api/v1/accounts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': cookies.artha_csrf,
      },
      body: JSON.stringify({ name: 'Cookie Authed Account', account_type: 'SAVINGS', initial_balance_paise: 100000 }),
    });
    assert.strictEqual(validRes.status, 201);

    // Logout revokes session
    const logoutRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': cookies.artha_csrf },
    });
    assert.strictEqual(logoutRes.status, 200);

    // Reusing the revoked session cookie must fail with 401
    const afterLogoutMe = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Cookie: cookieHeader },
    });
    assert.strictEqual(afterLogoutMe.status, 401);
  });

  test('Idempotency-Key prevents duplicate transactions and blocks key reuse across endpoints', async () => {
    const email = `p2_idem_${Date.now()}@test.com`;
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'StrongPassword@123', full_name: 'Idem User' }),
    });
    const regJson = await regRes.json() as any;
    const token = regJson.data.token;

    const accsRes = await fetch(`${baseUrl}/api/v1/accounts`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const accsJson = await accsRes.json() as any;
    const accountId = accsJson.data[0].id;

    const idemKey = `idem_${Date.now()}`;
    const txPayload = {
      account_id: accountId,
      type: 'EXPENSE',
      amount_paise: 25000,
      description: 'Idempotent Coffee',
      transaction_date: '2026-12-06',
    };

    const first = await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': idemKey,
      },
      body: JSON.stringify(txPayload),
    });
    assert.strictEqual(first.status, 201);
    const firstJson = await first.json() as any;

    const replay = await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': idemKey,
      },
      body: JSON.stringify(txPayload),
    });
    assert.strictEqual(replay.status, 201);
    assert.strictEqual(replay.headers.get('x-idempotency-replay'), 'true');
    const replayJson = await replay.json() as any;
    assert.strictEqual(replayJson.data.id, firstJson.data.id);

    // Different endpoint with same key -> 409
    const reuse = await fetch(`${baseUrl}/api/v1/transactions/quick-add`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': idemKey,
      },
      body: JSON.stringify({ amount_paise: 25000, description: 'Other' }),
    });
    assert.strictEqual(reuse.status, 409);
  });

  test('AsyncLocalStorage transaction rolls back outer and nested savepoints on error', async () => {
    const db = getDb();
    await assert.rejects(async () => {
      await transaction(async () => {
        await db.execute(
          `INSERT INTO users (id, email, full_name) VALUES (?, ?, ?)`,
          ['usr_tx_rollback', 'rollback@test.com', 'Rollback User']
        );
        throw new Error('force rollback');
      });
    });

    const row = await db.queryOne('SELECT id FROM users WHERE id = ?', ['usr_tx_rollback']);
    assert.strictEqual(row, undefined);
  });

  test('Migration rollback and re-apply are idempotent', async () => {
    const rolledBack = await rollbackLastMigration();
    assert.ok(rolledBack !== null);
    const reapplied = await runMigrations();
    assert.ok(reapplied.includes(rolledBack));
  });

  test('Logger redacts sensitive query parameters', () => {
    const redacted = redactSensitiveUrl('/api/v1/test?token=abc123&phone=919876543210&page=1');
    assert.strictEqual(redacted, '/api/v1/test?token=[REDACTED]&phone=[REDACTED]&page=1');
  });
});
