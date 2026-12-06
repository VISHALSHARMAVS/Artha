import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseService, getDb, transaction } from './db.js';
import { runMigrations } from './migrations.js';

export interface ArthaBackupSnapshot {
  version: number;
  exportedAt: string;
  dialect: 'sqlite' | 'postgres';
  tables: {
    users: any[];
    accounts: any[];
    categories: any[];
    salary_profiles: any[];
    recurring_obligations: any[];
    transactions: any[];
    budgets: any[];
    loans: any[];
    loan_payments: any[];
    investments: any[];
    net_worth_snapshots: any[];
    split_receivables: any[];
  };
}

export async function exportBackupSnapshot(userId?: string): Promise<ArthaBackupSnapshot> {
  await DatabaseService.ensureInitialized();
  const db = getDb();

  const where = userId ? ' WHERE user_id = ?' : '';
  const userWhere = userId ? ' WHERE id = ?' : '';
  const catWhere = userId ? ' WHERE user_id = ? OR is_system = 1' : '';
  const params = userId ? [userId] : [];

  const [
    users,
    accounts,
    categories,
    salary_profiles,
    recurring_obligations,
    transactions,
    budgets,
    loans,
    loan_payments,
    investments,
    net_worth_snapshots,
    split_receivables,
  ] = await Promise.all([
    db.queryAll(`SELECT id, email, full_name, phone_number, whatsapp_linked, currency_code, created_at, updated_at FROM users${userWhere}`, params),
    db.queryAll(`SELECT * FROM accounts${where}`, params),
    db.queryAll(`SELECT * FROM categories${catWhere}`, params),
    db.queryAll(`SELECT * FROM salary_profiles${where}`, params),
    db.queryAll(`SELECT * FROM recurring_obligations${where}`, params),
    db.queryAll(`SELECT * FROM transactions${where}`, params),
    db.queryAll(`SELECT * FROM budgets${where}`, params),
    db.queryAll(`SELECT * FROM loans${where}`, params),
    db.queryAll(`SELECT * FROM loan_payments${where}`, params),
    db.queryAll(`SELECT * FROM investments${where}`, params),
    db.queryAll(`SELECT * FROM net_worth_snapshots${where}`, params),
    db.queryAll(`SELECT * FROM split_receivables${where}`, params),
  ]);

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    dialect: db.dialect,
    tables: {
      users,
      accounts,
      categories,
      salary_profiles,
      recurring_obligations,
      transactions,
      budgets,
      loans,
      loan_payments,
      investments,
      net_worth_snapshots,
      split_receivables,
    },
  };
}

