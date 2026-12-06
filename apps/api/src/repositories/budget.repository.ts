import { getDb } from '../database/db.js';
import { DateIST } from '@artha/domain';

export interface BudgetRecord {
  id: string;
  user_id: string;
  category_id: string;
  limit_paise: number;
  month_year: string;
  alert_threshold_percent: number;
  created_at: string;
  updated_at: string;
  category_name?: string;
  category_icon?: string;
  category_color?: string;
  spent_paise?: number;
}

export class BudgetRepository {
  static async listForMonth(userId: string, monthYear: string): Promise<BudgetRecord[]> {
    const db = getDb();
    const start = `${monthYear}-01`;
    const end = DateIST.getLastDayOfMonth(monthYear);

    return db.queryAll<BudgetRecord>(
      `SELECT 
         b.*,
         c.name as category_name,
         c.icon_name as category_icon,
         c.color_hex as category_color,
         COALESCE(SUM(
           CASE
             WHEN t.type = 'INCOME' AND COALESCE(t.is_refund, 0) = 1 THEN -t.amount_paise
             WHEN t.type = 'EXPENSE' AND t.is_split = 1 THEN COALESCE(t.personal_share_paise, t.amount_paise)
             WHEN t.type = 'EXPENSE' THEN t.amount_paise
             ELSE 0
           END
         ), 0) as spent_paise
       FROM budgets b
       JOIN categories c ON c.id = b.category_id
       LEFT JOIN transactions t ON t.category_id = b.category_id 
         AND t.user_id = b.user_id 
         AND (t.type = 'EXPENSE' OR (t.type = 'INCOME' AND COALESCE(t.is_refund, 0) = 1))
         AND t.transaction_date >= ?
         AND t.transaction_date <= ?
       WHERE b.user_id = ? AND b.month_year = ?
       GROUP BY b.id, c.id
       ORDER BY b.limit_paise DESC`,
      [start, end, userId, monthYear]
    );
  }

  static async upsert(data: {
    id: string;
    user_id: string;
    category_id: string;
    limit_paise: number;
    month_year: string;
    alert_threshold_percent?: number;
  }): Promise<BudgetRecord> {
    const db = getDb();
    await db.execute(
      `INSERT INTO budgets (id, user_id, category_id, limit_paise, month_year, alert_threshold_percent, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(user_id, category_id, month_year) DO UPDATE SET
         limit_paise = excluded.limit_paise,
         alert_threshold_percent = excluded.alert_threshold_percent,
         updated_at = CURRENT_TIMESTAMP`,
      [
        data.id,
        data.user_id,
        data.category_id,
        data.limit_paise,
        data.month_year,
        data.alert_threshold_percent || 85,
      ]
    );

    const budgets = await this.listForMonth(data.user_id, data.month_year);
    return budgets.find((b) => b.category_id === data.category_id)!;
  }
}
