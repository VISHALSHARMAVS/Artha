import { getDb } from '../database/db.js';

export interface LoanRecord {
  id: string;
  user_id: string;
  account_id: string | null;
  loan_name: string;
  lender_name: string;
  original_principal_paise: number;
  current_outstanding_paise: number;
  annual_interest_rate: number;
  tenure_months: number;
  remaining_months: number;
  emi_amount_paise: number;
  start_date: string;
  first_emi_date?: string | null;
  reconciled_at?: string | null;
  reconciled_balance_paise?: number | null;
  balance_source?: 'ESTIMATED' | 'RECONCILED' | 'STATEMENT';
  created_at: string;
  updated_at?: string;
  // Joins
  account_name?: string;
}

export interface LoanPaymentRecord {
  id: string;
  loan_id: string;
  user_id: string;
  transaction_id: string | null;
  payment_date: string;
  amount_paise: number;
  principal_paise: number;
  interest_paise: number;
  payment_type: 'EMI' | 'PREPAYMENT' | 'MISSED' | 'RECONCILIATION';
  source: 'VERIFIED' | 'ESTIMATED';
  notes: string;
  created_at: string;
}

export class LoanRepository {
  static listForUser(userId: string): LoanRecord[] {
    const db = getDb();
    const rows = db.prepare(`
      SELECT l.*, a.name as account_name
      FROM loans l
      LEFT JOIN accounts a ON a.id = l.account_id
      WHERE l.user_id = ?
      ORDER BY l.created_at DESC
    `).all(userId) as unknown as LoanRecord[];
    return rows;
  }

  static findById(id: string, userId: string): LoanRecord | null {
    const db = getDb();
    const row = db.prepare(`
      SELECT l.*, a.name as account_name
      FROM loans l
      LEFT JOIN accounts a ON a.id = l.account_id
      WHERE l.id = ? AND l.user_id = ?
    `).get(id, userId) as unknown as LoanRecord | undefined;
    return row || null;
  }

  static create(data: {
    id: string;
    user_id: string;
    account_id?: string;
    loan_name: string;
    lender_name: string;
    original_principal_paise: number;
    current_outstanding_paise?: number;
    annual_interest_rate: number;
    tenure_months: number;
    remaining_months?: number;
    emi_amount_paise: number;
    start_date: string;
    first_emi_date?: string;
    reconciled_at?: string;
    reconciled_balance_paise?: number;
    balance_source?: 'ESTIMATED' | 'RECONCILED' | 'STATEMENT';
  }): LoanRecord {
    const db = getDb();
    const outstanding = data.current_outstanding_paise ?? data.original_principal_paise;
    const remaining = data.remaining_months ?? data.tenure_months;

    db.prepare(`
      INSERT INTO loans (
        id, user_id, account_id, loan_name, lender_name,
        original_principal_paise, current_outstanding_paise,
        annual_interest_rate, tenure_months, remaining_months,
        emi_amount_paise, start_date, first_emi_date,
        reconciled_at, reconciled_balance_paise, balance_source
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      data.id,
      data.user_id,
      data.account_id || null,
      data.loan_name,
      data.lender_name,
      data.original_principal_paise,
      outstanding,
      data.annual_interest_rate,
      data.tenure_months,
      remaining,
      data.emi_amount_paise,
      data.start_date,
      data.first_emi_date || null,
      data.reconciled_at || null,
      data.reconciled_balance_paise ?? null,
      data.balance_source || 'ESTIMATED'
    );

    return this.findById(data.id, data.user_id)!;
  }

  static update(id: string, userId: string, data: Partial<{
    loan_name: string;
    lender_name: string;
    account_id: string | null;
    annual_interest_rate: number;
    current_outstanding_paise: number;
    remaining_months: number;
    emi_amount_paise: number;
    first_emi_date: string | null;
    reconciled_at: string | null;
    reconciled_balance_paise: number | null;
    balance_source: 'ESTIMATED' | 'RECONCILED' | 'STATEMENT';
  }>): LoanRecord | null {
    const db = getDb();
    const updates: string[] = [];
    const params: any[] = [];

    if (data.loan_name !== undefined) { updates.push('loan_name = ?'); params.push(data.loan_name); }
    if (data.lender_name !== undefined) { updates.push('lender_name = ?'); params.push(data.lender_name); }
    if (data.account_id !== undefined) { updates.push('account_id = ?'); params.push(data.account_id); }
    if (data.annual_interest_rate !== undefined) { updates.push('annual_interest_rate = ?'); params.push(data.annual_interest_rate); }
    if (data.current_outstanding_paise !== undefined) { updates.push('current_outstanding_paise = ?'); params.push(data.current_outstanding_paise); }
    if (data.remaining_months !== undefined) { updates.push('remaining_months = ?'); params.push(data.remaining_months); }
    if (data.emi_amount_paise !== undefined) { updates.push('emi_amount_paise = ?'); params.push(data.emi_amount_paise); }
    if (data.first_emi_date !== undefined) { updates.push('first_emi_date = ?'); params.push(data.first_emi_date); }
    if (data.reconciled_at !== undefined) { updates.push('reconciled_at = ?'); params.push(data.reconciled_at); }
    if (data.reconciled_balance_paise !== undefined) { updates.push('reconciled_balance_paise = ?'); params.push(data.reconciled_balance_paise); }
    if (data.balance_source !== undefined) { updates.push('balance_source = ?'); params.push(data.balance_source); }

    if (updates.length > 0) {
      updates.push('updated_at = CURRENT_TIMESTAMP');
      params.push(id, userId);
      db.prepare(`UPDATE loans SET ${updates.join(', ')} WHERE id = ? AND user_id = ?`).run(...params);
    }

    return this.findById(id, userId);
  }

  static listPayments(loanId: string, userId: string): LoanPaymentRecord[] {
    const db = getDb();
    return db.prepare(`
      SELECT * FROM loan_payments
      WHERE loan_id = ? AND user_id = ?
      ORDER BY payment_date DESC, created_at DESC
    `).all(loanId, userId) as unknown as LoanPaymentRecord[];
  }

  static hasPaymentOnDate(loanId: string, userId: string, paymentDate: string, paymentType: string): boolean {
    const db = getDb();
    const row = db.prepare(`
      SELECT id FROM loan_payments
      WHERE loan_id = ? AND user_id = ? AND payment_date = ? AND payment_type = ?
      LIMIT 1
    `).get(loanId, userId, paymentDate, paymentType);
    return Boolean(row);
  }

  static recordPayment(data: {
    id: string;
    loan_id: string;
    user_id: string;
    transaction_id?: string | null;
    payment_date: string;
    amount_paise: number;
    principal_paise: number;
    interest_paise: number;
    payment_type: 'EMI' | 'PREPAYMENT' | 'MISSED' | 'RECONCILIATION';
    source: 'VERIFIED' | 'ESTIMATED';
    notes?: string;
  }): LoanPaymentRecord {
    const db = getDb();
    db.prepare(`
      INSERT INTO loan_payments (
        id, loan_id, user_id, transaction_id, payment_date,
        amount_paise, principal_paise, interest_paise,
        payment_type, source, notes
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      data.id,
      data.loan_id,
      data.user_id,
      data.transaction_id || null,
      data.payment_date,
      data.amount_paise,
      data.principal_paise,
      data.interest_paise,
      data.payment_type,
      data.source,
      data.notes || ''
    );
    return db.prepare('SELECT * FROM loan_payments WHERE id = ?').get(data.id) as unknown as LoanPaymentRecord;
  }
}
