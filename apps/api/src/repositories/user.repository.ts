import { getDb } from '../database/db.js';

export interface UserRecord {
  id: string;
  email: string;
  full_name: string;
  phone_number?: string | null;
  whatsapp_linked?: number;
  currency_code: string;
  created_at: string;
  updated_at: string;
}

export function normalizePhoneNumber(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 10) return '91' + digits;
  if (digits.length === 11 && digits.startsWith('0')) return '91' + digits.slice(1);
  return digits;
}

export interface UserWithCredentials extends UserRecord {
  password_hash: string;
  password_salt: string;
}

export interface SalaryProfileRecord {
  id: string;
  user_id: string;
  employer_name: string;
  net_monthly_salary_paise: number;
  pay_day_of_month: number;
  income_type?: 'SALARIED' | 'IRREGULAR';
  essential_living_expenses_paise?: number | null;
  emergency_fund_target_paise: number;
  existing_emergency_reserve_paise?: number;
  monthly_emergency_contribution_paise?: number;
  monthly_savings_target_paise: number;
  created_at: string;
  updated_at: string;
}

export class UserRepository {
  static async findById(id: string): Promise<UserRecord | null> {
    const db = getDb();
    const row = await db.queryOne<UserRecord>(
      'SELECT id, email, full_name, phone_number, whatsapp_linked, currency_code, created_at, updated_at FROM users WHERE id = ?',
      [id]
    );
    return row || null;
  }

  static async findAll(): Promise<UserRecord[]> {
    const db = getDb();
    return db.queryAll<UserRecord>(
      'SELECT id, email, full_name, phone_number, whatsapp_linked, currency_code, created_at, updated_at FROM users'
    );
  }

  static async findByEmail(email: string): Promise<UserWithCredentials | null> {
    const db = getDb();
    const row = await db.queryOne<UserWithCredentials>(
      'SELECT * FROM users WHERE LOWER(email) = LOWER(?)',
      [email]
    );
    return row || null;
  }

  static async findByNameOrEmail(query: string): Promise<UserRecord | null> {
    const db = getDb();
    const q = query.trim().toLowerCase();
    if (!q) return null;

    let row = await db.queryOne<UserRecord>(
      'SELECT id, email, full_name, phone_number, whatsapp_linked, currency_code, created_at, updated_at FROM users WHERE LOWER(email) = ?',
      [q]
    );
    if (row) return row;

    row = await db.queryOne<UserRecord>(
      'SELECT id, email, full_name, phone_number, whatsapp_linked, currency_code, created_at, updated_at FROM users WHERE LOWER(full_name) = ?',
      [q]
    );
    if (row) return row;

    row = await db.queryOne<UserRecord>(
      `SELECT id, email, full_name, phone_number, whatsapp_linked, currency_code, created_at, updated_at 
       FROM users 
       WHERE LOWER(full_name) LIKE ? OR LOWER(email) LIKE ? 
       ORDER BY 
         CASE 
           WHEN LOWER(full_name) = ? THEN 1 
           WHEN LOWER(full_name) LIKE ? THEN 2 
           WHEN LOWER(email) LIKE ? THEN 3 
           ELSE 4 
         END,
         created_at DESC
       LIMIT 1`,
      [`%${q}%`, `%${q}%`, q, `${q}%`, `${q}%`]
    );

    return row || null;
  }

  static async findByPhoneNumber(rawPhone: string): Promise<UserRecord | null> {
    const db = getDb();
    const normalized = normalizePhoneNumber(rawPhone);
    if (!normalized) return null;
    const row = await db.queryOne<UserRecord>(
      `SELECT id, email, full_name, phone_number, whatsapp_linked, currency_code, created_at, updated_at
       FROM users WHERE phone_number IN (?, ?) LIMIT 1`,
      [normalized, '+' + normalized]
    );
    return row || null;
  }

  static async linkPhoneNumber(userId: string, rawPhone: string): Promise<UserRecord> {
    const db = getDb();
    const normalized = normalizePhoneNumber(rawPhone);
    const existingOwner = await this.findByPhoneNumber(normalized);
    if (existingOwner && existingOwner.id !== userId) {
      throw new Error('This phone number is already linked to another Artha account.');
    }

    await db.execute(
      `UPDATE users 
       SET phone_number = ?, whatsapp_linked = 1, updated_at = CURRENT_TIMESTAMP 
       WHERE id = ?`,
      [normalized, userId]
    );

    return (await this.findById(userId))!;
  }

