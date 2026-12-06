import { getDb } from '../database/db.js';
import type { AccountType } from '@artha/domain';

export interface AccountRecord {
  id: string;
  user_id: string;
  name: string;
  account_type: AccountType;
  institution_name: string;
  account_number_mask: string;
  balance_paise: number;
  credit_limit_paise: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export class AccountRepository {
  static async findByUserId(userId: string): Promise<AccountRecord[]> {
    const db = getDb();
    return db.queryAll<AccountRecord>(
      `SELECT * FROM accounts 
       WHERE user_id = ? AND is_active = 1
       ORDER BY 
         CASE account_type
           WHEN 'SAVINGS' THEN 1
           WHEN 'CHECKING' THEN 2
           WHEN 'CREDIT_CARD' THEN 3
           WHEN 'CASH' THEN 4
           WHEN 'INVESTMENT' THEN 5
           WHEN 'LOAN' THEN 6
           ELSE 7
         END,
         name ASC`,
      [userId]
    );
  }

  static async findById(id: string, userId: string): Promise<AccountRecord | null> {
    const db = getDb();
    const row = await db.queryOne<AccountRecord>(
      'SELECT * FROM accounts WHERE id = ? AND user_id = ?',
      [id, userId]
    );
    return row || null;
  }

  static async create(data: {
    id: string;
    user_id: string;
    name: string;
    account_type: AccountType;
    institution_name?: string;
    account_number_mask?: string;
    balance_paise?: number;
    credit_limit_paise?: number;
  }): Promise<AccountRecord> {
    const db = getDb();
    await db.execute(
      `INSERT INTO accounts (id, user_id, name, account_type, institution_name, account_number_mask, balance_paise, credit_limit_paise)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.id,
        data.user_id,
        data.name,
        data.account_type,
        data.institution_name || '',
        data.account_number_mask || '',
        data.balance_paise || 0,
        data.credit_limit_paise || 0,
      ]
    );

    return (await this.findById(data.id, data.user_id))!;
  }

  static async adjustBalance(id: string, deltaPaise: number): Promise<void> {
    const db = getDb();
    await db.execute(
      `UPDATE accounts 
       SET balance_paise = balance_paise + ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [deltaPaise, id]
    );
  }

  static async updateDetails(
    id: string,
    userId: string,
    data: { name?: string; account_type?: string; institution_name?: string; balance_paise?: number }
  ): Promise<void> {
    const db = getDb();
    const updates: string[] = [];
    const params: any[] = [];
    if (data.name !== undefined) { updates.push('name = ?'); params.push(data.name); }
    if (data.account_type !== undefined) { updates.push('account_type = ?'); params.push(data.account_type); }
    if (data.institution_name !== undefined) { updates.push('institution_name = ?'); params.push(data.institution_name); }
    if (data.balance_paise !== undefined) { updates.push('balance_paise = ?'); params.push(data.balance_paise); }

    if (updates.length > 0) {
      updates.push('updated_at = CURRENT_TIMESTAMP');
      params.push(id, userId);
      await db.execute(`UPDATE accounts SET ${updates.join(', ')} WHERE id = ? AND user_id = ?`, params);
    }
  }

  static async delete(id: string, userId: string): Promise<boolean> {
    const db = getDb();
    const txCount = await db.queryOne<{ cnt: number }>(
      `SELECT COUNT(*) as cnt FROM transactions WHERE (account_id = ? OR destination_account_id = ?) AND user_id = ?`,
      [id, id, userId]
    );

    if ((txCount?.cnt ?? 0) === 0) {
      const res = await db.execute('DELETE FROM accounts WHERE id = ? AND user_id = ?', [id, userId]);
      return res.changes > 0;
    } else {
      const res = await db.execute(
        'UPDATE accounts SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?',
        [id, userId]
      );
      return res.changes > 0;
    }
  }

  static async getLiquidBalance(userId: string): Promise<number> {
    const db = getDb();
    const rows = await db.queryAll<{ account_type: AccountType; balance_paise: number }>(
      `SELECT account_type, balance_paise FROM accounts WHERE user_id = ? AND is_active = 1`,
      [userId]
    );

    let liquidTotal = 0;
    for (const acc of rows) {
      if (acc.account_type === 'SAVINGS' || acc.account_type === 'CHECKING' || acc.account_type === 'CASH') {
        liquidTotal += acc.balance_paise;
      } else if (acc.account_type === 'CREDIT_CARD' && acc.balance_paise < 0) {
        liquidTotal += acc.balance_paise;
      }
    }

    return liquidTotal;
  }
}
