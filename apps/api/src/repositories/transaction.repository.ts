import { getDb, transaction } from '../database/db.js';
import { AccountRepository } from './account.repository.js';
import { DateIST, type TransactionType, type SplitReceivable } from '@artha/domain';
import crypto from 'node:crypto';

export interface TransactionRecord {
  id: string;
  user_id: string;
  account_id: string;
  destination_account_id: string | null;
  category_id: string | null;
  type: TransactionType;
  amount_paise: number;
  description: string;
  notes: string;
  transaction_date: string;
  is_recurring: number;
  recurring_obligation_id: string | null;
  is_split?: number;
  is_refund?: number;
  personal_share_paise?: number | null;
  created_at: string;
  updated_at: string;
  account_name?: string;
  destination_account_name?: string;
  category_name?: string;
  category_icon?: string;
  category_color?: string;
  splits?: SplitReceivable[];
}

export interface TransactionFilterParams {
  userId: string;
  type?: TransactionType;
  accountId?: string;
  categoryId?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export class TransactionRepository {
  static async findById(id: string, userId: string): Promise<TransactionRecord | null> {
    const db = getDb();
    const row = await db.queryOne<TransactionRecord>(
      `SELECT t.*, 
              a.name as account_name, 
              da.name as destination_account_name,
              c.name as category_name, 
              c.icon_name as category_icon, 
              c.color_hex as category_color
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       LEFT JOIN accounts da ON da.id = t.destination_account_id
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.id = ? AND t.user_id = ?`,
      [id, userId]
    );

    if (row && row.is_split) {
      row.splits = await db.queryAll<SplitReceivable>(
        `SELECT * FROM split_receivables WHERE transaction_id = ? ORDER BY created_at ASC`,
        [row.id]
      );
    }

    return row || null;
  }

  static async findLatestByUserId(userId: string): Promise<TransactionRecord | null> {
    const db = getDb();
    const row = await db.queryOne<TransactionRecord>(
      `SELECT t.*, 
              a.name as account_name, 
              da.name as destination_account_name,
              c.name as category_name, 
              c.icon_name as category_icon, 
              c.color_hex as category_color
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       LEFT JOIN accounts da ON da.id = t.destination_account_id
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.user_id = ?
       ORDER BY t.created_at DESC, t.rowid DESC
       LIMIT 1`,
      [userId]
    );

    if (row && row.is_split) {
      row.splits = await db.queryAll<SplitReceivable>(
        `SELECT * FROM split_receivables WHERE transaction_id = ? ORDER BY created_at ASC`,
        [row.id]
      );
    }

    return row || null;
  }

  static async list(params: TransactionFilterParams): Promise<{ transactions: TransactionRecord[]; total: number }> {
    const db = getDb();
    const conditions: string[] = ['t.user_id = ?'];
    const sqlParams: any[] = [params.userId];

    if (params.type) { conditions.push('t.type = ?'); sqlParams.push(params.type); }
    if (params.accountId) {
      conditions.push('(t.account_id = ? OR t.destination_account_id = ?)');
      sqlParams.push(params.accountId, params.accountId);
    }
    if (params.categoryId) { conditions.push('t.category_id = ?'); sqlParams.push(params.categoryId); }
    if (params.startDate) { conditions.push('t.transaction_date >= ?'); sqlParams.push(params.startDate); }
    if (params.endDate) { conditions.push('t.transaction_date <= ?'); sqlParams.push(params.endDate); }
    if (params.search && params.search.trim()) {
      conditions.push('(LOWER(t.description) LIKE LOWER(?) OR LOWER(t.notes) LIKE LOWER(?))');
      const wild = `%${params.search.trim()}%`;
      sqlParams.push(wild, wild);
    }

    const whereClause = conditions.join(' AND ');
    const countRow = await db.queryOne<{ cnt: number }>(
      `SELECT COUNT(*) as cnt FROM transactions t WHERE ${whereClause}`,
      sqlParams
    );
    const total = Number(countRow?.cnt ?? 0);

    const page = Math.max(1, params.page || 1);
    const limit = Math.max(1, Math.min(100, params.limit || 20));
    const offset = (page - 1) * limit;

    const rows = await db.queryAll<TransactionRecord>(
      `SELECT t.*, 
              a.name as account_name, 
              da.name as destination_account_name,
              c.name as category_name, 
              c.icon_name as category_icon, 
              c.color_hex as category_color
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       LEFT JOIN accounts da ON da.id = t.destination_account_id
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE ${whereClause}
       ORDER BY t.transaction_date DESC, t.created_at DESC, t.rowid DESC
       LIMIT ? OFFSET ?`,
      [...sqlParams, limit, offset]
    );

    const splitRows = rows.filter((row) => row.is_split);
    if (splitRows.length) {
      const byId = new Map(splitRows.map((row) => [row.id, row]));
      for (const row of splitRows) row.splits = [];
      const placeholders = splitRows.map(() => '?').join(', ');
      const splits = await db.queryAll<SplitReceivable>(
        `SELECT * FROM split_receivables WHERE transaction_id IN (${placeholders}) ORDER BY created_at ASC`,
        Array.from(byId.keys())
      );
      for (const split of splits) byId.get(split.transaction_id)?.splits?.push(split);
    }

    return { transactions: rows, total };
  }

  static async create(data: {
    id: string;
    user_id: string;
    account_id: string;
    destination_account_id?: string;
    category_id?: string;
    type: TransactionType;
    amount_paise: number;
    description: string;
    notes?: string;
    transaction_date: string;
    is_recurring?: number;
    recurring_obligation_id?: string;
    is_split?: boolean;
    is_refund?: boolean;
    personal_share_paise?: number;
    splits?: Array<{ friend_name: string; amount_paise: number; notes?: string }>;
  }): Promise<TransactionRecord> {
    return transaction(async () => {
      const db = getDb();
      const isSplitNum = data.is_split ? 1 : 0;
      const isRefundNum = data.is_refund ? 1 : 0;
      const personalShare = data.is_split ? (data.personal_share_paise ?? data.amount_paise) : null;

      await db.execute(
        `INSERT INTO transactions (
           id, user_id, account_id, destination_account_id, category_id,
           type, amount_paise, description, notes, transaction_date,
           is_recurring, recurring_obligation_id, is_split, is_refund, personal_share_paise
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          data.id,
          data.user_id,
          data.account_id,
          data.destination_account_id || null,
          data.category_id || null,
          data.type,
          data.amount_paise,
          data.description,
          data.notes || '',
          data.transaction_date,
          data.is_recurring || 0,
          data.recurring_obligation_id || null,
          isSplitNum,
          isRefundNum,
          personalShare,
        ]
      );

      if (data.is_split && data.splits && data.splits.length > 0) {
        for (const s of data.splits) {
          const splitId = `split_${crypto.randomUUID().slice(0, 10)}`;
          await db.execute(
            `INSERT INTO split_receivables (id, user_id, transaction_id, friend_name, amount_paise, notes)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [splitId, data.user_id, data.id, s.friend_name.trim(), s.amount_paise, s.notes || '']
          );
        }
      }

      if (data.type === 'INCOME') {
        await AccountRepository.adjustBalance(data.account_id, data.amount_paise);
      } else if (data.type === 'EXPENSE') {
        await AccountRepository.adjustBalance(data.account_id, -data.amount_paise);
      } else if (data.type === 'TRANSFER') {
        if (!data.destination_account_id) throw new Error('Transfer requires destination_account_id');
        await AccountRepository.adjustBalance(data.account_id, -data.amount_paise);
        await AccountRepository.adjustBalance(data.destination_account_id, data.amount_paise);
      }

      return (await this.findById(data.id, data.user_id))!;
    });
  }

  static async update(id: string, userId: string, data: {
    account_id?: string;
    destination_account_id?: string | null;
    category_id?: string | null;
    type?: TransactionType;
    amount_paise?: number;
    description?: string;
    notes?: string | null;
    transaction_date?: string;
    is_split?: boolean;
    is_refund?: boolean;
    personal_share_paise?: number | null;
    splits?: Array<{ id?: string; friend_name: string; amount_paise: number; notes?: string }>;
  }): Promise<TransactionRecord> {
    return transaction(async () => {
      const existing = await this.findById(id, userId);
      if (!existing) throw new Error('Transaction not found');

      const db = getDb();

      if (existing.type === 'INCOME') {
        await AccountRepository.adjustBalance(existing.account_id, -existing.amount_paise);
      } else if (existing.type === 'EXPENSE') {
        await AccountRepository.adjustBalance(existing.account_id, existing.amount_paise);
      } else if (existing.type === 'TRANSFER' && existing.destination_account_id) {
        await AccountRepository.adjustBalance(existing.account_id, existing.amount_paise);
        await AccountRepository.adjustBalance(existing.destination_account_id, -existing.amount_paise);
      }

      const newType = data.type ?? existing.type;
      const newAccountId = data.account_id ?? existing.account_id;
      const newDestAccountId = data.destination_account_id !== undefined ? data.destination_account_id : existing.destination_account_id;
      const newCategoryId = data.category_id !== undefined ? data.category_id : existing.category_id;
      const newAmountPaise = data.amount_paise ?? existing.amount_paise;
      const newDescription = data.description ?? existing.description;
      const newNotes = data.notes !== undefined ? (data.notes || '') : existing.notes;
      const newDate = data.transaction_date ?? existing.transaction_date;
      const newIsSplit = data.is_split !== undefined ? (data.is_split ? 1 : 0) : (existing.is_split || 0);
      const newIsRefund = data.is_refund !== undefined ? (data.is_refund ? 1 : 0) : (existing.is_refund || 0);
      const newPersonalShare = data.personal_share_paise !== undefined ? data.personal_share_paise : existing.personal_share_paise;

      if (newType === 'TRANSFER' && (!newDestAccountId || newDestAccountId === newAccountId)) {
        throw new Error('Transfer requires a distinct destination account');
      }

      if (newType === 'INCOME') {
        await AccountRepository.adjustBalance(newAccountId, newAmountPaise);
      } else if (newType === 'EXPENSE') {
        await AccountRepository.adjustBalance(newAccountId, -newAmountPaise);
      } else if (newType === 'TRANSFER') {
        await AccountRepository.adjustBalance(newAccountId, -newAmountPaise);
        await AccountRepository.adjustBalance(newDestAccountId!, newAmountPaise);
      }

      await db.execute(
        `UPDATE transactions
         SET account_id = ?,
             destination_account_id = ?,
             category_id = ?,
             type = ?,
             amount_paise = ?,
             description = ?,
             notes = ?,
             transaction_date = ?,
             is_split = ?,
             is_refund = ?,
             personal_share_paise = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND user_id = ?`,
        [
          newAccountId,
          newDestAccountId,
          newCategoryId,
          newType,
          newAmountPaise,
          newDescription,
          newNotes,
          newDate,
          newIsSplit,
          newIsRefund,
          newPersonalShare ?? null,
          id,
          userId,
        ]
      );

      if (data.splits !== undefined) {
        await db.execute('DELETE FROM split_receivables WHERE transaction_id = ? AND is_settled = 0', [id]);
        if (data.splits && data.splits.length > 0) {
          for (const s of data.splits) {
            const splitId = s.id || `split_${crypto.randomUUID().slice(0, 10)}`;
            await db.execute(
              `INSERT INTO split_receivables (id, user_id, transaction_id, friend_name, amount_paise, notes)
               VALUES (?, ?, ?, ?, ?, ?)`,
              [splitId, userId, id, s.friend_name.trim(), s.amount_paise, s.notes || '']
            );
          }
        }
      }

      return (await this.findById(id, userId))!;
    });
  }

  static async delete(id: string, userId: string): Promise<boolean> {
    return transaction(async () => {
      const existing = await this.findById(id, userId);
      if (!existing) return false;

      const db = getDb();

      if (existing.type === 'INCOME') {
        await AccountRepository.adjustBalance(existing.account_id, -existing.amount_paise);
      } else if (existing.type === 'EXPENSE') {
        await AccountRepository.adjustBalance(existing.account_id, existing.amount_paise);
      } else if (existing.type === 'TRANSFER' && existing.destination_account_id) {
        await AccountRepository.adjustBalance(existing.account_id, existing.amount_paise);
        await AccountRepository.adjustBalance(existing.destination_account_id, -existing.amount_paise);
      }

      await db.execute('DELETE FROM transactions WHERE id = ? AND user_id = ?', [id, userId]);
      return true;
    });
  }

  static async getMonthTotals(userId: string, monthYear: string): Promise<{ incomePaise: number; expensePaise: number }> {
    const db = getDb();
    const start = `${monthYear}-01`;
    const end = DateIST.getLastDayOfMonth(monthYear);

    const incomeRow = await db.queryOne<{ total: number }>(
      `SELECT COALESCE(SUM(amount_paise), 0) as total
       FROM transactions
       WHERE user_id = ? AND type = 'INCOME' AND COALESCE(is_refund, 0) = 0 AND transaction_date >= ? AND transaction_date <= ?`,
      [userId, start, end]
    );

    const expenseRow = await db.queryOne<{ total: number }>(
      `SELECT COALESCE(SUM(
         CASE
           WHEN type = 'EXPENSE' THEN COALESCE(personal_share_paise, amount_paise)
           WHEN type = 'INCOME' AND COALESCE(is_refund, 0) = 1 THEN -amount_paise
           ELSE 0
         END
       ), 0) as total
       FROM transactions
       WHERE user_id = ? AND transaction_date >= ? AND transaction_date <= ?`,
      [userId, start, end]
    );

    return {
      incomePaise: Number(incomeRow?.total ?? 0),
      expensePaise: Math.max(0, Number(expenseRow?.total ?? 0)),
    };
  }

  static async getMonthEssentialAndDiscretionarySpend(
    userId: string,
    monthYear: string
  ): Promise<{ essentialSpentPaise: number; discretionarySpentPaise: number }> {
    const db = getDb();
    const start = `${monthYear}-01`;
    const end = DateIST.getLastDayOfMonth(monthYear);

    const rows = await db.queryAll<{
      category_name: string | null;
      type: string;
      is_refund: number;
      effective_paise: number;
    }>(
      `SELECT
         c.name as category_name,
         t.type,
         COALESCE(t.is_refund, 0) as is_refund,
         COALESCE(t.personal_share_paise, t.amount_paise) as effective_paise
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.user_id = ?
         AND (t.type = 'EXPENSE' OR (t.type = 'INCOME' AND COALESCE(t.is_refund, 0) = 1))
         AND t.transaction_date >= ? AND t.transaction_date <= ?`,
      [userId, start, end]
    );

    const essentialCategories = new Set([
      'Housing',
      'Groceries',
      'Bills & Utilities',
      'Health & Wellness',
      'Transportation',
      'Debt & EMI',
    ]);

    let essentialSpentPaise = 0;
    let discretionarySpentPaise = 0;

    for (const r of rows) {
      const signed = r.type === 'INCOME' && r.is_refund ? -r.effective_paise : r.effective_paise;
      if (r.category_name && essentialCategories.has(r.category_name)) {
        essentialSpentPaise += signed;
      } else {
        discretionarySpentPaise += signed;
      }
    }

    return {
      essentialSpentPaise: Math.max(0, essentialSpentPaise),
      discretionarySpentPaise: Math.max(0, discretionarySpentPaise),
    };
  }

  static async getCategorySpending(userId: string, monthYear: string): Promise<Array<{
    categoryId: string;
    categoryName: string;
    iconName: string;
    colorHex: string;
    totalPaise: number;
    transactionCount: number;
  }>> {
    const db = getDb();
    const start = `${monthYear}-01`;
    const end = DateIST.getLastDayOfMonth(monthYear);

    return db.queryAll(
      `SELECT 
         c.id as "categoryId",
         c.name as "categoryName",
         c.icon_name as "iconName",
         c.color_hex as "colorHex",
         SUM(COALESCE(t.personal_share_paise, t.amount_paise)) as "totalPaise",
         COUNT(t.id) as "transactionCount"
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
       WHERE t.user_id = ? AND t.type = 'EXPENSE' AND t.transaction_date >= ? AND t.transaction_date <= ?
       GROUP BY c.id
       ORDER BY "totalPaise" DESC`,
      [userId, start, end]
    );
  }
}
