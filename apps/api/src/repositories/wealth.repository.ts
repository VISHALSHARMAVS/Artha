import crypto from 'node:crypto';
import { getDb, transaction } from '../database/db.js';
import type {
  CreateGoalDTO,
  CreateHoldingDTO,
  CreateIncomeSourceDTO,
  RecordAssetTransactionDTO,
  UpdateGoalDTO,
  UpsertFinancialProfileDTO,
} from '@artha/domain';

export interface FinancialProfileRecord extends UpsertFinancialProfileDTO {
  user_id: string;
  updated_at: string;
}

export interface IncomeSourceRecord {
  id: string;
  user_id: string;
  source_name: string;
  income_type: string;
  monthly_amount_paise: number;
  is_stable: number;
  is_active: number;
  created_at: string;
}

export interface AssetHoldingRecord {
  id: string;
  user_id: string;
  account_id: string | null;
  name: string;
  asset_class: string;
  sub_type: string;
  institution_or_folio: string;
  invested_paise: number;
  current_value_paise: number;
  units: number;
  expected_annual_return_pct: number;
  maturity_date: string | null;
  lock_in_end_date: string | null;
  is_emergency_reserve: number;
  last_valued_at: string;
  created_at: string;
  updated_at: string;
}

export interface AssetTransactionRecord {
  id: string;
  holding_id: string;
  user_id: string;
  tx_type: 'BUY' | 'SIP' | 'SELL' | 'DIVIDEND' | 'INTEREST' | 'VALUATION';
  tx_date: string;
  amount_paise: number;
  units: number;
  notes: string;
  created_at: string;
}

export interface FinancialGoalRecord {
  id: string;
  user_id: string;
  title: string;
  category: string;
  target_amount_paise: number;
  current_allocated_paise: number;
  monthly_sip_paise: number;
  target_date: string;
  priority: 'ESSENTIAL' | 'IMPORTANT' | 'ASPIRATIONAL';
  expected_return_pct: number;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface NetWorthSnapshotRecord {
  id: string;
  user_id: string;
  snapshot_date: string;
  total_assets_paise: number;
  total_liabilities_paise: number;
  net_worth_paise: number;
  created_at: string;
}

export class WealthRepository {
  static async getProfile(userId: string): Promise<FinancialProfileRecord | undefined> {
    return getDb().queryOne<FinancialProfileRecord>('SELECT * FROM financial_profiles WHERE user_id = ?', [userId]);
  }

  static async upsertProfile(userId: string, dto: UpsertFinancialProfileDTO): Promise<FinancialProfileRecord> {
    const db = getDb();
    await db.execute(
      `INSERT INTO financial_profiles (
         user_id, age, retirement_age, risk_appetite, dependents_count, tax_regime,
         annual_gross_income_paise, health_insurance_cover_paise, term_life_cover_paise,
         annual_80c_paise, annual_80d_paise, annual_nps_80ccd1b_paise, hra_exemption_paise,
         home_loan_interest_24b_paise, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id) DO UPDATE SET
         age = excluded.age,
         retirement_age = excluded.retirement_age,
         risk_appetite = excluded.risk_appetite,
         dependents_count = excluded.dependents_count,
         tax_regime = excluded.tax_regime,
         annual_gross_income_paise = excluded.annual_gross_income_paise,
         health_insurance_cover_paise = excluded.health_insurance_cover_paise,
         term_life_cover_paise = excluded.term_life_cover_paise,
         annual_80c_paise = excluded.annual_80c_paise,
         annual_80d_paise = excluded.annual_80d_paise,
         annual_nps_80ccd1b_paise = excluded.annual_nps_80ccd1b_paise,
         hra_exemption_paise = excluded.hra_exemption_paise,
         home_loan_interest_24b_paise = excluded.home_loan_interest_24b_paise,
         updated_at = CURRENT_TIMESTAMP`,
      [
        userId,
        dto.age,
        dto.retirement_age,
        dto.risk_appetite,
        dto.dependents_count,
        dto.tax_regime,
        dto.annual_gross_income_paise,
        dto.health_insurance_cover_paise,
        dto.term_life_cover_paise,
        dto.annual_80c_paise,
        dto.annual_80d_paise,
        dto.annual_nps_80ccd1b_paise,
        dto.hra_exemption_paise,
        dto.home_loan_interest_24b_paise,
      ]
    );
    return (await this.getProfile(userId))!;
  }

  static async listIncomeSources(userId: string): Promise<IncomeSourceRecord[]> {
    return getDb().queryAll<IncomeSourceRecord>(
      'SELECT * FROM income_sources WHERE user_id = ? AND is_active = 1 ORDER BY created_at ASC',
      [userId]
    );
  }

