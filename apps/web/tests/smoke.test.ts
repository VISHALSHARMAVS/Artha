import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatPaise } from '../src/lib/api.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webSrc = path.resolve(__dirname, '../src');

describe('Frontend Smoke Tests — Modified Phase 1B/1C Workflows', () => {
  test('formatPaise formats Indian Rupees deterministically without float drift', () => {
    assert.strictEqual(formatPaise(10000000, { includeDecimals: false }), '₹1,00,000');
    assert.strictEqual(formatPaise(-4250000, { includeDecimals: false }), '-₹42,500');
    assert.strictEqual(formatPaise(0, { includeDecimals: false }), '₹0');
  });

  test('LoansView exposes historical loan inputs (startDate, firstEmiDate, outstandingPaise, remainingMonths)', () => {
    const loansViewSrc = fs.readFileSync(path.join(webSrc, 'features/LoansView.tsx'), 'utf8');
    assert.ok(loansViewSrc.includes('Loan Start Date'));
    assert.ok(loansViewSrc.includes('First EMI Date (Optional)'));
    assert.ok(loansViewSrc.includes('Current Outstanding (Optional)'));
    assert.ok(loansViewSrc.includes('Remaining Months (Optional)'));
  });

  test('OnboardingModal exposes essential living expenses, existing emergency reserve, and monthly savings inputs', () => {
    const onboardingSrc = fs.readFileSync(path.join(webSrc, 'components/OnboardingModal.tsx'), 'utf8');
    assert.ok(onboardingSrc.includes('Essential Living Expenses (Monthly)'));
    assert.ok(onboardingSrc.includes('Existing Emergency Cash Reserve'));
    assert.ok(onboardingSrc.includes('Monthly Savings / SIP Goal'));
    assert.ok(onboardingSrc.includes('Emergency Fund Target (Multi-Month)'));
  });

  test('DashboardView surfaces profile review prompt when essential living expenses are missing', () => {
    const dashSrc = fs.readFileSync(path.join(webSrc, 'features/DashboardView.tsx'), 'utf8');
    assert.ok(dashSrc.includes('needs_profile_review'));
    assert.ok(dashSrc.includes('Review Financial Setup'));
  });
});
