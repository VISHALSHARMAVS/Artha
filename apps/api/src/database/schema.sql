-- Artha Institutional Database DDL
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    phone_number TEXT UNIQUE,
    whatsapp_linked INTEGER DEFAULT 0 CHECK(whatsapp_linked IN (0, 1)),
    password_hash TEXT DEFAULT '',
    password_salt TEXT DEFAULT '',
    currency_code TEXT DEFAULT 'INR' NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users(lower(email));
CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone_number);

CREATE TABLE IF NOT EXISTS whatsapp_link_challenges (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    phone_number TEXT NOT NULL UNIQUE,
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts >= 0),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_whatsapp_link_challenges_user ON whatsapp_link_challenges(user_id);

CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    account_type TEXT NOT NULL CHECK(account_type IN ('SAVINGS', 'CHECKING', 'CREDIT_CARD', 'CASH', 'INVESTMENT', 'LOAN')),
    institution_name TEXT DEFAULT '',
    account_number_mask TEXT DEFAULT '',
    balance_paise INTEGER NOT NULL DEFAULT 0,
    credit_limit_paise INTEGER DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_accounts_user ON accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_accounts_type ON accounts(user_id, account_type);

CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('INCOME', 'EXPENSE')),
    icon_name TEXT NOT NULL,
    color_hex TEXT NOT NULL,
    parent_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
    is_system INTEGER NOT NULL DEFAULT 0 CHECK(is_system IN (0, 1)),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_categories_user ON categories(user_id, type);

