import { getDb, transaction } from './db.js';
import { DEFAULT_USER_ID } from '../middleware/auth.js';
import { Security } from '../lib/security.js';
import { DateIST } from '@artha/domain';

export async function seedSystemCategories(): Promise<void> {
  const db = getDb();
  const categories = [
    { id: 'cat_inc_salary', name: 'Salary & Income', type: 'INCOME', icon_name: 'Briefcase', color_hex: '#059669', is_system: 1 },
    { id: 'cat_inc_invest', name: 'Investment Returns', type: 'INCOME', icon_name: 'TrendingUp', color_hex: '#0284C7', is_system: 1 },
    { id: 'cat_inc_freelance', name: 'Consulting & Freelance', type: 'INCOME', icon_name: 'Laptop', color_hex: '#6366F1', is_system: 1 },
    { id: 'cat_exp_housing', name: 'Housing', type: 'EXPENSE', icon_name: 'Home', color_hex: '#475569', is_system: 1 },
    { id: 'cat_exp_groceries', name: 'Groceries', type: 'EXPENSE', icon_name: 'ShoppingBag', color_hex: '#16A34A', is_system: 1 },
    { id: 'cat_exp_dining', name: 'Food & Dining', type: 'EXPENSE', icon_name: 'Utensils', color_hex: '#EA580C', is_system: 1 },
    { id: 'cat_exp_transport', name: 'Transportation', type: 'EXPENSE', icon_name: 'Car', color_hex: '#2563EB', is_system: 1 },
    { id: 'cat_exp_utilities', name: 'Bills & Utilities', type: 'EXPENSE', icon_name: 'Zap', color_hex: '#D97706', is_system: 1 },
    { id: 'cat_exp_health', name: 'Health & Wellness', type: 'EXPENSE', icon_name: 'HeartPulse', color_hex: '#E11D48', is_system: 1 },
    { id: 'cat_exp_entertainment', name: 'Entertainment', type: 'EXPENSE', icon_name: 'Film', color_hex: '#9333EA', is_system: 1 },
    { id: 'cat_exp_shopping', name: 'Shopping', type: 'EXPENSE', icon_name: 'Package', color_hex: '#0D9488', is_system: 1 },
    { id: 'cat_exp_emi', name: 'Debt & EMI', type: 'EXPENSE', icon_name: 'Landmark', color_hex: '#DC2626', is_system: 1 },
    { id: 'cat_exp_misc', name: 'Other Expenses', type: 'EXPENSE', icon_name: 'MoreHorizontal', color_hex: '#64748B', is_system: 1 },
  ];

  for (const c of categories) {
    await db.execute(
      `INSERT INTO categories (id, user_id, name, type, icon_name, color_hex, is_system)
       VALUES (?, NULL, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO NOTHING`,
      [c.id, c.name, c.type, c.icon_name, c.color_hex, c.is_system]
    );
  }
}

