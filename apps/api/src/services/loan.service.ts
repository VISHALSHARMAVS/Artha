import crypto from 'node:crypto';
import { LoanRepository, LoanRecord, LoanPaymentRecord } from '../repositories/loan.repository.js';
import { ObligationRepository } from '../repositories/obligation.repository.js';
import { CategoryRepository } from '../repositories/category.repository.js';
import { TransactionRepository } from '../repositories/transaction.repository.js';
import { LoanCalculator, DateIST } from '@artha/domain';
import type { CreateLoanDTO, UpdateLoanDTO, RecordLoanPaymentDTO, ReconcileLoanDTO } from '@artha/domain';
import { transaction } from '../database/db.js';
import { AppError } from '../middleware/error-handler.js';

export class LoanService {
  static async getLoans(userId: string): Promise<LoanRecord[]> {
    return LoanRepository.listForUser(userId);
  }

  static async getLoanPayments(loanId: string, userId: string): Promise<LoanPaymentRecord[]> {
    const loan = await LoanRepository.findById(loanId, userId);
    if (!loan) {
      throw new AppError('Loan not found', 404, 'LOAN_NOT_FOUND');
    }
    return LoanRepository.listPayments(loanId, userId);
  }

  static async getAmortizationSchedule(loanId: string, userId: string) {
    const loan = await LoanRepository.findById(loanId, userId);
    if (!loan) {
      throw new AppError('Loan not found', 404, 'LOAN_NOT_FOUND');
    }

    // Generate future schedule from reconciled/current outstanding balance and remaining tenure
    const principal = loan.current_outstanding_paise > 0 ? loan.current_outstanding_paise : loan.original_principal_paise;
    const tenure = loan.remaining_months > 0 ? loan.remaining_months : loan.tenure_months;
    return LoanCalculator.generateSchedule({
      principalPaise: principal,
      annualInterestRatePercent: loan.annual_interest_rate,
      tenureMonths: tenure,
    });
  }

  static calculatePreview(principalPaise: number, rate: number, tenureMonths: number) {
    return LoanCalculator.generateSchedule({
      principalPaise,
      annualInterestRatePercent: rate,
      tenureMonths,
    });
  }

  static async createLoan(dto: CreateLoanDTO, userId: string): Promise<LoanRecord> {
    return transaction(async () => {
      const loanId = `loan_${crypto.randomUUID().slice(0, 8)}`;
      const todayIST = DateIST.toDateString();
      const firstEmiDate = dto.first_emi_date || DateIST.addMonthsClamped(dto.start_date, 1);

      const historical = LoanCalculator.calculateHistoricalState({
        originalPrincipalPaise: dto.original_principal_paise,
        annualInterestRatePercent: dto.annual_interest_rate,
        tenureMonths: dto.tenure_months,
        firstEmiDate,
        asOfDate: todayIST,
        actualEmiPaise: dto.emi_amount_paise,
      });

      const hasExplicitOutstanding = dto.current_outstanding_paise !== undefined;
      const currentOutstanding = hasExplicitOutstanding
        ? dto.current_outstanding_paise!
        : historical.estimatedOutstandingPaise;
      const remainingMonths = dto.remaining_months !== undefined
        ? dto.remaining_months
        : historical.remainingMonths;

      const balanceSource: 'ESTIMATED' | 'RECONCILED' = hasExplicitOutstanding ? 'RECONCILED' : 'ESTIMATED';

      const loan = await LoanRepository.create({
        id: loanId,
        user_id: userId,
        account_id: dto.account_id,
        loan_name: dto.loan_name,
        lender_name: dto.lender_name,
        original_principal_paise: dto.original_principal_paise,
        current_outstanding_paise: currentOutstanding,
        annual_interest_rate: dto.annual_interest_rate,
        tenure_months: dto.tenure_months,
        remaining_months: remainingMonths,
        emi_amount_paise: historical.emiPaise,
        start_date: dto.start_date,
        first_emi_date: firstEmiDate,
        reconciled_at: hasExplicitOutstanding ? todayIST : undefined,
        reconciled_balance_paise: hasExplicitOutstanding ? currentOutstanding : undefined,
        balance_source: balanceSource,
      });

      // Record estimated historical repayment summary if elapsed months > 0
      if (historical.elapsedMonths > 0 && !hasExplicitOutstanding && historical.estimatedPrincipalPaidPaise > 0) {
        await LoanRepository.recordPayment({
          id: `lp_est_${crypto.randomUUID().slice(0, 8)}`,
          loan_id: loanId,
          user_id: userId,
          payment_date: todayIST,
          amount_paise: historical.estimatedPrincipalPaidPaise + historical.estimatedInterestPaidPaise,
          principal_paise: historical.estimatedPrincipalPaidPaise,
          interest_paise: historical.estimatedInterestPaidPaise,
          payment_type: 'EMI',
          source: 'ESTIMATED',
          notes: `Estimated ${historical.elapsedMonths} historical EMI(s) since ${firstEmiDate}`,
        });
      }

      // Automatically register recurring obligation for the EMI payment if account_id is present & not already registered
      if (dto.account_id && currentOutstanding > 0 && remainingMonths > 0) {
        const emiTitle = `${dto.lender_name} - ${dto.loan_name} EMI`;
        const existingObligations = await ObligationRepository.listAll(userId);
        const alreadyExists = existingObligations.some(
          (o) => o.title.toLowerCase() === emiTitle.toLowerCase() && o.is_active === 1
        );

        if (!alreadyExists) {
          const obligationId = `obl_loan_${crypto.randomUUID().slice(0, 6)}`;
          const emiCategory = await CategoryRepository.findByName('Debt & EMI', userId);
          const emiAnchorDay = parseInt(firstEmiDate.split('-')[2], 10) || 5;
          const nextDueDate = DateIST.addMonthsClamped(firstEmiDate, historical.elapsedMonths, emiAnchorDay);

          await ObligationRepository.create({
            id: obligationId,
            user_id: userId,
            account_id: dto.account_id,
            category_id: emiCategory?.id,
            title: emiTitle,
            amount_paise: historical.emiPaise,
            frequency: 'MONTHLY',
            due_day_of_month: Math.min(31, emiAnchorDay),
            next_due_date: nextDueDate < todayIST ? DateIST.addMonthsClamped(nextDueDate, 1, emiAnchorDay) : nextDueDate,
            auto_deduct: true,
          });
        }
      }

      return loan;
    });
  }

