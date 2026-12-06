import { getDb } from '../database/db.js';

export interface InvestmentRecord {
  id: string;
  user_id: string;
  name: string;
  asset_class: string;
  invested_amount_paise: number;
  current_value_paise: number;
  last_updated_date: string;
  created_at: string;
}

export class InvestmentRepository {
  static async listForUser(userId: string): Promise<InvestmentRecord[]> {
    const db = getDb();
    return db.queryAll<InvestmentRecord>(
      `SELECT * FROM investments WHERE user_id = ? ORDER BY current_value_paise DESC`,
      [userId]
    );
  }

  static async create(data: {
    id: string;
    user_id: string;
    name: string;
    asset_class: string;
    invested_amount_paise: number;
    current_value_paise: number;
    last_updated_date: string;
  }): Promise<InvestmentRecord> {
    const db = getDb();
    await db.execute(
      `INSERT INTO investments (id, user_id, name, asset_class, invested_amount_paise, current_value_paise, last_updated_date)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        data.id,
        data.user_id,
        data.name,
        data.asset_class,
        data.invested_amount_paise,
        data.current_value_paise,
        data.last_updated_date,
      ]
    );

    return (await db.queryOne<InvestmentRecord>('SELECT * FROM investments WHERE id = ?', [data.id]))!;
  }

  static async getPortfolioTotal(userId: string): Promise<{ investedPaise: number; currentValuePaise: number }> {
    const db = getDb();
    const row = await db.queryOne<{ investedPaise: number; currentValuePaise: number }>(
      `SELECT 
         COALESCE(SUM(invested_amount_paise), 0) as "investedPaise",
         COALESCE(SUM(current_value_paise), 0) as "currentValuePaise"
       FROM investments
       WHERE user_id = ?`,
      [userId]
    );

    return row || { investedPaise: 0, currentValuePaise: 0 };
  }
}
