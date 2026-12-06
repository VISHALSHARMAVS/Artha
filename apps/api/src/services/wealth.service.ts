import {
  DateIST,
  WealthCalculator,
  type CreateGoalDTO,
  type CreateHoldingDTO,
  type CreateIncomeSourceDTO,
  type RecordAssetTransactionDTO,
  type UpdateGoalDTO,
  type UpsertFinancialProfileDTO,
  type WealthAssetClass,
  type XirrCashflow,
} from '@artha/domain';
import { AccountRepository } from '../repositories/account.repository.js';
import { LoanRepository } from '../repositories/loan.repository.js';
import {
  WealthRepository,
  type AssetHoldingRecord,
  type AssetTransactionRecord,
} from '../repositories/wealth.repository.js';
import { AppError } from '../middleware/error-handler.js';

function computeMonthsBetween(fromDateStr: string, toDateStr: string): number {
  const [fy, fm] = fromDateStr.split('-').map(Number);
  const [ty, tm] = toDateStr.split('-').map(Number);
  if (!fy || !fm || !ty || !tm) return 0;
  return Math.max(0, (ty - fy) * 12 + (tm - fm));
}

function buildHoldingCashflows(
  holding: AssetHoldingRecord,
  txs: AssetTransactionRecord[],
  asOfDate: string
): XirrCashflow[] {
  const cfs: XirrCashflow[] = [];
  for (const tx of txs) {
    if (tx.tx_type === 'BUY' || tx.tx_type === 'SIP') {
      cfs.push({ date: tx.tx_date, amountPaise: -tx.amount_paise });
    } else if (tx.tx_type === 'SELL' || tx.tx_type === 'DIVIDEND') {
      cfs.push({ date: tx.tx_date, amountPaise: tx.amount_paise });
    }
  }

  if (holding.current_value_paise > 0) {
    cfs.push({ date: asOfDate, amountPaise: holding.current_value_paise });
  }
  return cfs;
}

export class WealthService {
  static async getProfileAndIncome(userId: string) {
    const [profile, incomeSources] = await Promise.all([
      WealthRepository.getProfile(userId),
      WealthRepository.listIncomeSources(userId),
    ]);
    return {
      profile: profile || {
        user_id: userId,
        age: 30,
        retirement_age: 60,
        risk_appetite: 'MODERATE' as const,
        dependents_count: 0,
        tax_regime: 'NEW' as const,
        annual_gross_income_paise: 0,
        health_insurance_cover_paise: 0,
        term_life_cover_paise: 0,
        annual_80c_paise: 0,
        annual_80d_paise: 0,
        annual_nps_80ccd1b_paise: 0,
        hra_exemption_paise: 0,
        home_loan_interest_24b_paise: 0,
      },
      income_sources: incomeSources,
    };
  }

  static async upsertProfile(userId: string, dto: UpsertFinancialProfileDTO) {
    return WealthRepository.upsertProfile(userId, dto);
  }

  static async addIncomeSource(userId: string, dto: CreateIncomeSourceDTO) {
    return WealthRepository.createIncomeSource(userId, dto);
  }

  static async deleteIncomeSource(id: string, userId: string) {
    const ok = await WealthRepository.deleteIncomeSource(id, userId);
    if (!ok) throw new AppError('Income source not found', 404, 'INCOME_SOURCE_NOT_FOUND');
  }

  static async getHoldingsPortfolio(userId: string) {
    const today = DateIST.toDateString();
    const [holdings, allTxs, accounts] = await Promise.all([
      WealthRepository.listHoldings(userId),
      WealthRepository.listAllAssetTransactions(userId),
      AccountRepository.findByUserId(userId),
    ]);

    const txsByHolding = new Map<string, AssetTransactionRecord[]>();
    for (const tx of allTxs) {
      const list = txsByHolding.get(tx.holding_id) || [];
      list.push(tx);
      txsByHolding.set(tx.holding_id, list);
    }

    const enrichedHoldings = holdings.map((h) => {
      const txs = txsByHolding.get(h.id) || [];
      const xirrPercent = WealthCalculator.calculateXIRR(buildHoldingCashflows(h, txs, today));
      const gainPaise = h.current_value_paise - h.invested_paise;
      const gainPercent = h.invested_paise > 0 ? Math.round((gainPaise / h.invested_paise) * 1000) / 10 : 0;
      return {
        ...h,
        gain_paise: gainPaise,
        gain_percent: gainPercent,
        xirr_percent: xirrPercent,
      };
    });

    const liquidCashAccountsPaise = accounts
      .filter((a) => a.account_type === 'SAVINGS' || a.account_type === 'CHECKING' || a.account_type === 'CASH')
      .reduce((sum, a) => sum + Math.max(0, a.balance_paise), 0);

    const allocation = WealthCalculator.calculateAssetAllocation(
      holdings.map((h) => ({
        id: h.id,
        assetClass: h.asset_class as WealthAssetClass,
        accountId: h.account_id,
        investedPaise: h.invested_paise,
        currentValuePaise: h.current_value_paise,
        isEmergencyReserve: Boolean(h.is_emergency_reserve),
      })),
      liquidCashAccountsPaise
    );

    const totalInvestedPaise = holdings.reduce((sum, h) => sum + h.invested_paise, 0);
    const totalCurrentValuePaise = holdings.reduce((sum, h) => sum + h.current_value_paise, 0);
    const totalGainPaise = totalCurrentValuePaise - totalInvestedPaise;

    return {
      holdings: enrichedHoldings,
      summary: {
        total_invested_paise: totalInvestedPaise,
        total_current_value_paise: totalCurrentValuePaise,
        total_gain_paise: totalGainPaise,
        total_gain_percent: totalInvestedPaise > 0 ? Math.round((totalGainPaise / totalInvestedPaise) * 1000) / 10 : 0,
      },
      allocation,
    };
  }

