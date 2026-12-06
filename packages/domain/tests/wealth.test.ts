import { describe, test } from 'node:test';
import assert from 'node:assert';
import { WealthCalculator } from '../src/wealth.js';

describe('Phase 4 — Wealth Domain Math (XIRR, Asset Allocation, Goal SIP, Anti-Duplication)', () => {
  test('calculates accurate annualized XIRR for multi-date cashflows and returns null for one-sided flows', () => {
    // ₹1,00,000 invested on 2025-01-01, worth ₹1,12,000 on 2026-01-01 => ~12% XIRR
    const xirr = WealthCalculator.calculateXIRR([
      { date: '2025-01-01', amountPaise: -10000000 },
      { date: '2026-01-01', amountPaise: 11200000 },
    ]);
    assert.ok(xirr !== null);
    assert.ok(Math.abs(xirr - 12) < 0.1, `Expected ~12%, got ${xirr}`);

    // One-sided cashflows must return null safely (never NaN or Infinity)
    assert.strictEqual(WealthCalculator.calculateXIRR([{ date: '2025-01-01', amountPaise: -100000 }]), null);
    assert.strictEqual(WealthCalculator.calculateXIRR([{ date: '2025-01-01', amountPaise: 100000 }, { date: '2026-01-01', amountPaise: 120000 }]), null);
  });

  test('computes asset allocation percentages summing to 100%', () => {
    const alloc = WealthCalculator.calculateAssetAllocation(
      [
        { id: '1', assetClass: 'MUTUAL_FUND', investedPaise: 400000, currentValuePaise: 500000 },
        { id: '2', assetClass: 'PPF', investedPaise: 250000, currentValuePaise: 300000 },
      ],
      200000
    );
    assert.strictEqual(alloc.totalWealthPaise, 1000000);
    assert.strictEqual(alloc.buckets.length, 3);
    const totalPct = alloc.buckets.reduce((s, b) => s + b.percent, 0);
    assert.strictEqual(Math.round(totalPct), 100);
  });

  test('projects goal corpus and required SIP accurately', () => {
    const res = WealthCalculator.calculateGoalProjection({
      targetAmountPaise: 10000000, // ₹1L
      currentAllocatedPaise: 2000000, // ₹20k
      monthlySipPaise: 100000, // ₹1k/mo
      monthsRemaining: 60,
      expectedAnnualReturnPct: 12,
    });
    assert.ok(res.projectedCorpusPaise > 10000000);
    assert.strictEqual(res.status, 'ON_TRACK');
    assert.strictEqual(res.shortfallPaise, 0);
  });

  test('computeNetWorth avoids double-counting linked INVESTMENT accounts', () => {
    const nw = WealthCalculator.computeNetWorth({
      accounts: [
        { id: 'acc_sav', accountType: 'SAVINGS', balancePaise: 5000000 },
        { id: 'acc_inv', accountType: 'INVESTMENT', balancePaise: 10000000 },
        { id: 'acc_cc', accountType: 'CREDIT_CARD', balancePaise: -1000000 },
      ],
      holdings: [
        { id: 'h1', assetClass: 'MUTUAL_FUND', accountId: 'acc_inv', investedPaise: 8000000, currentValuePaise: 10000000 },
      ],
      loansOutstandingPaise: 2000000,
    });
    assert.strictEqual(nw.unlinkedInvestmentAccountsPaise, 0);
    assert.strictEqual(nw.totalAssetsPaise, 15000000);
    assert.strictEqual(nw.totalLiabilitiesPaise, 3000000);
    assert.strictEqual(nw.netWorthPaise, 12000000);
  });
});