export async function restoreBackupSnapshot(snapshot: ArthaBackupSnapshot): Promise<{ restoredRows: number }> {
  await DatabaseService.ensureInitialized();
  await runMigrations();
  const db = getDb();
  let restoredRows = 0;

  await transaction(async () => {
    for (const u of snapshot.tables.users) {
      await db.execute(
        `INSERT INTO users (id, email, full_name, phone_number, whatsapp_linked, currency_code, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        [u.id, u.email, u.full_name, u.phone_number ?? null, u.whatsapp_linked ?? 0, u.currency_code ?? 'INR', u.created_at, u.updated_at]
      );
      restoredRows++;
    }

    for (const c of snapshot.tables.categories) {
      await db.execute(
        `INSERT INTO categories (id, user_id, name, type, icon_name, color_hex, parent_id, is_system, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        [c.id, c.user_id ?? null, c.name, c.type, c.icon_name ?? 'tag', c.color_hex ?? '#64748b', c.parent_id ?? null, c.is_system ?? 0, c.created_at]
      );
      restoredRows++;
    }

    for (const a of snapshot.tables.accounts) {
      await db.execute(
        `INSERT INTO accounts (id, user_id, name, account_type, institution_name, account_number_mask, balance_paise, credit_limit_paise, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        [a.id, a.user_id, a.name, a.account_type, a.institution_name ?? '', a.account_number_mask ?? '', a.balance_paise, a.credit_limit_paise ?? 0, a.is_active ?? 1, a.created_at, a.updated_at]
      );
      restoredRows++;
    }

    for (const s of snapshot.tables.salary_profiles) {
      await db.execute(
        `INSERT INTO salary_profiles (id, user_id, employer_name, net_monthly_salary_paise, pay_day_of_month, income_type, essential_living_expenses_paise, emergency_fund_target_paise, existing_emergency_reserve_paise, monthly_emergency_contribution_paise, monthly_savings_target_paise, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        [s.id, s.user_id, s.employer_name, s.net_monthly_salary_paise, s.pay_day_of_month, s.income_type ?? 'SALARIED', s.essential_living_expenses_paise ?? null, s.emergency_fund_target_paise ?? 0, s.existing_emergency_reserve_paise ?? 0, s.monthly_emergency_contribution_paise ?? 0, s.monthly_savings_target_paise ?? 0, s.updated_at]
      );
      restoredRows++;
    }

    for (const o of snapshot.tables.recurring_obligations) {
      await db.execute(
        `INSERT INTO recurring_obligations (id, user_id, account_id, linked_account_id, category_id, title, amount_paise, frequency, due_day_of_month, next_due_date, last_paid_date, is_credit_card_bill, is_active, auto_deduct, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        [o.id, o.user_id, o.account_id ?? null, o.linked_account_id ?? null, o.category_id ?? null, o.title, o.amount_paise, o.frequency ?? 'MONTHLY', o.due_day_of_month ?? null, o.next_due_date, o.last_paid_date ?? null, o.is_credit_card_bill ?? 0, o.is_active ?? 1, o.auto_deduct ?? 0, o.created_at]
      );
      restoredRows++;
    }

    for (const t of snapshot.tables.transactions) {
      await db.execute(
        `INSERT INTO transactions (id, user_id, account_id, destination_account_id, category_id, type, amount_paise, description, notes, transaction_date, is_recurring, is_split, is_refund, personal_share_paise, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        [t.id, t.user_id, t.account_id, t.destination_account_id ?? null, t.category_id ?? null, t.type, t.amount_paise, t.description, t.notes ?? '', t.transaction_date, t.is_recurring ?? 0, t.is_split ?? 0, t.is_refund ?? 0, t.personal_share_paise ?? null, t.created_at, t.updated_at]
      );
      restoredRows++;
    }

    for (const b of snapshot.tables.budgets) {
      await db.execute(
        `INSERT INTO budgets (id, user_id, category_id, limit_paise, month_year, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        [b.id, b.user_id, b.category_id, b.limit_paise, b.month_year, b.created_at, b.updated_at]
      );
      restoredRows++;
    }

    for (const l of snapshot.tables.loans) {
      await db.execute(
        `INSERT INTO loans (id, user_id, account_id, loan_name, lender_name, original_principal_paise, current_outstanding_paise, annual_interest_rate, tenure_months, remaining_months, emi_amount_paise, start_date, first_emi_date, reconciled_at, reconciled_balance_paise, balance_source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        [l.id, l.user_id, l.account_id ?? null, l.loan_name, l.lender_name, l.original_principal_paise, l.current_outstanding_paise, l.annual_interest_rate, l.tenure_months, l.remaining_months, l.emi_amount_paise, l.start_date, l.first_emi_date ?? null, l.reconciled_at ?? null, l.reconciled_balance_paise ?? null, l.balance_source ?? 'ESTIMATED', l.created_at, l.updated_at]
      );
      restoredRows++;
    }

    for (const lp of snapshot.tables.loan_payments) {
      await db.execute(
        `INSERT INTO loan_payments (id, loan_id, user_id, transaction_id, payment_date, amount_paise, principal_paise, interest_paise, payment_type, source, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        [lp.id, lp.loan_id, lp.user_id, lp.transaction_id ?? null, lp.payment_date, lp.amount_paise, lp.principal_paise, lp.interest_paise, lp.payment_type, lp.source ?? 'VERIFIED', lp.notes ?? '', lp.created_at]
      );
      restoredRows++;
    }

    for (const s of snapshot.tables.split_receivables) {
      await db.execute(
        `INSERT INTO split_receivables (id, user_id, transaction_id, friend_name, amount_paise, settled_amount_paise, is_settled, settled_at, settled_account_id, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        [s.id, s.user_id, s.transaction_id, s.friend_name, s.amount_paise, s.settled_amount_paise ?? 0, s.is_settled ?? 0, s.settled_at ?? null, s.settled_account_id ?? null, s.notes ?? '', s.created_at, s.updated_at]
      );
      restoredRows++;
    }
  });

  return { restoredRows };
}

async function main(): Promise<void> {
  const [command, targetFile] = process.argv.slice(2);
  if (!command || !targetFile) {
    console.error('Usage: tsx src/database/backup.ts <export|restore> <file.json>');
    process.exit(1);
  }

  const resolved = path.resolve(process.cwd(), targetFile);
  if (command === 'export') {
    const snapshot = await exportBackupSnapshot();
    await fs.mkdir(path.dirname(resolved), { recursive: true });
    await fs.writeFile(resolved, JSON.stringify(snapshot, null, 2), 'utf8');
    console.log(`Backup exported to ${resolved}`);
  } else if (command === 'restore') {
    const raw = await fs.readFile(resolved, 'utf8');
    const snapshot = JSON.parse(raw) as ArthaBackupSnapshot;
    const { restoredRows } = await restoreBackupSnapshot(snapshot);
    console.log(`Restored ${restoredRows} rows from ${resolved}`);
  } else {
    console.error(`Unknown command: ${command}`);
    process.exit(1);
  }

  await DatabaseService.close();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error('Backup CLI failed:', err);
    process.exit(1);
  });
}
