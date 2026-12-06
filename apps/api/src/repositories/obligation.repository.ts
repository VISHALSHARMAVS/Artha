import { getDb } from '../database/db.js';
import type { Frequency } from '@artha/domain';

export interface ObligationRecord {
  id: string;
  user_id: string;
  account_id: string;
  category_id: string | null;
  title: string;
  amount_paise: number;
  frequency: Frequency;
  due_day_of_month: number;
  is_active: number;
  auto_deduct: number;
  is_credit_card_bill?: number;
  linked_account_id?: string | null;
  statement_balance_paise?: number | null;
  minimum_due_paise?: number | null;
  next_due_date: string;
  last_processed_date: string | null;
  created_at: string;
  // Joins
  account_name?: string;
  category_name?: string;
}

export class ObligationRepository {
  static listAll(userId: string): ObligationRecord[] {
    const db = getDb();
    const rows = db.prepare(`
      SELECT o.*, a.name as account_name, c.name as category_name
      FROM recurring_obligations o
      JOIN accounts a ON a.id = o.account_id
      LEFT JOIN categories c ON c.id = o.category_id
      WHERE o.user_id = ? AND o.is_active = 1
      ORDER BY o.due_day_of_month ASC
    `).all(userId) as unknown as ObligationRecord[];
    return rows;
  }

  static listDueBeforeDate(userId: string, targetDate: string, minDate?: string): ObligationRecord[] {
    const db = getDb();
    const rows = minDate
      ? db.prepare(`
          SELECT o.*, a.name as account_name, c.name as category_name
          FROM recurring_obligations o
          JOIN accounts a ON a.id = o.account_id
          LEFT JOIN categories c ON c.id = o.category_id
          WHERE o.user_id = ? AND o.is_active = 1
            AND o.next_due_date <= ?
            AND (o.last_processed_date IS NULL OR o.last_processed_date < o.next_due_date)
          ORDER BY o.next_due_date ASC
        `).all(userId, targetDate)
      : db.prepare(`
          SELECT o.*, a.name as account_name, c.name as category_name
          FROM recurring_obligations o
          JOIN accounts a ON a.id = o.account_id
          LEFT JOIN categories c ON c.id = o.category_id
          WHERE o.user_id = ? AND o.is_active = 1
            AND o.next_due_date <= ?
            AND (o.last_processed_date IS NULL OR o.last_processed_date < o.next_due_date)
          ORDER BY o.next_due_date ASC
        `).all(userId, targetDate);
    return rows as unknown as ObligationRecord[];
  }

  static create(data: {
    id: string;
    user_id: string;
    account_id: string;
    linked_account_id?: string;
    category_id?: string;
    title: string;
    amount_paise: number;
    frequency?: Frequency;
    due_day_of_month: number;
    next_due_date: string;
    auto_deduct?: boolean;
    is_credit_card_bill?: boolean;
  }): ObligationRecord {
    const db = getDb();
    db.prepare(`
      INSERT INTO recurring_obligations (
        id, user_id, account_id, linked_account_id, category_id, title,
        amount_paise, frequency, due_day_of_month, next_due_date, auto_deduct, is_credit_card_bill
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      data.id,
      data.user_id,
      data.account_id,
      data.linked_account_id || null,
      data.category_id || null,
      data.title,
      data.amount_paise,
      data.frequency || 'MONTHLY',
      data.due_day_of_month,
      data.next_due_date,
      data.auto_deduct ? 1 : 0,
      data.is_credit_card_bill ? 1 : 0
    );

    const rows = this.listAll(data.user_id);
    return rows.find((o) => o.id === data.id)!;
  }

  static markPaidAndAdvance(id: string, userId: string, paidDate: string, nextDueDate: string): void {
    const db = getDb();
    db.prepare(`
      UPDATE recurring_obligations
      SET last_processed_date = ?, next_due_date = ?
      WHERE id = ? AND user_id = ?
    `).run(paidDate, nextDueDate, id, userId);
  }
}
