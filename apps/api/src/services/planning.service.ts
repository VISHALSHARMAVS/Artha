import {
  IndianTaxCalculator,
  PlanningEngine,
  type ScenarioSimulateDTO,
  type TaxCompareDTO,
} from '@artha/domain';
import { WealthService } from './wealth.service.js';
import { DashboardService } from './dashboard.service.js';
import { LoanRepository } from '../repositories/loan.repository.js';
import { UserRepository } from '../repositories/user.repository.js';

export class PlanningService {
  static async compareTax(userId: string, override?: Partial<TaxCompareDTO>) {
    const [{ profile }, salaryProfile] = await Promise.all([
      WealthService.getProfileAndIncome(userId),
      UserRepository.getSalaryProfile(userId),
    ]);

    const annualIncome = override?.annual_gross_income_paise ??
      (profile.annual_gross_income_paise || (salaryProfile?.net_monthly_salary_paise ?? 0) * 12);

    return IndianTaxCalculator.compareRegimes({
      fiscalYear: override?.fiscal_year ?? 'FY_2025_26',
      annualGrossIncomePaise: annualIncome,
      isSalaried: override?.is_salaried ?? true,
      deduction80CPaise: override?.deduction_80c_paise ?? profile.annual_80c_paise,
      deduction80DPaise: override?.deduction_80d_paise ?? profile.annual_80d_paise,
      nps80Ccd1bPaise: override?.nps_80ccd1b_paise ?? profile.annual_nps_80ccd1b_paise,
      hraExemptionPaise: override?.hra_exemption_paise ?? profile.hra_exemption_paise,
      homeLoanInterest24bPaise: override?.home_loan_interest_24b_paise ?? profile.home_loan_interest_24b_paise,
    });
  }

  static async getFireProjection(userId: string) {
    const [{ profile }, portfolio, goals, overview, salaryProfile] = await Promise.all([
      WealthService.getProfileAndIncome(userId),
      WealthService.getHoldingsPortfolio(userId),
      WealthService.listGoals(userId),
      DashboardService.getOverview(userId),
      UserRepository.getSalaryProfile(userId),
    ]);

    let monthlyExpensePaise = Math.max(
      salaryProfile?.essential_living_expenses_paise ?? 0,
      overview.answers.expense_mtd_paise
    );
    if (monthlyExpensePaise === 0 && profile.annual_gross_income_paise > 0) {
      monthlyExpensePaise = Math.round((profile.annual_gross_income_paise / 12) * 0.5);
    }
    const monthlySipPaise = goals.reduce((s, g) => s + g.monthly_sip_paise, 0) ||
      (salaryProfile?.monthly_savings_target_paise ?? 0);

    return PlanningEngine.simulateFire({
      currentAge: profile.age,
      retirementAge: profile.retirement_age,
      monthlyExpensePaise,
      currentInvestedCorpusPaise: portfolio.summary.total_current_value_paise,
      monthlySipPaise,
    });
  }

  static async simulateScenario(userId: string, dto: ScenarioSimulateDTO) {
    const [overview, loans, goals, salaryProfile] = await Promise.all([
      DashboardService.getOverview(userId),
      LoanRepository.listForUser(userId),
      WealthService.listGoals(userId),
      UserRepository.getSalaryProfile(userId),
    ]);

    const baselineMonthlyIncomePaise = Math.max(
      overview.answers.income_mtd_paise,
      salaryProfile?.net_monthly_salary_paise ?? 0
    );
    const baselineMonthlyEmiPaise = loans
      .filter((l) => l.current_outstanding_paise > 0)
      .reduce((s, l) => s + l.emi_amount_paise, 0);
    const baselineMonthlySipPaise = goals.reduce((s, g) => s + g.monthly_sip_paise, 0);

    return PlanningEngine.simulateScenario({
      baselineMonthlyIncomePaise,
      baselineMonthlyExpensePaise: overview.answers.expense_mtd_paise,
      baselineMonthlyEmiPaise,
      baselineMonthlySipPaise,
      deltaMonthlyIncomePaise: dto.delta_monthly_income_paise,
      deltaMonthlyExpensePaise: dto.delta_monthly_expense_paise,
      deltaMonthlyEmiPaise: dto.delta_monthly_emi_paise,
      deltaMonthlySipPaise: dto.delta_monthly_sip_paise,
    });
  }

  static getEducationCatalog() {
    return PlanningEngine.getEducationCatalog();
  }
}