  static async createHolding(userId: string, dto: CreateHoldingDTO) {
    if (dto.account_id) {
      const acc = await AccountRepository.findById(dto.account_id, userId);
      if (!acc) throw new AppError('Linked account not found', 404, 'ACCOUNT_NOT_FOUND');
    }
    return WealthRepository.createHolding(userId, dto, DateIST.toDateString());
  }

  static async recordHoldingTransaction(holdingId: string, userId: string, dto: RecordAssetTransactionDTO) {
    try {
      return await WealthRepository.recordAssetTransaction(holdingId, userId, dto);
    } catch (err: any) {
      if (err?.message === 'HOLDING_NOT_FOUND') {
        throw new AppError('Asset holding not found', 404, 'HOLDING_NOT_FOUND');
      }
      throw err;
    }
  }

  static async listHoldingTransactions(holdingId: string, userId: string) {
    const h = await WealthRepository.findHoldingById(holdingId, userId);
    if (!h) throw new AppError('Asset holding not found', 404, 'HOLDING_NOT_FOUND');
    return WealthRepository.listAssetTransactions(holdingId, userId);
  }

  static async deleteHolding(id: string, userId: string) {
    const ok = await WealthRepository.deleteHolding(id, userId);
    if (!ok) throw new AppError('Asset holding not found', 404, 'HOLDING_NOT_FOUND');
  }

  static async getNetWorth(userId: string) {
    const [accounts, holdings, loans, snapshots] = await Promise.all([
      AccountRepository.findByUserId(userId),
      WealthRepository.listHoldings(userId),
      LoanRepository.listForUser(userId),
      WealthRepository.listNetWorthSnapshots(userId),
    ]);

    const loansOutstandingPaise = loans.reduce((sum, l) => sum + l.current_outstanding_paise, 0);
    const current = WealthCalculator.computeNetWorth({
      accounts: accounts.map((a) => ({
        id: a.id,
        accountType: a.account_type,
        balancePaise: a.balance_paise,
      })),
      holdings: holdings.map((h) => ({
        id: h.id,
        assetClass: h.asset_class as WealthAssetClass,
        accountId: h.account_id,
        investedPaise: h.invested_paise,
        currentValuePaise: h.current_value_paise,
      })),
      loansOutstandingPaise,
    });

    return {
      current,
      snapshots,
    };
  }

  static async captureNetWorthSnapshot(userId: string) {
    const { current } = await this.getNetWorth(userId);
    return WealthRepository.upsertNetWorthSnapshot(
      userId,
      DateIST.toDateString(),
      current.totalAssetsPaise,
      current.totalLiabilitiesPaise,
      current.netWorthPaise
    );
  }

  static async listGoals(userId: string) {
    const today = DateIST.toDateString();
    const goals = await WealthRepository.listGoals(userId);
    return goals.map((g) => {
      const monthsRemaining = computeMonthsBetween(today, g.target_date);
      const projection = WealthCalculator.calculateGoalProjection({
        targetAmountPaise: g.target_amount_paise,
        currentAllocatedPaise: g.current_allocated_paise,
        monthlySipPaise: g.monthly_sip_paise,
        monthsRemaining,
        expectedAnnualReturnPct: g.expected_return_pct,
      });
      return {
        ...g,
        months_remaining: monthsRemaining,
        projection,
      };
    });
  }

  static async createGoal(userId: string, dto: CreateGoalDTO) {
    return WealthRepository.createGoal(userId, dto);
  }

  static async updateGoal(id: string, userId: string, dto: UpdateGoalDTO) {
    const updated = await WealthRepository.updateGoal(id, userId, dto);
    if (!updated) throw new AppError('Financial goal not found', 404, 'GOAL_NOT_FOUND');
    return updated;
  }

  static async deleteGoal(id: string, userId: string) {
    const ok = await WealthRepository.deleteGoal(id, userId);
    if (!ok) throw new AppError('Financial goal not found', 404, 'GOAL_NOT_FOUND');
  }
}
