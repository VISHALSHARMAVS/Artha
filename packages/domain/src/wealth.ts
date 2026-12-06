export type WealthAssetClass =
  | 'SAVINGS'
  | 'FD'
  | 'RD'
  | 'MUTUAL_FUND'
  | 'EQUITY'
  | 'ETF'
  | 'EPF'
  | 'PPF'
  | 'NPS'
  | 'GOLD'
  | 'REAL_ESTATE'
  | 'OTHER';

export interface XirrCashflow {
  date: string; // YYYY-MM-DD
  amountPaise: number; // Negative for outflow (investment), positive for inflow (redemption/current value)
}

export interface HoldingSummaryInput {
  id: string;
  assetClass: WealthAssetClass;
  accountId?: string | null;
  investedPaise: number;
  currentValuePaise: number;
  isEmergencyReserve?: boolean;
}

export interface GoalProjectionInput {
  targetAmountPaise: number;
  currentAllocatedPaise: number;
  monthlySipPaise: number;
  monthsRemaining: number;
  expectedAnnualReturnPct: number;
}

export interface GoalProjectionResult {
  projectedCorpusPaise: number;
  shortfallPaise: number;
  surplusPaise: number;
  requiredMonthlySipPaise: number;
  progressPercent: number;
  status: 'ON_TRACK' | 'AT_RISK' | 'ACHIEVED';
}

export class WealthCalculator {
  /**
   * Computes annualized XIRR using Newton-Raphson with bounded bisection fallback.
   * Returns percentage (e.g. 12.45 for 12.45% p.a.), or null if cashflows are insufficient/one-sided.
   */
  static calculateXIRR(cashflows: XirrCashflow[]): number | null {
    if (cashflows.length < 2) return null;

    let hasPositive = false;
    let hasNegative = false;
    for (const cf of cashflows) {
      if (cf.amountPaise > 0) hasPositive = true;
      if (cf.amountPaise < 0) hasNegative = true;
    }
    if (!hasPositive || !hasNegative) return null;

    const sorted = [...cashflows].sort((a, b) => a.date.localeCompare(b.date));
    const t0 = Date.parse(`${sorted[0].date}T00:00:00Z`);
    if (Number.isNaN(t0)) return null;

    const points = sorted.map((cf) => ({
      years: (Date.parse(`${cf.date}T00:00:00Z`) - t0) / (365.25 * 24 * 60 * 60 * 1000),
      amount: cf.amountPaise,
    }));

    const spanYears = points[points.length - 1].years;
    if (spanYears <= 0) return null;

    const npv = (rate: number): number => {
      const base = 1 + rate;
      if (base <= 0) return Number.NaN;
      let sum = 0;
      for (const p of points) {
        sum += p.amount / Math.pow(base, p.years);
      }
      return sum;
    };

    const dNpv = (rate: number): number => {
      const base = 1 + rate;
      if (base <= 0) return Number.NaN;
      let sum = 0;
      for (const p of points) {
        if (p.years === 0) continue;
        sum -= (p.years * p.amount) / Math.pow(base, p.years + 1);
      }
      return sum;
    };

    // Newton-Raphson pass
    let rate = 0.12;
    for (let iter = 0; iter < 40; iter++) {
      const f = npv(rate);
      const df = dNpv(rate);
      if (!Number.isFinite(f) || !Number.isFinite(df) || Math.abs(df) < 1e-10) break;
      const next = rate - f / df;
      if (next <= -0.99 || next > 10) break;
      if (Math.abs(next - rate) < 1e-7) {
        return Math.round(next * 10000) / 100;
      }
      rate = next;
    }

    // Bisection fallback on [-0.95, 5.0]
    let low = -0.95;
    let high = 5.0;
    let fLow = npv(low);
    const fHigh = npv(high);
    if (!Number.isFinite(fLow) || !Number.isFinite(fHigh) || fLow * fHigh > 0) {
      return null;
    }

    for (let iter = 0; iter < 80; iter++) {
      const mid = (low + high) / 2;
      const fMid = npv(mid);
      if (!Number.isFinite(fMid)) return null;
      if (Math.abs(fMid) < 1e-4 || (high - low) < 1e-7) {
        return Math.round(mid * 10000) / 100;
      }
      if (fLow * fMid <= 0) {
        high = mid;
      } else {
        low = mid;
        fLow = fMid;
      }
    }

    return Math.round(((low + high) / 2) * 10000) / 100;
  }

  static calculateAssetAllocation(
    holdings: HoldingSummaryInput[],
    liquidCashAccountsPaise: number
  ): {
    totalWealthPaise: number;
    buckets: Array<{ category: string; amountPaise: number; percent: number }>;
  } {
    let equityPaise = 0;
    let debtPaise = 0;
    let goldPaise = 0;
    let realEstatePaise = 0;
    let cashPaise = Math.max(0, liquidCashAccountsPaise);
    let otherPaise = 0;

    for (const h of holdings) {
      const val = Math.max(0, h.currentValuePaise);
      switch (h.assetClass) {
        case 'EQUITY':
        case 'MUTUAL_FUND':
        case 'ETF':
          equityPaise += val;
          break;
        case 'FD':
        case 'RD':
        case 'EPF':
        case 'PPF':
        case 'NPS':
          debtPaise += val;
          break;
        case 'GOLD':
          goldPaise += val;
          break;
        case 'REAL_ESTATE':
          realEstatePaise += val;
          break;
        case 'SAVINGS':
          cashPaise += val;
          break;
        default:
          otherPaise += val;
          break;
      }
    }

    const totalWealthPaise = equityPaise + debtPaise + goldPaise + realEstatePaise + cashPaise + otherPaise;
    const rawBuckets = [
      { category: 'Equity & Mutual Funds', amountPaise: equityPaise },
      { category: 'Fixed Income & Retirement', amountPaise: debtPaise },
      { category: 'Cash & Liquid', amountPaise: cashPaise },
      { category: 'Gold', amountPaise: goldPaise },
      { category: 'Real Estate', amountPaise: realEstatePaise },
      { category: 'Other Assets', amountPaise: otherPaise },
    ].filter((b) => b.amountPaise > 0);

    return {
      totalWealthPaise,
      buckets: rawBuckets.map((b) => ({
        ...b,
        percent: totalWealthPaise > 0 ? Math.round((b.amountPaise / totalWealthPaise) * 1000) / 10 : 0,
      })),
    };
  }

