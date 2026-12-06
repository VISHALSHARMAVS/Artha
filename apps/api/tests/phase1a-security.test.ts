import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from '../src/server.js';
import { DatabaseService } from '../src/database/db.js';
import { AuthService } from '../src/services/auth.service.js';
import { LoanService } from '../src/services/loan.service.js';
import { AccountService } from '../src/services/account.service.js';

let server: http.Server;
let baseUrl: string;

async function requestJson(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers || {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, headers: res.headers, body: json };
}

describe('Phase 1A — Security Containment & Isolation Regression Suite', () => {
  let userAToken = '';
  let userAId = '';
  let userBToken = '';
  let userBId = '';

  before(async () => {
    DatabaseService.resetForTesting();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const regA = await AuthService.register({
      email: `sec_a_${Date.now()}@test.com`,
      password: 'Password@123',
      full_name: 'Security User A',
    });
    userAToken = regA.token;
    userAId = regA.user.id;

    const regB = await AuthService.register({
      email: `sec_b_${Date.now()}@test.com`,
      password: 'Password@123',
      full_name: 'Security User B',
    });
    userBToken = regB.token;
    userBId = regB.user.id;
  });

  after(() => {
    server.close();
  });

  test('sets defensive security headers on API responses', async () => {
    const res = await requestJson('/api/health');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers.get('x-content-type-options'), 'nosniff');
    assert.strictEqual(res.headers.get('x-frame-options'), 'DENY');
    assert.ok(res.headers.get('referrer-policy'));
    assert.ok(res.headers.get('content-security-policy'));
  });

  test('validates /loans/preview and /loans/simulate-prepayment with Zod', async () => {
    const previewRes = await requestJson('/api/v1/loans/preview', {
      method: 'POST',
      token: userAToken,
      body: {
        principal_paise: -5000,
        annual_interest_rate: 150,
        tenure_months: 0,
      },
    });
    assert.strictEqual(previewRes.status, 400);
    assert.strictEqual(previewRes.body?.error?.code, 'VALIDATION_ERROR');

    const prepayRes = await requestJson('/api/v1/loans/simulate-prepayment', {
      method: 'POST',
      token: userAToken,
      body: {
        loan_id: '',
        extra_monthly_paise: -100,
      },
    });
    assert.strictEqual(prepayRes.status, 400);
    assert.strictEqual(prepayRes.body?.error?.code, 'VALIDATION_ERROR');
  });

  test('validates /whatsapp/link and /whatsapp/simulate payloads', async () => {
    const linkRes = await requestJson('/api/v1/whatsapp/link', {
      method: 'POST',
      token: userAToken,
      body: { phone_number: '12' },
    });
    assert.strictEqual(linkRes.status, 400);

    const simRes = await requestJson('/api/v1/whatsapp/simulate', {
      method: 'POST',
      token: userAToken,
      body: { message: '' },
    });
    assert.strictEqual(simRes.status, 400);
  });

  test('never exposes stack traces in 500 error responses', async () => {
    const res = await requestJson('/api/v1/loans/nonexistent_id/schedule', {
      method: 'GET',
      token: userAToken,
    });
    assert.strictEqual(res.status >= 400, true);
    assert.strictEqual(res.body?.error?.details, undefined);
    assert.strictEqual(JSON.stringify(res.body).includes('at LoanService'), false);
  });

  test('enforces cross-user isolation on loans and prepayment simulations', async () => {
    const accountsA = await AccountService.getAccounts(userAId);
    const loanA = await LoanService.createLoan({
      loan_name: 'Private Home Loan',
      lender_name: 'SBI',
      original_principal_paise: 10000000,
      annual_interest_rate: 8.5,
      tenure_months: 120,
      start_date: '2025-01-01',
      account_id: accountsA[0].id,
    }, userAId);

    const schedRes = await requestJson(`/api/v1/loans/${loanA.id}/schedule`, {
      method: 'GET',
      token: userBToken,
    });
    assert.strictEqual(schedRes.status, 404);

    const prepayRes = await requestJson('/api/v1/loans/simulate-prepayment', {
      method: 'POST',
      token: userBToken,
      body: {
        loan_id: loanA.id,
        extra_monthly_paise: 500000,
      },
    });
    assert.strictEqual(prepayRes.status, 404);
  });

  test('enforces rate limiting on auth login endpoint when exceeded', async () => {
    let lastStatus = 200;
    for (let i = 0; i < 20; i++) {
      const res = await requestJson('/api/v1/auth/login', {
        method: 'POST',
        body: { email: 'nonexistent@test.com', password: 'WrongPassword123!' },
        headers: { 'x-forwarded-for': '203.0.113.55' },
      });
      lastStatus = res.status;
      if (lastStatus === 429) break;
    }
    assert.strictEqual(lastStatus, 429);
  });
});
