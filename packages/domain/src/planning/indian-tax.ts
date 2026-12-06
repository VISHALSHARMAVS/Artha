export type AssessmentFiscalYear = 'FY_2025_26' | 'FY_2026_27';

export interface TaxComparisonInput {
  fiscalYear?: AssessmentFiscalYear;
  annualGrossIncomePaise: number;
  isSalaried?: boolean;
  deduction80CPaise: number;
  deduction80DPaise: number;
  nps80Ccd1bPaise: number;
  hraExemptionPaise: number;
  homeLoanInterest24bPaise: number;
}

export interface RegimeBreakdown {
  regime: 'NEW' | 'OLD';
  grossIncomePaise: number;
  standardDeductionPaise: number;
  otherDeductionsPaise: number;
  taxableIncomePaise: number;
  baseTaxPaise: number;
  rebate87APaise: number;
  cessPaise: number;
  totalTaxPaise: number;
  effectiveTaxRatePercent: number;
}

export interface TaxComparisonResult {
  fiscalYear: AssessmentFiscalYear;
  newRegime: RegimeBreakdown;
  oldRegime: RegimeBreakdown;
  recommendedRegime: 'NEW' | 'OLD';
  taxSavingsPaise: number;
  unused80CHeadroomPaise: number;
  unusedNpsHeadroomPaise: number;
}

function computeProgressiveSlabs(
  taxableInr: number,
  slabs: Array<{ upto: number; rate: number }>
): number {
  let prev = 0;
  let tax = 0;
  for (const s of slabs) {
    if (taxableInr <= prev) break;
    const slice = Math.min(taxableInr, s.upto) - prev;
    if (slice > 0) tax += slice * s.rate;
    prev = s.upto;
  }
  return Math.round(tax);
}

export class IndianTaxCalculator {
  static compareRegimes(input: TaxComparisonInput): TaxComparisonResult {
    const fiscalYear: AssessmentFiscalYear = input.fiscalYear || 'FY_2025_26';
    const grossInr = Math.max(0, input.annualGrossIncomePaise) / 100;
    const isSalaried = input.isSalaried !== false;

    // NEW REGIME (FY 2025-26 / Union Budget 2025 slabs)
    const newStdDedInr = isSalaried ? Math.min(grossInr, 75000) : 0;
    const newTaxableInr = Math.max(0, grossInr - newStdDedInr);
    let newBaseTaxInr = computeProgressiveSlabs(newTaxableInr, [
      { upto: 400000, rate: 0 },
      { upto: 800000, rate: 0.05 },
      { upto: 1200000, rate: 0.1 },
      { upto: 1600000, rate: 0.15 },
      { upto: 2000000, rate: 0.2 },
      { upto: 2400000, rate: 0.25 },
      { upto: Number.POSITIVE_INFINITY, rate: 0.3 },
    ]);

    let newRebateInr = 0;
    if (newTaxableInr <= 1200000) {
      newRebateInr = newBaseTaxInr;
      newBaseTaxInr = 0;
    } else if (newBaseTaxInr > newTaxableInr - 1200000) {
      // Marginal relief just above ₹12L
      const excess = newTaxableInr - 1200000;
      newRebateInr = newBaseTaxInr - excess;
      newBaseTaxInr = excess;
    }

    const newCessInr = Math.round(newBaseTaxInr * 0.04);
    const newTotalInr = newBaseTaxInr + newCessInr;

    // OLD REGIME
    const oldStdDedInr = isSalaried ? Math.min(grossInr, 50000) : 0;
    const cap80C = Math.min(150000, Math.max(0, input.deduction80CPaise) / 100);
    const cap80D = Math.min(75000, Math.max(0, input.deduction80DPaise) / 100);
    const capNps = Math.min(50000, Math.max(0, input.nps80Ccd1bPaise) / 100);
    const capHra = Math.max(0, input.hraExemptionPaise) / 100;
    const cap24b = Math.min(200000, Math.max(0, input.homeLoanInterest24bPaise) / 100);
    const oldOtherDedInr = cap80C + cap80D + capNps + capHra + cap24b;

    const oldTaxableInr = Math.max(0, grossInr - oldStdDedInr - oldOtherDedInr);
    let oldBaseTaxInr = computeProgressiveSlabs(oldTaxableInr, [
      { upto: 250000, rate: 0 },
      { upto: 500000, rate: 0.05 },
      { upto: 1000000, rate: 0.2 },
      { upto: Number.POSITIVE_INFINITY, rate: 0.3 },
    ]);

    let oldRebateInr = 0;
    if (oldTaxableInr <= 500000) {
      oldRebateInr = Math.min(oldBaseTaxInr, 12500);
      oldBaseTaxInr = Math.max(0, oldBaseTaxInr - oldRebateInr);
    }

    const oldCessInr = Math.round(oldBaseTaxInr * 0.04);
    const oldTotalInr = oldBaseTaxInr + oldCessInr;

    const newRegime: RegimeBreakdown = {
      regime: 'NEW',
      grossIncomePaise: Math.round(grossInr * 100),
      standardDeductionPaise: Math.round(newStdDedInr * 100),
      otherDeductionsPaise: 0,
      taxableIncomePaise: Math.round(newTaxableInr * 100),
      baseTaxPaise: Math.round(newBaseTaxInr * 100),
      rebate87APaise: Math.round(newRebateInr * 100),
      cessPaise: Math.round(newCessInr * 100),
      totalTaxPaise: Math.round(newTotalInr * 100),
      effectiveTaxRatePercent: grossInr > 0 ? Math.round((newTotalInr / grossInr) * 1000) / 10 : 0,
    };

    const oldRegime: RegimeBreakdown = {
      regime: 'OLD',
      grossIncomePaise: Math.round(grossInr * 100),
      standardDeductionPaise: Math.round(oldStdDedInr * 100),
      otherDeductionsPaise: Math.round(oldOtherDedInr * 100),
      taxableIncomePaise: Math.round(oldTaxableInr * 100),
      baseTaxPaise: Math.round(oldBaseTaxInr * 100),
      rebate87APaise: Math.round(oldRebateInr * 100),
      cessPaise: Math.round(oldCessInr * 100),
      totalTaxPaise: Math.round(oldTotalInr * 100),
      effectiveTaxRatePercent: grossInr > 0 ? Math.round((oldTotalInr / grossInr) * 1000) / 10 : 0,
    };

    const recommendedRegime = newRegime.totalTaxPaise <= oldRegime.totalTaxPaise ? 'NEW' : 'OLD';
    const taxSavingsPaise = Math.abs(oldRegime.totalTaxPaise - newRegime.totalTaxPaise);

    return {
      fiscalYear,
      newRegime,
      oldRegime,
      recommendedRegime,
      taxSavingsPaise,
      unused80CHeadroomPaise: Math.round(Math.max(0, 150000 - cap80C) * 100),
      unusedNpsHeadroomPaise: Math.round(Math.max(0, 50000 - capNps) * 100),
    };
  }
}