  /**
   * Projects goal corpus and computes required monthly SIP using future value of annuity.
   */
  static calculateGoalProjection(input: GoalProjectionInput): GoalProjectionResult {
    const target = Math.max(0, input.targetAmountPaise);
    const current = Math.max(0, input.currentAllocatedPaise);
    const sip = Math.max(0, input.monthlySipPaise);
    const months = Math.max(0, input.monthsRemaining);
    const monthlyRate = Math.max(0, input.expectedAnnualReturnPct) / (12 * 100);

    const progressPercent = target > 0 ? Math.min(100, Math.round((current / target) * 1000) / 10) : 100;

    if (current >= target) {
      return {
        projectedCorpusPaise: current,
        shortfallPaise: 0,
        surplusPaise: current - target,
        requiredMonthlySipPaise: 0,
        progressPercent: 100,
        status: 'ACHIEVED',
      };
    }

    if (months === 0) {
      return {
        projectedCorpusPaise: current,
        shortfallPaise: target - current,
        surplusPaise: 0,
        requiredMonthlySipPaise: target - current,
        progressPercent,
        status: 'AT_RISK',
      };
    }

    let fvCurrent: number;
    let sipFactor: number;
    if (monthlyRate === 0) {
      fvCurrent = current;
      sipFactor = months;
    } else {
      const growth = Math.pow(1 + monthlyRate, months);
      fvCurrent = current * growth;
      sipFactor = ((growth - 1) / monthlyRate) * (1 + monthlyRate);
    }

    const projectedCorpusPaise = Math.round(fvCurrent + sip * sipFactor);
    const shortfallPaise = Math.max(0, target - projectedCorpusPaise);
    const surplusPaise = Math.max(0, projectedCorpusPaise - target);

    const remainingTargetAtEnd = Math.max(0, target - fvCurrent);
    const requiredMonthlySipPaise = remainingTargetAtEnd > 0
      ? Math.ceil(remainingTargetAtEnd / Math.max(1, sipFactor))
      : 0;

    return {
      projectedCorpusPaise,
      shortfallPaise,
      surplusPaise,
      requiredMonthlySipPaise,
      progressPercent,
      status: projectedCorpusPaise >= target ? 'ON_TRACK' : 'AT_RISK',
    };
  }

  /**
   * Anti-duplication net worth calculation:
   * Investment accounts that already have linked asset_holdings are NOT counted twice.
   */
  static computeNetWorth(input: {
    accounts: Array<{ id: string; accountType: string; balancePaise: number }>;
    holdings: HoldingSummaryInput[];
    loansOutstandingPaise: number;
  }): {
    liquidAssetsPaise: number;
    investmentAssetsPaise: number;
    unlinkedInvestmentAccountsPaise: number;
    totalAssetsPaise: number;
    totalLiabilitiesPaise: number;
    netWorthPaise: number;
  } {
    const linkedAccountIds = new Set(
      input.holdings.map((h) => h.accountId).filter((id): id is string => Boolean(id))
    );

    let liquidAssetsPaise = 0;
    let unlinkedInvestmentAccountsPaise = 0;
    let creditCardDebtPaise = 0;

    for (const acc of input.accounts) {
      if (acc.accountType === 'CREDIT_CARD') {
        if (acc.balancePaise < 0) creditCardDebtPaise += Math.abs(acc.balancePaise);
      } else if (acc.accountType === 'LOAN') {
        // Loan liabilities come from LoanRepository to prevent double-counting
      } else if (acc.accountType === 'INVESTMENT') {
        if (!linkedAccountIds.has(acc.id)) {
          unlinkedInvestmentAccountsPaise += Math.max(0, acc.balancePaise);
        }
      } else {
        liquidAssetsPaise += Math.max(0, acc.balancePaise);
      }
    }

    const investmentAssetsPaise = input.holdings.reduce((sum, h) => sum + Math.max(0, h.currentValuePaise), 0);
    const totalAssetsPaise = liquidAssetsPaise + investmentAssetsPaise + unlinkedInvestmentAccountsPaise;
    const totalLiabilitiesPaise = Math.max(0, input.loansOutstandingPaise) + creditCardDebtPaise;

    return {
      liquidAssetsPaise,
      investmentAssetsPaise,
      unlinkedInvestmentAccountsPaise,
      totalAssetsPaise,
      totalLiabilitiesPaise,
      netWorthPaise: totalAssetsPaise - totalLiabilitiesPaise,
    };
  }
}
