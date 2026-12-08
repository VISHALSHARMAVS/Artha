import { test, describe, before, after } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import app, { initializeDatabase } from '../src/server.js';
import { DatabaseService } from '../src/database/db.js';

let server: http.Server;
let baseUrl = '';

function extractCookies(setCookieHeaders: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const h of setCookieHeaders) {
    const first = h.split(';')[0];
    const eq = first.indexOf('=');
    if (eq > 0) out[first.slice(0, eq).trim()] = decodeURIComponent(first.slice(eq + 1).trim());
  }
  return out;
}

describe('Phase 8 — End-to-End HTTP Verification of All New Features (Phases 4–7)', () => {
  let cookieHeader = '';
  let csrfToken = '';

  before(async () => {
    DatabaseService.resetForTesting();
    await initializeDatabase();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `e2e_v2_${Date.now()}@test.com`,
        password: 'StrongPassword@123',
        full_name: 'E2E Verifier',
      }),
    });
    assert.strictEqual(regRes.status, 201);
    const cookies = extractCookies(regRes.headers.getSetCookie());
    cookieHeader = `artha_session=${cookies.artha_session}; artha_csrf=${cookies.artha_csrf}`;
    csrfToken = cookies.artha_csrf;
  });

  after(() => {
    server.closeAllConnections?.();
    server.close();
  });

  async function apiCall(method: string, path: string, body?: unknown) {
    const headers: Record<string, string> = { Cookie: cookieHeader };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET') headers['X-CSRF-Token'] = csrfToken;

    const res = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json()) as any;
    return { status: res.status, json };
  }

  test('Wealth, Intelligence, Personal CFO, and Tax/FIRE/Scenario endpoints all work end-to-end', async () => {
    // 1. Wealth Profile & Income Source
    const profRes = await apiCall('PUT', '/wealth/profile', {
      age: 31,
      retirement_age: 55,
      risk_appetite: 'MODERATE',
      dependents_count: 1,
      tax_regime: 'NEW',
      annual_gross_income_paise: 180000000,
      health_insurance_cover_paise: 100000000,
      term_life_cover_paise: 1500000000,
      annual_80c_paise: 15000000,
      annual_80d_paise: 2500000,
      annual_nps_80ccd1b_paise: 5000000,
      hra_exemption_paise: 0,
      home_loan_interest_24b_paise: 0,
    });
    assert.strictEqual(profRes.status, 200);
    assert.strictEqual(profRes.json.data.age, 31);

    // 2. Holdings & XIRR
    const holdRes = await apiCall('POST', '/wealth/holdings', {
      name: 'Parag Parikh Flexi Cap',
      asset_class: 'MUTUAL_FUND',
      invested_paise: 50000000,
      current_value_paise: 62000000,
      purchase_date: '2024-06-01',
    });
    assert.strictEqual(holdRes.status, 201);
    const holdingId = holdRes.json.data.id;

    const portRes = await apiCall('GET', '/wealth/holdings');
    assert.strictEqual(portRes.status, 200);
    assert.strictEqual(portRes.json.data.holdings.length, 1);

    // 3. Net Worth & Snapshot
    const nwRes = await apiCall('GET', '/wealth/net-worth');
    assert.strictEqual(nwRes.status, 200);
    assert.strictEqual(nwRes.json.data.current.investmentAssetsPaise, 62000000);

    const snapRes = await apiCall('POST', '/wealth/net-worth/snapshot', {});
    assert.strictEqual(snapRes.status, 201);

    // 4. Goals CRUD
    const goalRes = await apiCall('POST', '/wealth/goals', {
      title: 'Home Downpayment',
      category: 'HOME',
      target_amount_paise: 250000000,
      current_allocated_paise: 50000000,
      monthly_sip_paise: 3500000,
      target_date: '2030-01-01',
      priority: 'ESSENTIAL',
      expected_return_pct: 12,
    });
    assert.strictEqual(goalRes.status, 201);
    const goalId = goalRes.json.data.id;

    const goalsList = await apiCall('GET', '/wealth/goals');
    assert.strictEqual(goalsList.status, 200);
    assert.strictEqual(goalsList.json.data.length, 1);

    // 5. Phase 5 Intelligence
    const intelRes = await apiCall('GET', '/intelligence/summary');
    assert.strictEqual(intelRes.status, 200);
    assert.ok(typeof intelRes.json.data.healthScore.totalScore === 'number');

    // 6. Phase 6 Personal CFO
    const cfoBrief = await apiCall('GET', '/cfo/briefing');
    assert.strictEqual(cfoBrief.status, 200);
    assert.ok(Array.isArray(cfoBrief.json.data.action_plan));

    const cfoAsk = await apiCall('POST', '/cfo/ask', { question: 'Can I afford a ₹20,000 phone?' });
    assert.strictEqual(cfoAsk.status, 200);
    assert.ok(['APPROVED', 'CAUTION', 'DEFER', 'INFO'].includes(cfoAsk.json.data.verdict));

    // 7. Phase 7 Planning (Tax, FIRE, Scenario, Education)
    const taxRes = await apiCall('POST', '/planning/tax-compare', {
      annual_gross_income_paise: 150000000,
      deduction_80c_paise: 15000000,
      is_salaried: true,
    });
    assert.strictEqual(taxRes.status, 200);
    assert.ok(['NEW', 'OLD'].includes(taxRes.json.data.recommendedRegime));

    const fireRes = await apiCall('GET', '/planning/fire');
    assert.strictEqual(fireRes.status, 200);
    assert.ok(fireRes.json.data.conservativeFireTargetPaise > 0);

    const simRes = await apiCall('POST', '/planning/simulate', {
      delta_monthly_expense_paise: -500000,
      delta_monthly_sip_paise: 500000,
    });
    assert.strictEqual(simRes.status, 200);
    assert.strictEqual(simRes.json.data.mutatedDatabase, false);

    const eduRes = await apiCall('GET', '/planning/education');
    assert.strictEqual(eduRes.status, 200);
    assert.ok(eduRes.json.data.length >= 4);

    // Cleanup delete tests
    assert.strictEqual((await apiCall('DELETE', `/wealth/goals/${goalId}`)).status, 200);
    assert.strictEqual((await apiCall('DELETE', `/wealth/holdings/${holdingId}`)).status, 200);
  });
});
