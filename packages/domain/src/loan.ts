import { DateIST } from './date-ist.js';

export interface AmortizationScheduleRow {
  month: number;
  paymentPaise: number;
  principalPaise: number;
  interestPaise: number;
  remainingPrincipalPaise: number;
}

export interface HistoricalLoanInput {
  originalPrincipalPaise: number;
  annualInterestRatePercent: number;
  tenureMonths: number;
  firstEmiDate: string; // YYYY-MM-DD
  asOfDate?: string; // YYYY-MM-DD
  actualEmiPaise?: number;
}

export interface HistoricalLoanState {
  emiPaise: number;
  elapsedMonths: number;
  remainingMonths: number;
  estimatedOutstandingPaise: number;
  estimatedPrincipalPaidPaise: number;
  estimatedInterestPaidPaise: number;
  negativeAmortization: boolean;
}

export interface LoanCalculationInput {
  principalPaise: number;
  annualInterestRatePercent: number; // e.g. 8.5 for 8.5% p.a.
  tenureMonths: number;
}

export interface LoanCalculationOutput {
  monthlyEmiPaise: number;
  totalInterestPaise: number;
  totalAmountPayablePaise: number;
  amortizationSchedule: AmortizationScheduleRow[];
}

export class LoanCalculator {
  /**
   * Computes monthly EMI in paise using standard reducing-balance formula.
   */
  static calculateEMI(input: LoanCalculationInput): number {
    const P = input.principalPaise;
    const n = input.tenureMonths;
    const annualRate = input.annualInterestRatePercent;

    if (P <= 0 || n <= 0) return 0;
    if (annualRate <= 0) {
      return Math.round(P / n);
    }

    const r = annualRate / (12 * 100);
    const emi = (P * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
    return Math.round(emi);
  }

  /**
   * Generates a complete deterministic amortization schedule.
   */
  static generateSchedule(input: LoanCalculationInput): LoanCalculationOutput {
    const emiPaise = this.calculateEMI(input);
    const schedule: AmortizationScheduleRow[] = [];

    let currentBalance = input.principalPaise;
    const monthlyRate = input.annualInterestRatePercent / (12 * 100);
    let totalInterest = 0;

    for (let month = 1; month <= input.tenureMonths; month++) {
      if (currentBalance <= 0) {
        break;
      }

      const interestPaise = Math.round(currentBalance * monthlyRate);
      let principalPaise = emiPaise - interestPaise;

      // Adjust last month if remaining principal is smaller than calculated principal
      if (month === input.tenureMonths || principalPaise > currentBalance) {
        principalPaise = currentBalance;
      }

      currentBalance = Math.max(0, currentBalance - principalPaise);
      totalInterest += interestPaise;

      schedule.push({
        month,
        paymentPaise: principalPaise + interestPaise,
        principalPaise,
        interestPaise,
        remainingPrincipalPaise: currentBalance,
      });
    }

    return {
      monthlyEmiPaise: emiPaise,
      totalInterestPaise: totalInterest,
      totalAmountPayablePaise: input.principalPaise + totalInterest,
      amortizationSchedule: schedule,
    };
  }

  /**
   * Computes the exact calendar Debt Freedom Date (Dave Ramsey - The Total Money Makeover).
   */
  static calculateDebtFreedomDate(startDate: string | Date, remainingTenureMonths: number): {
    debtFreeDate: string; // 'YYYY-MM-DD'
    monthsRemaining: number;
    yearsRemaining: number;
    formatted: string;
  } {
    const start = new Date(startDate);
    const freedomDate = new Date(start.getFullYear(), start.getMonth() + remainingTenureMonths, start.getDate());
    const debtFreeDate = freedomDate.toISOString().slice(0, 10);
    const yearsRemaining = Number((remainingTenureMonths / 12).toFixed(1));

    const options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short' };
    const formatted = freedomDate.toLocaleDateString('en-IN', options);

    return {
      debtFreeDate,
      monthsRemaining: remainingTenureMonths,
      yearsRemaining,
      formatted,
    };
  }

  /**
   * Simulates Dave Ramsey's Extra Prepayment Accelerator.
   * Demonstrates how adding extra monthly prepayment directly shortens tenure and saves interest.
   */
  static simulatePrepayment(
    input: LoanCalculationInput,
    extraMonthlyPrepaymentPaise: number
  ): {
    originalTenureMonths: number;
    acceleratedTenureMonths: number;
    monthsSaved: number;
    originalTotalInterestPaise: number;
    acceleratedTotalInterestPaise: number;
    interestSavedPaise: number;
    newEmiPaise: number;
  } {
    const original = this.generateSchedule(input);
    if (extraMonthlyPrepaymentPaise <= 0) {
      return {
        originalTenureMonths: input.tenureMonths,
        acceleratedTenureMonths: input.tenureMonths,
        monthsSaved: 0,
        originalTotalInterestPaise: original.totalInterestPaise,
        acceleratedTotalInterestPaise: original.totalInterestPaise,
        interestSavedPaise: 0,
        newEmiPaise: original.monthlyEmiPaise,
      };
    }

    const monthlyRate = input.annualInterestRatePercent / (12 * 100);
    let currentBalance = input.principalPaise;
    let acceleratedMonths = 0;
    let acceleratedInterest = 0;
    const totalMonthlyPayment = original.monthlyEmiPaise + extraMonthlyPrepaymentPaise;

    while (currentBalance > 0 && acceleratedMonths < input.tenureMonths * 2) {
      acceleratedMonths++;
      const interest = Math.round(currentBalance * monthlyRate);
      let principal = totalMonthlyPayment - interest;
      if (principal > currentBalance) {
        principal = currentBalance;
      }
      currentBalance = Math.max(0, currentBalance - principal);
      acceleratedInterest += interest;
      if (currentBalance === 0) break;
    }

    const monthsSaved = Math.max(0, input.tenureMonths - acceleratedMonths);
    const interestSavedPaise = Math.max(0, original.totalInterestPaise - acceleratedInterest);

    return {
      originalTenureMonths: input.tenureMonths,
      acceleratedTenureMonths: acceleratedMonths,
      monthsSaved,
      originalTotalInterestPaise: original.totalInterestPaise,
      acceleratedTotalInterestPaise: acceleratedInterest,
      interestSavedPaise,
      newEmiPaise: totalMonthlyPayment,
    };
  }

  /**
   * Deterministically computes elapsed EMIs and estimated outstanding principal
   * from `firstEmiDate` up to `asOfDate` (respecting month-end dates and 0% interest).
   */
  static calculateHistoricalState(input: HistoricalLoanInput): HistoricalLoanState {
    const emiPaise =
      input.actualEmiPaise && input.actualEmiPaise > 0
        ? input.actualEmiPaise
        : this.calculateEMI({
            principalPaise: input.originalPrincipalPaise,
            annualInterestRatePercent: input.annualInterestRatePercent,
            tenureMonths: input.tenureMonths,
          });

    const asOf = input.asOfDate || DateIST.toDateString();
    const elapsedMonths = DateIST.countElapsedMonthlyOccurrences(
      input.firstEmiDate,
      asOf,
      input.tenureMonths
    );

    const monthlyRate = input.annualInterestRatePercent / (12 * 100);
    let balance = Math.max(0, input.originalPrincipalPaise);
    let principalPaid = 0;
    let interestPaid = 0;
    let negativeAmortization = false;

    for (let m = 1; m <= elapsedMonths; m++) {
      if (balance <= 0) break;
      const interest = input.annualInterestRatePercent <= 0 ? 0 : Math.round(balance * monthlyRate);
      if (emiPaise < interest) {
        negativeAmortization = true;
        const shortfall = interest - emiPaise;
        balance += shortfall;
        interestPaid += emiPaise;
        continue;
      }
      let principal = emiPaise - interest;
      if (m === input.tenureMonths || principal > balance) {
        principal = balance;
      }
      balance = Math.max(0, balance - principal);
      principalPaid += principal;
      interestPaid += interest;
    }

    const remainingMonths = balance === 0 ? 0 : Math.max(0, input.tenureMonths - elapsedMonths);

    return {
      emiPaise,
      elapsedMonths,
      remainingMonths,
      estimatedOutstandingPaise: balance,
      estimatedPrincipalPaidPaise: principalPaid,
      estimatedInterestPaidPaise: interestPaid,
      negativeAmortization,
    };
  }

  /**
   * Simulates a lump-sum prepayment with either TENURE_REDUCTION (keep EMI, shorten tenure)
   * or EMI_REDUCTION (keep tenure, lower EMI).
   */
  static simulateLumpSumPrepayment(
    input: LoanCalculationInput,
    lumpSumPaise: number,
    mode: 'TENURE_REDUCTION' | 'EMI_REDUCTION' = 'TENURE_REDUCTION'
  ): {
    originalTenureMonths: number;
    newTenureMonths: number;
    monthsSaved: number;
    originalEmiPaise: number;
    newEmiPaise: number;
    originalTotalInterestPaise: number;
    newTotalInterestPaise: number;
    interestSavedPaise: number;
    newPrincipalPaise: number;
  } {
    const original = this.generateSchedule(input);
    const appliedLumpSum = Math.min(input.principalPaise, Math.max(0, lumpSumPaise));
    const newPrincipal = Math.max(0, input.principalPaise - appliedLumpSum);

    if (newPrincipal === 0) {
      return {
        originalTenureMonths: input.tenureMonths,
        newTenureMonths: 0,
        monthsSaved: input.tenureMonths,
        originalEmiPaise: original.monthlyEmiPaise,
        newEmiPaise: 0,
        originalTotalInterestPaise: original.totalInterestPaise,
        newTotalInterestPaise: 0,
        interestSavedPaise: original.totalInterestPaise,
        newPrincipalPaise: 0,
      };
    }

    if (mode === 'EMI_REDUCTION') {
      const reduced = this.generateSchedule({
        principalPaise: newPrincipal,
        annualInterestRatePercent: input.annualInterestRatePercent,
        tenureMonths: input.tenureMonths,
      });
      return {
        originalTenureMonths: input.tenureMonths,
        newTenureMonths: input.tenureMonths,
        monthsSaved: 0,
        originalEmiPaise: original.monthlyEmiPaise,
        newEmiPaise: reduced.monthlyEmiPaise,
        originalTotalInterestPaise: original.totalInterestPaise,
        newTotalInterestPaise: reduced.totalInterestPaise,
        interestSavedPaise: Math.max(0, original.totalInterestPaise - reduced.totalInterestPaise),
        newPrincipalPaise: newPrincipal,
      };
    }

    // TENURE_REDUCTION: keep original EMI, simulate remaining months
    const monthlyRate = input.annualInterestRatePercent / (12 * 100);
    let balance = newPrincipal;
    let months = 0;
    let newInterest = 0;
    while (balance > 0 && months < input.tenureMonths * 2) {
      months++;
      const interest = input.annualInterestRatePercent <= 0 ? 0 : Math.round(balance * monthlyRate);
      let principal = original.monthlyEmiPaise - interest;
      if (principal <= 0) break;
      if (principal > balance) principal = balance;
      balance = Math.max(0, balance - principal);
      newInterest += interest;
    }

    return {
      originalTenureMonths: input.tenureMonths,
      newTenureMonths: months,
      monthsSaved: Math.max(0, input.tenureMonths - months),
      originalEmiPaise: original.monthlyEmiPaise,
      newEmiPaise: original.monthlyEmiPaise,
      originalTotalInterestPaise: original.totalInterestPaise,
      newTotalInterestPaise: newInterest,
      interestSavedPaise: Math.max(0, original.totalInterestPaise - newInterest),
      newPrincipalPaise: newPrincipal,
    };
  }
}
