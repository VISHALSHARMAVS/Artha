import { test, describe, before } from 'node:test';
import assert from 'node:assert';
import { DatabaseService } from '../src/database/db.js';
import { runMigrations } from '../src/database/migrations.js';
import { seedSystemCategories } from '../src/database/seed.js';
import { AuthService } from '../src/services/auth.service.js';
import { AccountService } from '../src/services/account.service.js';
import { WealthService } from '../src/services/wealth.service.js';

describe('Phase 4 — Wealth Foundation Integration Tests', () => {
  let userId = '';
  let invAccountId = '';

  before(async () => {
    DatabaseService.resetForTesting();
    await runMigrations();
    await seedSystemCategories();

    const reg = await AuthService.register({
      email: `p4_${Date.now()}@test.com`,
      password: 'StrongPassword@123',
      full_name: 'Phase4 Wealth User',
    });
    userId = reg.user.id;
    const invAcc = await AccountService.createAccount({
      name: 'Zerodha Coin',
      account_type: 'INVESTMENT',
      initial_balance_paise: 10000000,
    }, userId);
    invAccountId = invAcc.id;
  });

  test('profile, income sources, holdings with SIP XIRR, anti-duplication net worth, snapshot & goals', async () => {
    const prof = await WealthService.upsertProfile(userId, {
      age: 32,
      retirement_age: 55,
      risk_appetite: 'AGGRESSIVE',
      dependents_count: 1,
      tax_regime: 'NEW',
      annual_gross_income_paise: 240000000,
      health_insurance_cover_paise: 100000000,
      term_life_cover_paise: 1000000000,
      annual_80c_paise: 15000000,
      annual_80d_paise: 2500000,
      annual_nps_80ccd1b_paise: 5000000,
      hra_exemption_paise: 0,
      home_loan_interest_24b_paise: 0,
    });
    assert.strictEqual(prof.age, 32);

    const inc = await WealthService.addIncomeSource(userId, {
      source_name: 'Consulting',
      income_type: 'FREELANCE',
      monthly_amount_paise: 3000000,
      is_stable: false,
    });
    assert.ok(inc.id);

    const holding = await WealthService.createHolding(userId, {
      account_id: invAccountId,
      name: 'Nifty 50 Direct',
      asset_class: 'MUTUAL_FUND',
      sub_type: 'Large Cap',
      institution_or_folio: 'Folio-123',
      invested_paise: 10000000,
      current_value_paise: 11200000,
      units: 100,
      expected_annual_return_pct: 12,
      is_emergency_reserve: false,
      purchase_date: '2025-01-01',
    });
    assert.ok(holding.id);

    const portfolio = await WealthService.getHoldingsPortfolio(userId);
    assert.strictEqual(portfolio.holdings.length, 1);
    assert.ok(portfolio.holdings[0].xirr_percent !== null);

    // Anti-duplication: linked INVESTMENT account balance (₹1L) must NOT be counted twice!
    const nw = await WealthService.getNetWorth(userId);
    assert.strictEqual(nw.current.unlinkedInvestmentAccountsPaise, 0);
    assert.strictEqual(nw.current.investmentAssetsPaise, 11200000);

    const snap = await WealthService.captureNetWorthSnapshot(userId);
    assert.strictEqual(snap.net_worth_paise, nw.current.netWorthPaise);

    const goal = await WealthService.createGoal(userId, {
      title: 'Retirement Corpus',
      category: 'RETIREMENT',
      target_amount_paise: 500000000,
      current_allocated_paise: 11200000,
      monthly_sip_paise: 5000000,
      target_date: '2045-01-01',
      priority: 'ESSENTIAL',
      expected_return_pct: 12,
    });
    assert.ok(goal.id);
    const goals = await WealthService.listGoals(userId);
    assert.strictEqual(goals.length, 1);
    assert.ok(goals[0].projection.projectedCorpusPaise > 0);
  });
});