export async function runSeed(): Promise<void> {
  console.log('🌱 Starting Artha demo data seed...');
  const db = getDb();

  await transaction(async () => {
    await seedSystemCategories();

    const { hash, salt } = Security.hashPassword('Demo@1234');
    const defaultPhone = process.env.WHATSAPP_DEFAULT_PHONE || process.env.DEFAULT_PHONE_NUMBER || null;

    await db.execute(
      `INSERT INTO users (id, email, full_name, password_hash, password_salt, currency_code, phone_number, whatsapp_linked)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         full_name = excluded.full_name,
         currency_code = excluded.currency_code`,
      [DEFAULT_USER_ID, 'aditya@artha.internal', 'Aditya Sharma', hash, salt, 'INR', defaultPhone, defaultPhone ? 1 : 0]
    );

    await db.execute(
      `INSERT INTO salary_profiles (
         id, user_id, employer_name, net_monthly_salary_paise,
         pay_day_of_month, essential_living_expenses_paise,
         emergency_fund_target_paise, existing_emergency_reserve_paise, monthly_savings_target_paise
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET
         employer_name = excluded.employer_name,
         net_monthly_salary_paise = excluded.net_monthly_salary_paise`,
      ['sal_demo', DEFAULT_USER_ID, 'Razorpay Technologies', 24500000, 1, 5500000, 15000000, 15000000, 5000000]
    );

    const accounts = [
      { id: 'acc_hdfc_sal', name: 'HDFC Corporate Salary', type: 'SAVINGS', inst: 'HDFC Bank', mask: '•••• 4921', balance: 34850000, limit: 0 },
      { id: 'acc_icici_emg', name: 'ICICI Emergency Reserve', type: 'SAVINGS', inst: 'ICICI Bank', mask: '•••• 1083', balance: 25000000, limit: 0 },
      { id: 'acc_axis_cc', name: 'Axis Olympus Credit Card', type: 'CREDIT_CARD', inst: 'Axis Bank', mask: '•••• 8820', balance: -4250000, limit: 50000000 },
      { id: 'acc_cash', name: 'Physical Cash Wallet', type: 'CASH', inst: 'Cash Reserve', mask: 'CASH', balance: 1450000, limit: 0 },
    ];

    for (const a of accounts) {
      await db.execute(
        `INSERT INTO accounts (id, user_id, name, account_type, institution_name, account_number_mask, balance_paise, credit_limit_paise)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        [a.id, DEFAULT_USER_ID, a.name, a.type, a.inst, a.mask, a.balance, a.limit]
      );
    }

    const mPrefix = DateIST.toMonthYear();
    const nextMonth = DateIST.addMonthsClamped(`${mPrefix}-01`, 1).slice(0, 7);
    const obligations = [
      { id: 'obl_rent', title: 'Apartment Rent (Indiranagar)', amount: 4800000, day: 5, date: `${nextMonth}-05`, cat: 'cat_exp_housing', acc: 'acc_hdfc_sal' },
      { id: 'obl_home_loan', title: 'SBI Home Loan EMI', amount: 4250000, day: 7, date: `${nextMonth}-07`, cat: 'cat_exp_emi', acc: 'acc_hdfc_sal' },
      { id: 'obl_bescom', title: 'Bescom Electricity Bill', amount: 380000, day: 14, date: `${nextMonth}-14`, cat: 'cat_exp_utilities', acc: 'acc_hdfc_sal' },
      { id: 'obl_jio', title: 'JioFiber 1Gbps Broadband', amount: 149900, day: 18, date: `${nextMonth}-18`, cat: 'cat_exp_utilities', acc: 'acc_hdfc_sal' },
      { id: 'obl_gym', title: 'Cult.fit Fitness Membership', amount: 175000, day: 22, date: `${mPrefix}-22`, cat: 'cat_exp_health', acc: 'acc_hdfc_sal' },
      { id: 'obl_netflix', title: 'Netflix 4K Family Plan', amount: 64900, day: 28, date: `${mPrefix}-28`, cat: 'cat_exp_entertainment', acc: 'acc_axis_cc' },
    ];

    for (const o of obligations) {
      await db.execute(
        `INSERT INTO recurring_obligations (
           id, user_id, account_id, category_id, title, amount_paise, frequency, due_day_of_month, next_due_date, auto_deduct
         )
         VALUES (?, ?, ?, ?, ?, ?, 'MONTHLY', ?, ?, 1)
         ON CONFLICT (id) DO NOTHING`,
        [o.id, DEFAULT_USER_ID, o.acc, o.cat, o.title, o.amount, o.day, o.date]
      );
    }

    const transactions = [
      { id: 'tx_demo_sal', acc: 'acc_hdfc_sal', dest: null, cat: 'cat_inc_salary', type: 'INCOME', amount: 24500000, desc: 'Razorpay Payroll Salary Credit', date: `${mPrefix}-01` },
      { id: 'tx_demo_rent', acc: 'acc_hdfc_sal', dest: null, cat: 'cat_exp_housing', type: 'EXPENSE', amount: 4800000, desc: 'Indiranagar Apartment Monthly Rent', date: `${mPrefix}-05` },
      { id: 'tx_demo_emi', acc: 'acc_hdfc_sal', dest: null, cat: 'cat_exp_emi', type: 'EXPENSE', amount: 4250000, desc: 'SBI Home Loan Monthly EMI', date: `${mPrefix}-07` },
      { id: 'tx_demo_groc1', acc: 'acc_hdfc_sal', dest: null, cat: 'cat_exp_groceries', type: 'EXPENSE', amount: 485000, desc: 'Zepto & BigBasket Groceries', date: `${mPrefix}-09` },
      { id: 'tx_demo_dine1', acc: 'acc_axis_cc', dest: null, cat: 'cat_exp_dining', type: 'EXPENSE', amount: 245000, desc: 'Third Wave Coffee & Toit Brewpub', date: `${mPrefix}-11` },
      { id: 'tx_demo_uber', acc: 'acc_axis_cc', dest: null, cat: 'cat_exp_transport', type: 'EXPENSE', amount: 185000, desc: 'Uber & Airport Shuttle Rides', date: `${mPrefix}-13` },
      { id: 'tx_demo_elec', acc: 'acc_hdfc_sal', dest: null, cat: 'cat_exp_utilities', type: 'EXPENSE', amount: 380000, desc: 'BESCOM Electricity & Power Bill', date: `${mPrefix}-14` },
      { id: 'tx_demo_trf1', acc: 'acc_hdfc_sal', dest: 'acc_icici_emg', cat: null, type: 'TRANSFER', amount: 3500000, desc: 'Emergency Reserve Monthly Sweep', date: `${mPrefix}-15` },
      { id: 'tx_demo_shop1', acc: 'acc_axis_cc', dest: null, cat: 'cat_exp_shopping', type: 'EXPENSE', amount: 685000, desc: 'Uniqlo & Amazon Prime Home Order', date: `${mPrefix}-17` },
      { id: 'tx_demo_dine2', acc: 'acc_axis_cc', dest: null, cat: 'cat_exp_dining', type: 'EXPENSE', amount: 56000, desc: 'Third Wave Coffee Roasters', date: `${mPrefix}-21` },
    ];

    for (const t of transactions) {
      await db.execute(
        `INSERT INTO transactions (
           id, user_id, account_id, destination_account_id, category_id,
           type, amount_paise, description, notes, transaction_date
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?)
         ON CONFLICT (id) DO NOTHING`,
        [t.id, DEFAULT_USER_ID, t.acc, t.dest, t.cat, t.type, t.amount, t.desc, t.date]
      );
    }

    const budgets = [
      { id: 'bgt_dining', cat: 'cat_exp_dining', limit: 2000000 },
      { id: 'bgt_groceries', cat: 'cat_exp_groceries', limit: 2500000 },
      { id: 'bgt_transport', cat: 'cat_exp_transport', limit: 1200000 },
      { id: 'bgt_shopping', cat: 'cat_exp_shopping', limit: 1500000 },
      { id: 'bgt_entertainment', cat: 'cat_exp_entertainment', limit: 800000 },
    ];

    for (const b of budgets) {
      await db.execute(
        `INSERT INTO budgets (id, user_id, category_id, limit_paise, month_year)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        [b.id, DEFAULT_USER_ID, b.cat, b.limit, mPrefix]
      );
    }

    await db.execute(
      `INSERT INTO loans (
         id, user_id, account_id, loan_name, lender_name,
         original_principal_paise, current_outstanding_paise,
         annual_interest_rate, tenure_months, remaining_months,
         emi_amount_paise, start_date, first_emi_date
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO NOTHING`,
      ['loan_sbi_home', DEFAULT_USER_ID, 'acc_hdfc_sal', 'SBI Privilege Home Loan', 'State Bank of India', 450000000, 385000000, 8.4, 240, 178, 4250000, '2021-08-01', '2021-09-07']
    );

    const investments = [
      { id: 'inv_ppfc', name: 'Parag Parikh Flexi Cap Fund', class: 'MUTUAL_FUND', inv: 18000000, cur: 26500000 },
      { id: 'inv_nifty', name: 'UTI Nifty 50 Index Fund', class: 'MUTUAL_FUND', inv: 24000000, cur: 31200000 },
      { id: 'inv_sgb', name: 'RBI Sovereign Gold Bond 2028', class: 'GOLD', inv: 5000000, cur: 8400000 },
      { id: 'inv_epf', name: 'Employees Provident Fund (EPF)', class: 'EPF', inv: 42000000, cur: 48500000 },
    ];

    for (const inv of investments) {
      await db.execute(
        `INSERT INTO investments (id, user_id, name, asset_class, invested_amount_paise, current_value_paise, last_updated_date)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        [inv.id, DEFAULT_USER_ID, inv.name, inv.class, inv.inv, inv.cur, `${mPrefix}-15`]
      );
    }

    console.log('✅ Institutional seed completed successfully.');
  });
}

if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  runSeed().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}