  static async updateLoan(loanId: string, dto: UpdateLoanDTO, userId: string): Promise<LoanRecord> {
    return transaction(async () => {
      const existing = await LoanRepository.findById(loanId, userId);
      if (!existing) {
        throw new AppError('Loan not found', 404, 'LOAN_NOT_FOUND');
      }

      const nextRate = dto.annual_interest_rate ?? existing.annual_interest_rate;
      const nextOutstanding = dto.current_outstanding_paise ?? existing.current_outstanding_paise;
      const nextRemaining = dto.remaining_months ?? existing.remaining_months;
      const nextEmi = dto.emi_amount_paise ?? (
        dto.annual_interest_rate !== undefined || dto.remaining_months !== undefined
          ? LoanCalculator.calculateEMI({
              principalPaise: nextOutstanding,
              annualInterestRatePercent: nextRate,
              tenureMonths: Math.max(1, nextRemaining),
            })
          : existing.emi_amount_paise
      );

      const updated = await LoanRepository.update(loanId, userId, {
        ...dto,
        emi_amount_paise: nextEmi,
      });

      return updated!;
    });
  }

  static async reconcileLoan(loanId: string, userId: string, dto: ReconcileLoanDTO): Promise<LoanRecord> {
    return transaction(async () => {
      const existing = await LoanRepository.findById(loanId, userId);
      if (!existing) {
        throw new AppError('Loan not found', 404, 'LOAN_NOT_FOUND');
      }

      const updated = (await LoanRepository.update(loanId, userId, {
        current_outstanding_paise: dto.reconciled_balance_paise,
        reconciled_balance_paise: dto.reconciled_balance_paise,
        reconciled_at: dto.reconciled_at,
        remaining_months: dto.remaining_months ?? existing.remaining_months,
        balance_source: 'RECONCILED',
      }))!;

      await LoanRepository.recordPayment({
        id: `lp_rec_${crypto.randomUUID().slice(0, 8)}`,
        loan_id: loanId,
        user_id: userId,
        payment_date: dto.reconciled_at,
        amount_paise: dto.reconciled_balance_paise,
        principal_paise: 0,
        interest_paise: 0,
        payment_type: 'RECONCILIATION',
        source: 'VERIFIED',
        notes: dto.notes || `Bank statement balance reconciled to ₹${(dto.reconciled_balance_paise / 100).toFixed(2)}`,
      });

      return updated;
    });
  }