  static async create(user: { id: string; email: string; full_name: string; currency_code?: string }): Promise<UserRecord> {
    const db = getDb();
    const currency = user.currency_code || 'INR';
    await db.execute(
      `INSERT INTO users (id, email, full_name, currency_code) VALUES (?, ?, ?, ?)`,
      [user.id, user.email, user.full_name, currency]
    );

    return (await this.findById(user.id))!;
  }

  static async createWithPassword(data: {
    id: string;
    email: string;
    full_name: string;
    password_hash: string;
    password_salt: string;
    currency_code?: string;
  }): Promise<UserRecord> {
    const db = getDb();
    const currency = data.currency_code || 'INR';
    await db.execute(
      `INSERT INTO users (id, email, full_name, password_hash, password_salt, currency_code)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [data.id, data.email.toLowerCase(), data.full_name, data.password_hash, data.password_salt, currency]
    );

    return (await this.findById(data.id))!;
  }

  static async setPassword(id: string, password_hash: string, password_salt: string, full_name?: string): Promise<void> {
    const db = getDb();
    if (full_name && full_name.trim()) {
      await db.execute(
        `UPDATE users SET password_hash = ?, password_salt = ?, full_name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [password_hash, password_salt, full_name.trim(), id]
      );
    } else {
      await db.execute(
        `UPDATE users SET password_hash = ?, password_salt = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [password_hash, password_salt, id]
      );
    }
  }

  static async updateFullName(id: string, full_name: string): Promise<void> {
    const db = getDb();
    await db.execute('UPDATE users SET full_name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [full_name.trim(), id]);
  }

  static async getSalaryProfile(userId: string): Promise<SalaryProfileRecord | null> {
    const db = getDb();
    const row = await db.queryOne<SalaryProfileRecord>(
      'SELECT * FROM salary_profiles WHERE user_id = ?',
      [userId]
    );
    return row || null;
  }

  static async upsertSalaryProfile(profile: {
    id: string;
    user_id: string;
    employer_name: string;
    net_monthly_salary_paise: number;
    pay_day_of_month: number;
    income_type?: 'SALARIED' | 'IRREGULAR';
    essential_living_expenses_paise?: number | null;
    emergency_fund_target_paise?: number;
    existing_emergency_reserve_paise?: number;
    monthly_emergency_contribution_paise?: number;
    monthly_savings_target_paise?: number;
  }): Promise<SalaryProfileRecord> {
    const db = getDb();
    await db.execute(
      `INSERT INTO salary_profiles (
         id, user_id, employer_name, net_monthly_salary_paise, pay_day_of_month,
         income_type, essential_living_expenses_paise, emergency_fund_target_paise,
         existing_emergency_reserve_paise, monthly_emergency_contribution_paise,
         monthly_savings_target_paise, updated_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(user_id) DO UPDATE SET
         employer_name = excluded.employer_name,
         net_monthly_salary_paise = excluded.net_monthly_salary_paise,
         pay_day_of_month = excluded.pay_day_of_month,
         income_type = excluded.income_type,
         essential_living_expenses_paise = excluded.essential_living_expenses_paise,
         emergency_fund_target_paise = excluded.emergency_fund_target_paise,
         existing_emergency_reserve_paise = excluded.existing_emergency_reserve_paise,
         monthly_emergency_contribution_paise = excluded.monthly_emergency_contribution_paise,
         monthly_savings_target_paise = excluded.monthly_savings_target_paise,
         updated_at = CURRENT_TIMESTAMP`,
      [
        profile.id,
        profile.user_id,
        profile.employer_name,
        profile.net_monthly_salary_paise,
        profile.pay_day_of_month,
        profile.income_type || 'SALARIED',
        profile.essential_living_expenses_paise === undefined ? null : profile.essential_living_expenses_paise,
        profile.emergency_fund_target_paise ?? 0,
        profile.existing_emergency_reserve_paise ?? 0,
        profile.monthly_emergency_contribution_paise ?? 0,
        profile.monthly_savings_target_paise ?? 0,
      ]
    );

    return (await this.getSalaryProfile(profile.user_id))!;
  }
}
