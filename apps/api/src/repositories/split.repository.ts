import { getDb, transaction } from '../database/db.js';
import { AccountRepository } from './account.repository.js';
import { DateIST, type SplitReceivable } from '@artha/domain';

export class SplitRepository {
  static async listByUser(userId: string, isSettled?: boolean): Promise<SplitReceivable[]> {
    const db = getDb();
    let query = `
      SELECT s.*, 
             t.description as transaction_description, 
             t.transaction_date,
             a.name as settled_account_name
      FROM split_receivables s
      JOIN transactions t ON t.id = s.transaction_id
      LEFT JOIN accounts a ON a.id = s.settled_account_id
      WHERE s.user_id = ?
    `;
    const params: any[] = [userId];

    if (isSettled !== undefined) {
      query += ` AND s.is_settled = ?`;
      params.push(isSettled ? 1 : 0);
    }

    query += ` ORDER BY s.created_at DESC`;

    return db.queryAll<SplitReceivable>(query, params);
  }

  static async listByTransaction(transactionId: string): Promise<SplitReceivable[]> {
    const db = getDb();
    return db.queryAll<SplitReceivable>(
      `SELECT * FROM split_receivables WHERE transaction_id = ? ORDER BY created_at ASC`,
      [transactionId]
    );
  }

  static async findById(id: string, userId: string): Promise<SplitReceivable | null> {
    const db = getDb();
    const row = await db.queryOne<SplitReceivable>(
      `SELECT s.*, 
              t.description as transaction_description, 
              t.transaction_date,
              a.name as settled_account_name
       FROM split_receivables s
       JOIN transactions t ON t.id = s.transaction_id
       LEFT JOIN accounts a ON a.id = s.settled_account_id
       WHERE s.id = ? AND s.user_id = ?`,
      [id, userId]
    );
    return row || null;
  }

  static async findPendingByFriendName(userId: string, friendName: string): Promise<SplitReceivable | null> {
    const db = getDb();
    const wild = `%${friendName.trim().toLowerCase()}%`;
    const row = await db.queryOne<SplitReceivable>(
      `SELECT s.*, 
              t.description as transaction_description, 
              t.transaction_date,
              a.name as settled_account_name
       FROM split_receivables s
       JOIN transactions t ON t.id = s.transaction_id
       LEFT JOIN accounts a ON a.id = s.settled_account_id
       WHERE s.user_id = ? AND LOWER(s.friend_name) LIKE ? AND s.is_settled = 0
       ORDER BY s.created_at DESC
       LIMIT 1`,
      [userId, wild]
    );
    return row || null;
  }

  static async getSummary(userId: string): Promise<{
    totalReceivablePaise: number;
    totalSettledPaise: number;
    pendingCount: number;
  }> {
    const db = getDb();
    const row = await db.queryOne<{
      totalReceivable: number;
      totalSettled: number;
      pendingCount: number;
    }>(
      `SELECT 
         COALESCE(SUM(CASE WHEN is_settled = 0 THEN (amount_paise - settled_amount_paise) ELSE 0 END), 0) as "totalReceivable",
         COALESCE(SUM(settled_amount_paise), 0) as "totalSettled",
         COUNT(CASE WHEN is_settled = 0 THEN 1 END) as "pendingCount"
       FROM split_receivables
       WHERE user_id = ?`,
      [userId]
    );

    return {
      totalReceivablePaise: Number(row?.totalReceivable || 0),
      totalSettledPaise: Number(row?.totalSettled || 0),
      pendingCount: Number(row?.pendingCount || 0),
    };
  }

  static async settle(
    id: string,
    userId: string,
    data: {
      account_id: string;
      settled_amount_paise?: number;
      settled_at?: string;
    }
  ): Promise<SplitReceivable> {
    return transaction(async () => {
      const existing = await this.findById(id, userId);
      if (!existing) throw new Error('Split receivable record not found');
      if (existing.is_settled) throw new Error('This split has already been marked as fully settled');

      const db = getDb();
      const outstanding = existing.amount_paise - existing.settled_amount_paise;
      const amountToSettle = data.settled_amount_paise ? Math.min(data.settled_amount_paise, outstanding) : outstanding;
      if (amountToSettle <= 0) throw new Error('Settlement amount must be positive');

      await AccountRepository.adjustBalance(data.account_id, amountToSettle);

      const newSettledAmount = existing.settled_amount_paise + amountToSettle;
      const isFullySettled = newSettledAmount >= existing.amount_paise ? 1 : 0;
      const settledDate = data.settled_at || DateIST.toDateString();

      await db.execute(
        `UPDATE split_receivables
         SET settled_amount_paise = ?,
             is_settled = ?,
             settled_at = ?,
             settled_account_id = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND user_id = ?`,
        [newSettledAmount, isFullySettled, settledDate, data.account_id, id, userId]
      );

      return (await this.findById(id, userId))!;
    });
  }

  static async delete(id: string, userId: string): Promise<boolean> {
    return transaction(async () => {
      const existing = await this.findById(id, userId);
      if (!existing) return false;

      if (existing.settled_amount_paise > 0 && existing.settled_account_id) {
        await AccountRepository.adjustBalance(existing.settled_account_id, -existing.settled_amount_paise);
      }

      const db = getDb();
      await db.execute('DELETE FROM split_receivables WHERE id = ? AND user_id = ?', [id, userId]);
      return true;
    });
  }
}