CREATE TABLE IF NOT EXISTS recurring_obligations (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    amount_paise INTEGER NOT NULL CHECK(amount_paise > 0),
    frequency TEXT NOT NULL CHECK(frequency IN ('MONTHLY', 'QUARTERLY', 'YEARLY', 'WEEKLY')),
    due_day_of_month INTEGER NOT NULL CHECK(due_day_of_month BETWEEN 1 AND 31),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
    auto_deduct INTEGER NOT NULL DEFAULT 0 CHECK(auto_deduct IN (0, 1)),
    is_credit_card_bill INTEGER NOT NULL DEFAULT 0 CHECK(is_credit_card_bill IN (0, 1)),
    linked_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
    statement_balance_paise INTEGER,
    minimum_due_paise INTEGER,
    next_due_date TEXT NOT NULL,
    last_processed_date TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_recurring_user ON recurring_obligations(user_id, is_active, next_due_date);

CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    destination_account_id TEXT REFERENCES accounts(id) ON DELETE RESTRICT,
    category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
    type TEXT NOT NULL CHECK(type IN ('INCOME', 'EXPENSE', 'TRANSFER')),
    amount_paise INTEGER NOT NULL CHECK(amount_paise > 0),
    description TEXT NOT NULL,
    notes TEXT DEFAULT '',
    transaction_date TEXT NOT NULL,
    is_recurring INTEGER DEFAULT 0 CHECK(is_recurring IN (0, 1)),
    recurring_obligation_id TEXT REFERENCES recurring_obligations(id) ON DELETE SET NULL,
    is_split INTEGER DEFAULT 0 CHECK(is_split IN (0, 1)),
    is_refund INTEGER DEFAULT 0 CHECK(is_refund IN (0, 1)),
    personal_share_paise INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON transactions(user_id, transaction_date DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_account ON transactions(account_id);
CREATE INDEX IF NOT EXISTS idx_transactions_category ON transactions(category_id);
CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions(user_id, type);

CREATE TABLE IF NOT EXISTS budgets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    limit_paise INTEGER NOT NULL CHECK(limit_paise > 0),
    month_year TEXT NOT NULL,
    alert_threshold_percent INTEGER DEFAULT 85 CHECK(alert_threshold_percent BETWEEN 1 AND 100),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    UNIQUE(user_id, category_id, month_year)
);
CREATE INDEX IF NOT EXISTS idx_budgets_lookup ON budgets(user_id, month_year);

CREATE TABLE IF NOT EXISTS salary_profiles (
    id TEXT PRIMARY KEY,
    user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    employer_name TEXT NOT NULL,
    net_monthly_salary_paise INTEGER NOT NULL CHECK(net_monthly_salary_paise >= 0),
    pay_day_of_month INTEGER NOT NULL CHECK(pay_day_of_month BETWEEN 1 AND 31),
    income_type TEXT NOT NULL DEFAULT 'SALARIED',
    essential_living_expenses_paise INTEGER,
    emergency_fund_target_paise INTEGER DEFAULT 0,
    existing_emergency_reserve_paise INTEGER DEFAULT 0,
    monthly_emergency_contribution_paise INTEGER DEFAULT 0,
    monthly_savings_target_paise INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS loans (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
    loan_name TEXT NOT NULL,
    lender_name TEXT NOT NULL,
    original_principal_paise INTEGER NOT NULL CHECK(original_principal_paise > 0),
    current_outstanding_paise INTEGER NOT NULL CHECK(current_outstanding_paise >= 0),
    annual_interest_rate REAL NOT NULL CHECK(annual_interest_rate >= 0),
    tenure_months INTEGER NOT NULL CHECK(tenure_months > 0),
    remaining_months INTEGER NOT NULL CHECK(remaining_months >= 0),
    emi_amount_paise INTEGER NOT NULL CHECK(emi_amount_paise > 0),
    start_date TEXT NOT NULL,
    first_emi_date TEXT,
    reconciled_at TEXT,
    reconciled_balance_paise INTEGER,
    balance_source TEXT DEFAULT 'ESTIMATED',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_loans_user ON loans(user_id);

CREATE TABLE IF NOT EXISTS loan_payments (
    id TEXT PRIMARY KEY,
    loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
    payment_date TEXT NOT NULL,
    amount_paise INTEGER NOT NULL CHECK(amount_paise >= 0),
    principal_paise INTEGER NOT NULL DEFAULT 0,
    interest_paise INTEGER NOT NULL DEFAULT 0,
    payment_type TEXT NOT NULL CHECK(payment_type IN ('EMI', 'PREPAYMENT', 'MISSED', 'RECONCILIATION')),
    source TEXT NOT NULL DEFAULT 'VERIFIED' CHECK(source IN ('VERIFIED', 'ESTIMATED')),
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_loan_payments_loan ON loan_payments(loan_id, payment_date DESC);

CREATE TABLE IF NOT EXISTS investments (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    asset_class TEXT NOT NULL CHECK(asset_class IN ('MUTUAL_FUND', 'EQUITY', 'FIXED_DEPOSIT', 'GOLD', 'EPF', 'CRYPTO', 'OTHER')),
    invested_amount_paise INTEGER NOT NULL CHECK(invested_amount_paise >= 0),
    current_value_paise INTEGER NOT NULL CHECK(current_value_paise >= 0),
    last_updated_date TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_investments_user ON investments(user_id, asset_class);

CREATE TABLE IF NOT EXISTS net_worth_snapshots (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    snapshot_date TEXT NOT NULL,
    total_assets_paise INTEGER NOT NULL,
    total_liabilities_paise INTEGER NOT NULL,
    net_worth_paise INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    UNIQUE(user_id, snapshot_date)
);
CREATE INDEX IF NOT EXISTS idx_net_worth_user_date ON net_worth_snapshots(user_id, snapshot_date ASC);

CREATE TABLE IF NOT EXISTS split_receivables (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
    friend_name TEXT NOT NULL,
    amount_paise INTEGER NOT NULL CHECK(amount_paise > 0),
    settled_amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(settled_amount_paise >= 0),
    is_settled INTEGER NOT NULL DEFAULT 0 CHECK(is_settled IN (0, 1)),
    settled_at TEXT,
    settled_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_split_user_settled ON split_receivables(user_id, is_settled);
CREATE INDEX IF NOT EXISTS idx_split_tx ON split_receivables(transaction_id);

CREATE TABLE IF NOT EXISTS card_sync_tokens (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS card_sync_alerts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message_hash TEXT NOT NULL,
    bank TEXT NOT NULL,
    last4 TEXT NOT NULL,
    amount_paise INTEGER NOT NULL,
    merchant TEXT NOT NULL,
    transaction_date TEXT NOT NULL,
    status TEXT NOT NULL,
    reason TEXT,
    transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    UNIQUE(user_id,message_hash)
);
CREATE INDEX IF NOT EXISTS idx_card_sync_user ON card_sync_alerts(user_id,created_at);

CREATE TABLE IF NOT EXISTS whatsapp_processed_messages (id TEXT PRIMARY KEY);

CREATE TABLE IF NOT EXISTS whatsapp_reply_outbox (
    id TEXT PRIMARY KEY REFERENCES whatsapp_processed_messages(id),
    recipient TEXT NOT NULL,
    phone_id TEXT NOT NULL,
    reply_text TEXT NOT NULL,
    status TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    meta_message_id TEXT,
    error_code INTEGER
);
CREATE INDEX IF NOT EXISTS idx_whatsapp_outbox_due ON whatsapp_reply_outbox(status, next_attempt_at);
CREATE INDEX IF NOT EXISTS idx_whatsapp_outbox_meta ON whatsapp_reply_outbox(meta_message_id);

CREATE TABLE IF NOT EXISTS whatsapp_link_challenges (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    phone_number TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_jti TEXT UNIQUE NOT NULL,
    csrf_token TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_jti ON sessions(token_jti);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS idempotency_keys (
    idempotency_key TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    method TEXT NOT NULL,
    path TEXT NOT NULL,
    status_code INTEGER NOT NULL,
    response_body TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    PRIMARY KEY (user_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    metadata_json TEXT DEFAULT '{}',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON audit_logs(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS financial_profiles (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    age INTEGER NOT NULL DEFAULT 30,
    retirement_age INTEGER NOT NULL DEFAULT 60,
    risk_appetite TEXT NOT NULL DEFAULT 'MODERATE' CHECK(risk_appetite IN ('CONSERVATIVE', 'MODERATE', 'AGGRESSIVE')),
    dependents_count INTEGER NOT NULL DEFAULT 0,
    tax_regime TEXT NOT NULL DEFAULT 'NEW' CHECK(tax_regime IN ('OLD', 'NEW')),
    annual_gross_income_paise INTEGER NOT NULL DEFAULT 0,
    health_insurance_cover_paise INTEGER NOT NULL DEFAULT 0,
    term_life_cover_paise INTEGER NOT NULL DEFAULT 0,
    annual_80c_paise INTEGER NOT NULL DEFAULT 0,
    annual_80d_paise INTEGER NOT NULL DEFAULT 0,
    annual_nps_80ccd1b_paise INTEGER NOT NULL DEFAULT 0,
    hra_exemption_paise INTEGER NOT NULL DEFAULT 0,
    home_loan_interest_24b_paise INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS income_sources (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source_name TEXT NOT NULL,
    income_type TEXT NOT NULL DEFAULT 'SALARIED',
    monthly_amount_paise INTEGER NOT NULL CHECK(monthly_amount_paise > 0),
    is_stable INTEGER NOT NULL DEFAULT 1 CHECK(is_stable IN (0, 1)),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_income_sources_user ON income_sources(user_id, is_active);

CREATE TABLE IF NOT EXISTS asset_holdings (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    asset_class TEXT NOT NULL,
    sub_type TEXT DEFAULT '',
    institution_or_folio TEXT DEFAULT '',
    invested_paise INTEGER NOT NULL DEFAULT 0 CHECK(invested_paise >= 0),
    current_value_paise INTEGER NOT NULL DEFAULT 0 CHECK(current_value_paise >= 0),
    units REAL NOT NULL DEFAULT 0,
    expected_annual_return_pct REAL NOT NULL DEFAULT 10,
    maturity_date TEXT,
    lock_in_end_date TEXT,
    is_emergency_reserve INTEGER NOT NULL DEFAULT 0 CHECK(is_emergency_reserve IN (0, 1)),
    last_valued_at TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_asset_holdings_user ON asset_holdings(user_id, asset_class);

CREATE TABLE IF NOT EXISTS asset_transactions (
    id TEXT PRIMARY KEY,
    holding_id TEXT NOT NULL REFERENCES asset_holdings(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tx_type TEXT NOT NULL CHECK(tx_type IN ('BUY', 'SIP', 'SELL', 'DIVIDEND', 'INTEREST', 'VALUATION')),
    tx_date TEXT NOT NULL,
    amount_paise INTEGER NOT NULL CHECK(amount_paise >= 0),
    units REAL NOT NULL DEFAULT 0,
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_asset_tx_holding ON asset_transactions(holding_id, tx_date ASC);

CREATE TABLE IF NOT EXISTS financial_goals (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'WEALTH',
    target_amount_paise INTEGER NOT NULL CHECK(target_amount_paise > 0),
    current_allocated_paise INTEGER NOT NULL DEFAULT 0 CHECK(current_allocated_paise >= 0),
    monthly_sip_paise INTEGER NOT NULL DEFAULT 0 CHECK(monthly_sip_paise >= 0),
    target_date TEXT NOT NULL,
    priority TEXT NOT NULL DEFAULT 'IMPORTANT' CHECK(priority IN ('ESSENTIAL', 'IMPORTANT', 'ASPIRATIONAL')),
    expected_return_pct REAL NOT NULL DEFAULT 10,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_financial_goals_user ON financial_goals(user_id, priority);