  static async createIncomeSource(userId: string, dto: CreateIncomeSourceDTO): Promise<IncomeSourceRecord> {
    const id = `inc_${crypto.randomUUID().slice(0, 8)}`;
    await getDb().execute(
      `INSERT INTO income_sources (id, user_id, source_name, income_type, monthly_amount_paise, is_stable)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, userId, dto.source_name, dto.income_type, dto.monthly_amount_paise, dto.is_stable ? 1 : 0]
    );
    return (await getDb().queryOne<IncomeSourceRecord>('SELECT * FROM income_sources WHERE id = ?', [id]))!;
  }

  static async deleteIncomeSource(id: string, userId: string): Promise<boolean> {
    const res = await getDb().execute('DELETE FROM income_sources WHERE id = ? AND user_id = ?', [id, userId]);
    return res.changes > 0;
  }

  static async listHoldings(userId: string): Promise<AssetHoldingRecord[]> {
    return getDb().queryAll<AssetHoldingRecord>(
      'SELECT * FROM asset_holdings WHERE user_id = ? ORDER BY current_value_paise DESC, created_at DESC',
      [userId]
    );
  }

  static async findHoldingById(id: string, userId: string): Promise<AssetHoldingRecord | undefined> {
    return getDb().queryOne<AssetHoldingRecord>(
      'SELECT * FROM asset_holdings WHERE id = ? AND user_id = ?',
      [id, userId]
    );
  }

  static async createHolding(userId: string, dto: CreateHoldingDTO, todayStr: string): Promise<AssetHoldingRecord> {
    return transaction(async () => {
      const db = getDb();
      const id = `hld_${crypto.randomUUID().slice(0, 8)}`;
      const txDate = dto.purchase_date || todayStr;

      await db.execute(
        `INSERT INTO asset_holdings (
           id, user_id, account_id, name, asset_class, sub_type, institution_or_folio,
           invested_paise, current_value_paise, units, expected_annual_return_pct,
           maturity_date, lock_in_end_date, is_emergency_reserve, last_valued_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          userId,
          dto.account_id ?? null,
          dto.name,
          dto.asset_class,
          dto.sub_type ?? '',
          dto.institution_or_folio ?? '',
          dto.invested_paise,
          dto.current_value_paise,
          dto.units ?? 0,
          dto.expected_annual_return_pct ?? 10,
          dto.maturity_date ?? null,
          dto.lock_in_end_date ?? null,
          dto.is_emergency_reserve ? 1 : 0,
          todayStr,
        ]
      );

      if (dto.invested_paise > 0) {
        await db.execute(
          `INSERT INTO asset_transactions (id, holding_id, user_id, tx_type, tx_date, amount_paise, units, notes)
           VALUES (?, ?, ?, 'BUY', ?, ?, ?, 'Initial holding position')`,
          [`atx_${crypto.randomUUID().slice(0, 8)}`, id, userId, txDate, dto.invested_paise, dto.units ?? 0]
        );
      }

      return (await this.findHoldingById(id, userId))!;
    });
  }

  static async listAssetTransactions(holdingId: string, userId: string): Promise<AssetTransactionRecord[]> {
    return getDb().queryAll<AssetTransactionRecord>(
      'SELECT * FROM asset_transactions WHERE holding_id = ? AND user_id = ? ORDER BY tx_date ASC, created_at ASC',
      [holdingId, userId]
    );
  }

  static async listAllAssetTransactions(userId: string): Promise<AssetTransactionRecord[]> {
    return getDb().queryAll<AssetTransactionRecord>(
      'SELECT * FROM asset_transactions WHERE user_id = ? ORDER BY tx_date ASC, created_at ASC',
      [userId]
    );
  }

  static async recordAssetTransaction(
    holdingId: string,
    userId: string,
    dto: RecordAssetTransactionDTO
  ): Promise<{ holding: AssetHoldingRecord; tx: AssetTransactionRecord }> {
    return transaction(async () => {
      const db = getDb();
      const holding = await this.findHoldingById(holdingId, userId);
      if (!holding) {
        throw new Error('HOLDING_NOT_FOUND');
      }

      const txId = `atx_${crypto.randomUUID().slice(0, 8)}`;
      await db.execute(
        `INSERT INTO asset_transactions (id, holding_id, user_id, tx_type, tx_date, amount_paise, units, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [txId, holdingId, userId, dto.tx_type, dto.tx_date, dto.amount_paise, dto.units ?? 0, dto.notes ?? '']
      );

      let nextInvested = holding.invested_paise;
      let nextCurrent = holding.current_value_paise;
      let nextUnits = holding.units;

      if (dto.tx_type === 'BUY' || dto.tx_type === 'SIP') {
        nextInvested += dto.amount_paise;
        nextCurrent += dto.amount_paise;
        nextUnits += dto.units ?? 0;
      } else if (dto.tx_type === 'SELL') {
        const ratio = holding.current_value_paise > 0
          ? Math.min(1, dto.amount_paise / holding.current_value_paise)
          : 0;
        nextInvested = Math.max(0, Math.round(holding.invested_paise * (1 - ratio)));
        nextCurrent = Math.max(0, holding.current_value_paise - dto.amount_paise);
        nextUnits = Math.max(0, holding.units - (dto.units ?? 0));
      } else if (dto.tx_type === 'VALUATION') {
        nextCurrent = dto.amount_paise;
      } else if (dto.tx_type === 'INTEREST' || dto.tx_type === 'DIVIDEND') {
        nextCurrent += dto.amount_paise;
      }

      await db.execute(
        `UPDATE asset_holdings
         SET invested_paise = ?, current_value_paise = ?, units = ?, last_valued_at = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND user_id = ?`,
        [nextInvested, nextCurrent, nextUnits, dto.tx_date, holdingId, userId]
      );

      const updatedHolding = (await this.findHoldingById(holdingId, userId))!;
      const tx = (await db.queryOne<AssetTransactionRecord>('SELECT * FROM asset_transactions WHERE id = ?', [txId]))!;
      return { holding: updatedHolding, tx };
    });
  }

  static async deleteHolding(id: string, userId: string): Promise<boolean> {
    const res = await getDb().execute('DELETE FROM asset_holdings WHERE id = ? AND user_id = ?', [id, userId]);
    return res.changes > 0;
  }

  static async listGoals(userId: string): Promise<FinancialGoalRecord[]> {
    return getDb().queryAll<FinancialGoalRecord>(
      `SELECT * FROM financial_goals WHERE user_id = ?
       ORDER BY CASE priority WHEN 'ESSENTIAL' THEN 1 WHEN 'IMPORTANT' THEN 2 ELSE 3 END, target_date ASC`,
      [userId]
    );
  }

  static async createGoal(userId: string, dto: CreateGoalDTO): Promise<FinancialGoalRecord> {
    const id = `goal_${crypto.randomUUID().slice(0, 8)}`;
    await getDb().execute(
      `INSERT INTO financial_goals (
         id, user_id, title, category, target_amount_paise, current_allocated_paise,
         monthly_sip_paise, target_date, priority, expected_return_pct
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        dto.title,
        dto.category,
        dto.target_amount_paise,
        dto.current_allocated_paise,
        dto.monthly_sip_paise,
        dto.target_date,
        dto.priority,
        dto.expected_return_pct,
      ]
    );
    return (await getDb().queryOne<FinancialGoalRecord>('SELECT * FROM financial_goals WHERE id = ?', [id]))!;
  }

  static async updateGoal(id: string, userId: string, dto: UpdateGoalDTO): Promise<FinancialGoalRecord | undefined> {
    const existing = await getDb().queryOne<FinancialGoalRecord>(
      'SELECT * FROM financial_goals WHERE id = ? AND user_id = ?',
      [id, userId]
    );
    if (!existing) return undefined;

    await getDb().execute(
      `UPDATE financial_goals
       SET title = ?, category = ?, target_amount_paise = ?, current_allocated_paise = ?,
           monthly_sip_paise = ?, target_date = ?, priority = ?, expected_return_pct = ?,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND user_id = ?`,
      [
        dto.title ?? existing.title,
        dto.category ?? existing.category,
        dto.target_amount_paise ?? existing.target_amount_paise,
        dto.current_allocated_paise ?? existing.current_allocated_paise,
        dto.monthly_sip_paise ?? existing.monthly_sip_paise,
        dto.target_date ?? existing.target_date,
        dto.priority ?? existing.priority,
        dto.expected_return_pct ?? existing.expected_return_pct,
        id,
        userId,
      ]
    );
    return getDb().queryOne<FinancialGoalRecord>('SELECT * FROM financial_goals WHERE id = ?', [id]);
  }

  static async deleteGoal(id: string, userId: string): Promise<boolean> {
    const res = await getDb().execute('DELETE FROM financial_goals WHERE id = ? AND user_id = ?', [id, userId]);
    return res.changes > 0;
  }

  static async upsertNetWorthSnapshot(
    userId: string,
    snapshotDate: string,
    totalAssetsPaise: number,
    totalLiabilitiesPaise: number,
    netWorthPaise: number
  ): Promise<NetWorthSnapshotRecord> {
    const db = getDb();
    const id = `nws_${crypto.randomUUID().slice(0, 8)}`;
    await db.execute(
      `INSERT INTO net_worth_snapshots (id, user_id, snapshot_date, total_assets_paise, total_liabilities_paise, net_worth_paise)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, snapshot_date) DO UPDATE SET
         total_assets_paise = excluded.total_assets_paise,
         total_liabilities_paise = excluded.total_liabilities_paise,
         net_worth_paise = excluded.net_worth_paise`,
      [id, userId, snapshotDate, totalAssetsPaise, totalLiabilitiesPaise, netWorthPaise]
    );
    return (await db.queryOne<NetWorthSnapshotRecord>(
      'SELECT * FROM net_worth_snapshots WHERE user_id = ? AND snapshot_date = ?',
      [userId, snapshotDate]
    ))!;
  }

  static async listNetWorthSnapshots(userId: string): Promise<NetWorthSnapshotRecord[]> {
    return getDb().queryAll<NetWorthSnapshotRecord>(
      'SELECT * FROM net_worth_snapshots WHERE user_id = ? ORDER BY snapshot_date ASC',
      [userId]
    );
  }
}
