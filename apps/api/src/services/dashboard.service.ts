import { AccountRepository } from '../repositories/account.repository.js';
import { TransactionRepository } from '../repositories/transaction.repository.js';
import { ObligationRepository } from '../repositories/obligation.repository.js';
import { UserRepository } from '../repositories/user.repository.js';
import { InvestmentRepository } from '../repositories/investment.repository.js';
import { LoanRepository } from '../repositories/loan.repository.js';
import { SafeToSpendCalculator, ObligationItem, DateIST } from '@artha/domain';

export class DashboardService {
  /**
   * Generates the Institutional Dashboard answering the 5 Core Questions:
   * 1. How much money do I currently have?
   * 2. How much did I earn this month?
   * 3. How much did I spend this month?
   * 4. What payments are coming up?
   * 5. How much can I safely spend?
   */
  static async getOverview(userId: string) {
    const todayStr = DateIST.toDateString();
    const monthYear = DateIST.toMonthYear();
    const [currentYearStr, currentMonthStr] = monthYear.split('-');
    const currentYear = parseInt(currentYearStr, 10);
    const currentMonthIdx = parseInt(currentMonthStr, 10) - 1;
    const todayDayIST = DateIST.getDayOfMonth();

    // 1. Account balances & liquid assets
    const accounts = await AccountRepository.findByUserId(userId);
    const totalLiquidPaise = await AccountRepository.getLiquidBalance(userId);

    const grossLiquidAssetsPaise = accounts
      .filter((a) => a.account_type === 'SAVINGS' || a.account_type === 'CHECKING' || a.account_type === 'CASH')
      .reduce((sum, a) => sum + Math.max(0, a.balance_paise), 0);

    const unpaidCreditCardDebtPaise = accounts
      .filter((a) => a.account_type === 'CREDIT_CARD' && a.balance_paise < 0)
      .reduce((sum, a) => sum + Math.abs(a.balance_paise), 0);

    // 2 & 3. How much did I earn and spend this month? (Transfers excluded; refunds netted)
    const { incomePaise, expensePaise } = await TransactionRepository.getMonthTotals(userId, monthYear);
    const { essentialSpentPaise, discretionarySpentPaise } =
      await TransactionRepository.getMonthEssentialAndDiscretionarySpend(userId, monthYear);
    const netSavingsPaise = incomePaise - expensePaise;
    const savingsRatePercent = incomePaise > 0 
      ? Math.round((netSavingsPaise / incomePaise) * 1000) / 10 
      : 0;

    // Retrieve salary profile to calculate next pay date and emergency buffer
    const salaryProfile = await UserRepository.getSalaryProfile(userId);
    const isSetupComplete = Boolean(
      (salaryProfile && salaryProfile.net_monthly_salary_paise > 0) || accounts.length > 0
    );

    const payDay = salaryProfile?.pay_day_of_month || 1;
    // Preserve explicit 0 values; treat null as unknown (incomplete profile)
    const emergencyBufferPaise = salaryProfile?.emergency_fund_target_paise ?? 0;
    const existingEmergencyReservePaise = salaryProfile?.existing_emergency_reserve_paise ?? 0;
    const monthlyEmergencyContributionPaise = salaryProfile?.monthly_emergency_contribution_paise ?? 0;
    const isEssentialConfigured =
      salaryProfile !== null &&
      salaryProfile.essential_living_expenses_paise !== null &&
      salaryProfile.essential_living_expenses_paise !== undefined;
    const essentialLivingExpensesPaise = salaryProfile?.essential_living_expenses_paise ?? 0;
    const plannedInvestmentsPaise = salaryProfile?.monthly_savings_target_paise ?? 0;

    // Detect if existing emergency reserve is already held in an excluded INVESTMENT account
    const hasLiquidEmergencyAccount = accounts.some(
      (a) =>
        (a.account_type === 'SAVINGS' || a.account_type === 'CHECKING' || a.account_type === 'CASH') &&
        /\b(emergency|reserve)\b/i.test(a.name) &&
        a.balance_paise > 0
    );
    const hasExcludedInvestmentEmergency = accounts.some(
      (a) => a.account_type === 'INVESTMENT' && /\b(emergency|reserve|fd|liquid)\b/i.test(a.name) && a.balance_paise > 0
    );
    const emergencyReserveHeldSeparately = !hasLiquidEmergencyAccount && hasExcludedInvestmentEmergency;

    // Calculate next salary date deterministically in IST
    let nextSalaryYear = currentYear;
    let nextSalaryMonth = currentMonthIdx; // 0-indexed
    if (todayDayIST >= payDay) {
      nextSalaryMonth += 1;
      if (nextSalaryMonth > 11) {
        nextSalaryMonth = 0;
        nextSalaryYear += 1;
      }
    }
    const maxDayInTargetMonth = new Date(Date.UTC(nextSalaryYear, nextSalaryMonth + 1, 0)).getUTCDate();
    const clampedPayDay = Math.min(payDay, maxDayInTargetMonth);
    const nextSalaryDateStr = `${nextSalaryYear}-${String(nextSalaryMonth + 1).padStart(2, '0')}-${String(clampedPayDay).padStart(2, '0')}`;

    // 4. What payments are coming up? (Per-card CC obligation linkage to prevent double-counting OR masking)
    const rawObligations = await ObligationRepository.listDueBeforeDate(userId, nextSalaryDateStr, todayStr);
    const creditCards = accounts.filter((a) => a.account_type === 'CREDIT_CARD');
    const ccBillsByCardId = new Map<string, number>();
    const nonCcObligations: typeof rawObligations = [];
    let unlinkedCcBillsPaise = 0;

    for (const o of rawObligations) {
      const isCcBill =
        Boolean(o.is_credit_card_bill) ||
        Boolean(o.linked_account_id && creditCards.some((c) => c.id === o.linked_account_id)) ||
        /\b(credit\s*card|cc\s*bill)\b/i.test(o.title);

      if (!isCcBill) {
        nonCcObligations.push(o);
        continue;
      }

      const matchedCard =
        creditCards.find((c) => c.id === o.linked_account_id) ||
        creditCards.find((c) => o.title.toLowerCase().includes(c.name.toLowerCase()));

      if (matchedCard) {
        ccBillsByCardId.set(matchedCard.id, (ccBillsByCardId.get(matchedCard.id) || 0) + o.amount_paise);
      } else if (creditCards.length > 0) {
        unlinkedCcBillsPaise += o.amount_paise;
      } else {
        // No credit card account exists to double-count against; keep as a normal upcoming obligation
        nonCcObligations.push(o);
      }
    }

    let effectiveCcDebtPaise = 0;
    for (const card of creditCards) {
      const cardDebt = card.balance_paise < 0 ? Math.abs(card.balance_paise) : 0;
      const cardBills = ccBillsByCardId.get(card.id) || 0;
      effectiveCcDebtPaise += Math.max(cardDebt, cardBills);
    }
    if (unlinkedCcBillsPaise > 0) {
      // If unlinked CC bill exists without a specific card match, only add if no CC debt or treat as remaining obligation
      effectiveCcDebtPaise = Math.max(effectiveCcDebtPaise, unlinkedCcBillsPaise);
    }

    const todayUtcMs = Date.parse(`${todayStr}T00:00:00Z`);

    const upcomingObligations: Array<ObligationItem & { status: 'UPCOMING' | 'OVERDUE' }> = nonCcObligations.map((o) => {
      const dueUtcMs = Date.parse(`${o.next_due_date}T00:00:00Z`);
      const diffDays = Math.ceil((dueUtcMs - todayUtcMs) / (1000 * 60 * 60 * 24));
      return {
        id: o.id,
        title: o.title,
        amountPaise: o.amount_paise,
        dueDate: o.next_due_date,
        daysRemaining: Math.max(0, diffDays),
        categoryName: o.category_name,
        status: diffDays < 0 ? 'OVERDUE' : 'UPCOMING',
      };
    });

    // 5. How much can I safely spend? (Obligation-aware domain algorithm with breakdown)
    const safeToSpend = SafeToSpendCalculator.calculate({
      isSetupComplete,
      grossLiquidAssetsPaise,
      unpaidCreditCardDebtPaise: effectiveCcDebtPaise,
      plannedInvestmentsPaise,
      emergencyReserveBufferPaise: emergencyBufferPaise,
      existingEmergencyReservePaise,
      emergencyReserveHeldSeparately,
      monthlyEmergencyContributionPaise,
      essentialLivingExpensesPaise,
      essentialSpentMtdPaise: essentialSpentPaise,
      discretionarySpentMtdPaise: discretionarySpentPaise,
      incomeType: salaryProfile?.income_type || 'SALARIED',
      upcomingObligations,
      nextSalaryDate: nextSalaryDateStr,
      currentDate: todayStr,
      monthlySalaryPaise: salaryProfile?.net_monthly_salary_paise || 0,
      liquidBalancePaise: totalLiquidPaise,
    });

    const missingFields: string[] = [];
    if (!salaryProfile) {
      missingFields.push('salary_profile');
    } else if (!isEssentialConfigured) {
      missingFields.push('essential_living_expenses_paise');
    }

    // Recent transactions for immediate verification
    const { transactions: recentTransactions } = await TransactionRepository.list({
      userId,
      limit: 6,
    });

    // Net worth metrics
    const totalAssetsPaise = accounts
      .filter((a) => a.account_type !== 'CREDIT_CARD' && a.account_type !== 'LOAN')
      .reduce((sum, a) => sum + Math.max(0, a.balance_paise), 0);
    
    const investmentTotal = await InvestmentRepository.getPortfolioTotal(userId);
    const loans = await LoanRepository.listForUser(userId);
    const totalLoanDebtPaise = loans.reduce((sum, l) => sum + l.current_outstanding_paise, 0);

    const creditCardDebtPaise = accounts
      .filter((a) => a.account_type === 'CREDIT_CARD' && a.balance_paise < 0)
      .reduce((sum, a) => sum + Math.abs(a.balance_paise), 0);

    const netWorthPaise = (totalAssetsPaise + investmentTotal.currentValuePaise) - (totalLoanDebtPaise + creditCardDebtPaise);

    return {
      answers: {
        total_liquid_paise: totalLiquidPaise,
        income_mtd_paise: incomePaise,
        expense_mtd_paise: expensePaise,
        net_savings_mtd_paise: netSavingsPaise,
        savings_rate_percent: savingsRatePercent,
        upcoming_obligations_count: upcomingObligations.length,
        safe_to_spend: safeToSpend,
      },
      upcoming_obligations: upcomingObligations,
      recent_transactions: recentTransactions,
      net_worth: {
        net_worth_paise: netWorthPaise,
        total_assets_paise: totalAssetsPaise + investmentTotal.currentValuePaise,
        total_liabilities_paise: totalLoanDebtPaise + creditCardDebtPaise,
        investments_paise: investmentTotal.currentValuePaise,
      },
      salary_profile: salaryProfile,
      profile_status: {
        needs_profile_review: missingFields.length > 0,
        missing_fields: missingFields,
      },
    };
  }
}
