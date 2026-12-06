import {
  FinancialIntelligenceEngine,
  type FullIntelligenceReport,
  type WealthAssetClass,
} from '@artha/domain';
import { AccountRepository } from '../repositories/account.repository.js';
import { LoanRepository } from '../repositories/loan.repository.js';
import { TransactionRepository } from '../repositories/transaction.repository.js';
import { UserRepository } from '../repositories/user.repository.js';
import { WealthService } from './wealth.service.js';
import { DashboardService } from './dashboard.service.js';

export class IntelligenceService {
  static async getFullReport(userId: string): Promise<FullIntelligenceReport> {
    const [overview, profileBundle, portfolio, goals, accounts, loans, txResult, salaryProfile] = await Promise.all([
      DashboardService.getOverview(userId),
      WealthService.getProfileAndIncome(userId),
      WealthService.getHoldingsPortfolio(userId),
      WealthService.listGoals(userId),
      AccountRepository.findByUserId(userId),
      LoanRepository.listForUser(userId),
      TransactionRepository.list({ userId, limit: 60 }),
      UserRepository.getSalaryProfile(userId),
    ]);

    const creditCards = accounts.filter((a) => a.account_type === 'CREDIT_CARD');
    const unpaidCreditCardPaise = creditCards
      .filter((a) => a.balance_paise < 0)
      .reduce((s, a) => s + Math.abs(a.balance_paise), 0);
    const creditCardLimitPaise = creditCards.reduce((s, a) => s + Math.max(0, a.credit_limit_paise || 0), 0);

    const monthlyIncomePaise = Math.max(
      overview.answers.income_mtd_paise,
      salaryProfile?.net_monthly_salary_paise ?? 0
    );
    const essentialLivingExpensesPaise = salaryProfile?.essential_living_expenses_paise ?? 0;

    return FinancialIntelligenceEngine.analyze({
      cash: {
        monthlyIncomePaise,
        monthlyExpensePaise: overview.answers.expense_mtd_paise,
        essentialLivingExpensesPaise,
        fixedObligationsPaise: overview.answers.safe_to_spend.breakdown.upcomingObligationsTotalPaise,
        liquidCashPaise: overview.answers.total_liquid_paise,
      },
      loans: loans
        .filter((l) => l.current_outstanding_paise > 0)
        .map((l) => ({
          id: l.id,
          name: `${l.lender_name} ${l.loan_name}`,
          outstandingPaise: l.current_outstanding_paise,
          annualInterestRate: l.annual_interest_rate,
          emiPaise: l.emi_amount_paise,
        })),
      unpaidCreditCardPaise,
      creditCardLimitPaise,
      age: profileBundle.profile.age,
      riskAppetite: profileBundle.profile.risk_appetite,
      holdings: portfolio.holdings.map((h) => ({
        id: h.id,
        name: h.name,
        assetClass: h.asset_class as WealthAssetClass,
        currentValuePaise: h.current_value_paise,
      })),
      risk: {
        monthlyEssentialExpensePaise: essentialLivingExpensesPaise,
        liquidEmergencyPaise: overview.answers.total_liquid_paise + (salaryProfile?.existing_emergency_reserve_paise ?? 0),
        annualGrossIncomePaise: profileBundle.profile.annual_gross_income_paise || monthlyIncomePaise * 12,
        dependentsCount: profileBundle.profile.dependents_count,
        healthInsuranceCoverPaise: profileBundle.profile.health_insurance_cover_paise,
        termLifeCoverPaise: profileBundle.profile.term_life_cover_paise,
      },
      goals: goals.map((g) => ({
        id: g.id,
        title: g.title,
        priority: g.priority,
        status: g.projection.status,
        monthlySipPaise: g.monthly_sip_paise,
        requiredMonthlySipPaise: g.projection.requiredMonthlySipPaise,
        shortfallPaise: g.projection.shortfallPaise,
      })),
      recentTransactions: txResult.transactions.map((t) => ({
        date: t.transaction_date,
        amountPaise: t.amount_paise,
        categoryName: t.category_name,
        type: t.type,
      })),
    });
  }
}