  static async recordPayment(loanId: string, userId: string, dto: RecordLoanPaymentDTO): Promise<{
    loan: LoanRecord;
    payment: LoanPaymentRecord;
  }> {
    return transaction(async () => {
      const existing = await LoanRepository.findById(loanId, userId);
      if (!existing) {
        throw new AppError('Loan not found', 404, 'LOAN_NOT_FOUND');
      }

      if (dto.payment_type === 'EMI' && (await LoanRepository.hasPaymentOnDate(loanId, userId, dto.payment_date, 'EMI'))) {
        throw new AppError('An EMI payment has already been recorded for this loan on this date.', 409, 'DUPLICATE_EMI_PAYMENT');
      }

      const monthlyRate = existing.annual_interest_rate / (12 * 100);
      let interestPaise = 0;
      let principalPaise = 0;

      if (dto.payment_type === 'EMI') {
        interestPaise = existing.annual_interest_rate <= 0 ? 0 : Math.round(existing.current_outstanding_paise * monthlyRate);
        principalPaise = Math.min(existing.current_outstanding_paise, Math.max(0, dto.amount_paise - interestPaise));
      } else if (dto.payment_type === 'PREPAYMENT') {
        interestPaise = 0;
        principalPaise = Math.min(existing.current_outstanding_paise, dto.amount_paise);
      }

      const newOutstanding = Math.max(0, existing.current_outstanding_paise - principalPaise);
      const newRemainingMonths =
        newOutstanding === 0
          ? 0
          : dto.payment_type === 'EMI'
            ? Math.max(0, existing.remaining_months - 1)
            : existing.remaining_months;

      let txId: string | null = null;
      const targetAccountId = dto.account_id || existing.account_id;
      if (targetAccountId && dto.payment_type !== 'MISSED' && dto.amount_paise > 0) {
        const emiCategory = await CategoryRepository.findByName('Debt & EMI', userId);
        const tx = await TransactionRepository.create({
          id: `tx_loan_${crypto.randomUUID().slice(0, 8)}`,
          user_id: userId,
          account_id: targetAccountId,
          category_id: emiCategory?.id,
          type: 'EXPENSE',
          amount_paise: dto.amount_paise,
          description: `${existing.lender_name} — ${existing.loan_name} (${dto.payment_type})`,
          notes: dto.notes || `Principal: ₹${(principalPaise / 100).toFixed(2)}, Interest: ₹${(interestPaise / 100).toFixed(2)}`,
          transaction_date: dto.payment_date,
        });
        txId = tx.id;
      }

      const updatedLoan = (await LoanRepository.update(loanId, userId, {
        current_outstanding_paise: newOutstanding,
        remaining_months: newRemainingMonths,
        balance_source: 'RECONCILED',
      }))!;

      const payment = await LoanRepository.recordPayment({
        id: `lp_${crypto.randomUUID().slice(0, 8)}`,
        loan_id: loanId,
        user_id: userId,
        transaction_id: txId,
        payment_date: dto.payment_date,
        amount_paise: dto.amount_paise,
        principal_paise: principalPaise,
        interest_paise: interestPaise,
        payment_type: dto.payment_type,
        source: 'VERIFIED',
        notes: dto.notes || '',
      });

      // Link EMI payment to matching recurring obligation and advance next_due_date atomically
      if (dto.payment_type === 'EMI') {
        const expectedTitle = `${existing.lender_name} - ${existing.loan_name} EMI`.toLowerCase();
        const obligations = await ObligationRepository.listAll(userId);
        const matchingObl = obligations.find(
          (o) => o.title.toLowerCase() === expectedTitle && o.is_active === 1
        );
        if (matchingObl) {
          const anchorDay = matchingObl.due_day_of_month || parseInt(matchingObl.next_due_date.split('-')[2], 10) || 5;
          const nextDue = DateIST.addMonthsClamped(matchingObl.next_due_date, 1, anchorDay);
          await ObligationRepository.markPaidAndAdvance(matchingObl.id, userId, dto.payment_date, nextDue);
        }
      }

      return { loan: updatedLoan, payment };
    });
  }

  /**
   * Debt Freedom Summary (Dave Ramsey):
   * Calculates total outstanding debt, total monthly EMI burden, and exact Debt Freedom Date.
   */
  static async getDebtFreedomSummary(userId: string) {
    const loans = await LoanRepository.listForUser(userId);
    const totalOutstandingPaise = loans.reduce((sum, l) => sum + l.current_outstanding_paise, 0);
    const totalMonthlyEmiPaise = loans.reduce((sum, l) => sum + l.emi_amount_paise, 0);

    if (loans.length === 0 || totalOutstandingPaise === 0) {
      return {
        isDebtFree: true,
        totalOutstandingPaise: 0,
        totalMonthlyEmiPaise: 0,
        longestRemainingMonths: 0,
        freedomDate: new Date().toISOString().slice(0, 10),
        formattedFreedomDate: 'Already 100% Debt Free! 🎉',
        activeLoansCount: 0,
      };
    }

    const maxRemainingMonths = Math.max(...loans.map((l) => l.remaining_months || l.tenure_months));
    const freedom = LoanCalculator.calculateDebtFreedomDate(new Date(), maxRemainingMonths);

    return {
      isDebtFree: false,
      totalOutstandingPaise,
      totalMonthlyEmiPaise,
      longestRemainingMonths: maxRemainingMonths,
      freedomDate: freedom.debtFreeDate,
      formattedFreedomDate: freedom.formatted,
      yearsRemaining: freedom.yearsRemaining,
      activeLoansCount: loans.length,
    };
  }

  /**
   * Simulates Dave Ramsey Prepayment Accelerator for a specific loan or overall loan.
   */
  static async simulatePrepayment(loanId: string, extraMonthlyPrepaymentPaise: number, userId: string) {
    const loan = await LoanRepository.findById(loanId, userId);
    if (!loan) {
      throw new AppError('Loan not found', 404, 'LOAN_NOT_FOUND');
    }

    return LoanCalculator.simulatePrepayment(
      {
        principalPaise: loan.current_outstanding_paise,
        annualInterestRatePercent: loan.annual_interest_rate,
        tenureMonths: loan.remaining_months || loan.tenure_months,
      },
      extraMonthlyPrepaymentPaise
    );
  }
}
