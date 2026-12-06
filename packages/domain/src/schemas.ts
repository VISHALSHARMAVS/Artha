import { z } from 'zod';

export const AccountTypeEnum = z.enum([
  'SAVINGS',
  'CHECKING',
  'CREDIT_CARD',
  'CASH',
  'INVESTMENT',
  'LOAN',
]);
export type AccountType = z.infer<typeof AccountTypeEnum>;

export const TransactionTypeEnum = z.enum(['INCOME', 'EXPENSE', 'TRANSFER']);
export type TransactionType = z.infer<typeof TransactionTypeEnum>;

export const FrequencyEnum = z.enum(['MONTHLY', 'QUARTERLY', 'YEARLY', 'WEEKLY']);
export type Frequency = z.infer<typeof FrequencyEnum>;

// Authentication schemas
export const RegisterSchema = z.object({
  email: z.string().email('Please enter a valid email address').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters long'),
  full_name: z.string().min(2, 'Full name must be at least 2 characters').max(60),
});
export type RegisterDTO = z.infer<typeof RegisterSchema>;

export const LoginSchema = z.object({
  email: z.string().email('Please enter a valid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});
export type LoginDTO = z.infer<typeof LoginSchema>;

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  currency_code: string;
  created_at: string;
}

export interface AuthResponse {
  user: AuthUser;
  token: string;
}

// Account validation schemas
export const CreateAccountSchema = z.object({
  name: z.string().min(2, 'Account name must be at least 2 characters').max(50),
  account_type: AccountTypeEnum,
  institution_name: z.string().max(50).optional().default(''),
  account_number_mask: z.string().max(20).optional().default(''),
  initial_balance_paise: z.number().int().default(0),
  credit_limit_paise: z.number().int().nonnegative().optional().default(0),
});
export type CreateAccountDTO = z.infer<typeof CreateAccountSchema>;

// Split validation schemas
export const SplitItemSchema = z.object({
  id: z.string().optional(),
  friend_name: z.string().min(1, 'Friend name is required').max(50),
  amount_paise: z.number().int().positive('Split amount must be a positive integer in paise'),
  notes: z.string().max(200).optional(),
});
export type SplitItemDTO = z.infer<typeof SplitItemSchema>;

export const SettleSplitSchema = z.object({
  account_id: z.string().min(1, 'Settlement account is required'),
  settled_amount_paise: z.number().int().positive().optional(),
  settled_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export type SettleSplitDTO = z.infer<typeof SettleSplitSchema>;

export interface SplitReceivable {
  id: string;
  user_id: string;
  transaction_id: string;
  friend_name: string;
  amount_paise: number;
  settled_amount_paise: number;
  is_settled: number;
  settled_at: string | null;
  settled_account_id: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
  transaction_description?: string;
  transaction_date?: string;
  settled_account_name?: string;
}

// Transaction validation schemas
export const CreateTransactionSchema = z.object({
  account_id: z.string().min(1, 'Source account is required'),
  destination_account_id: z.string().optional(),
  category_id: z.string().optional(),
  type: TransactionTypeEnum,
  amount_paise: z.number().int().positive('Amount must be a positive integer in paise'),
  description: z.string().min(1, 'Description is required').max(100),
  notes: z.string().max(500).optional(),
  transaction_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
  is_split: z.boolean().optional(),
  is_refund: z.boolean().optional(),
  personal_share_paise: z.number().int().positive().optional(),
  splits: z.array(SplitItemSchema).optional(),
}).refine(
  (data) => {
    if (data.type === 'TRANSFER') {
      return !!data.destination_account_id && data.destination_account_id !== data.account_id;
    }
    return true;
  },
  {
    message: 'Transfers require a distinct destination account',
    path: ['destination_account_id'],
  }
);
export type CreateTransactionDTO = z.infer<typeof CreateTransactionSchema>;

// Update transaction schema
export const UpdateTransactionSchema = z.object({
  account_id: z.string().min(1, 'Source account is required').optional(),
  destination_account_id: z.string().optional().nullable(),
  category_id: z.string().optional().nullable(),
  type: TransactionTypeEnum.optional(),
  amount_paise: z.number().int().positive('Amount must be a positive integer in paise').optional(),
  description: z.string().min(1, 'Description is required').max(100).optional(),
  notes: z.string().max(500).optional().nullable(),
  transaction_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format').optional(),
  is_split: z.boolean().optional(),
  personal_share_paise: z.number().int().positive().optional().nullable(),
  splits: z.array(SplitItemSchema).optional(),
});
export type UpdateTransactionDTO = z.infer<typeof UpdateTransactionSchema>;

// Quick-Add expense schema (Journey B)
export const QuickAddTransactionSchema = z.object({
  amount_paise: z.number().int().positive('Amount must be a positive integer in paise'),
  description: z.string().min(1, 'Description is required').max(100),
  account_id: z.string().optional(),
  category_id: z.string().optional(),
  transaction_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export type QuickAddTransactionDTO = z.infer<typeof QuickAddTransactionSchema>;

// Budget validation schema
export const CreateBudgetSchema = z.object({
  category_id: z.string().min(1, 'Category is required'),
  month_year: z.string().regex(/^\d{4}-\d{2}$/, 'Format must be YYYY-MM'),
  limit_paise: z.number().int().positive('Budget limit must be greater than zero'),
});
export type CreateBudgetDTO = z.infer<typeof CreateBudgetSchema>;

// Loan validation schema
export const CreateLoanSchema = z.object({
  loan_name: z.string().min(2, 'Loan name is required').max(50),
  lender_name: z.string().min(2, 'Lender name is required').max(50),
  original_principal_paise: z.number().int().positive('Principal must be positive'),
  current_outstanding_paise: z.number().int().nonnegative('Outstanding cannot be negative').optional(),
  annual_interest_rate: z.number().min(0, 'Interest rate cannot be negative').max(100),
  tenure_months: z.number().int().positive('Tenure must be positive months'),
  remaining_months: z.number().int().nonnegative().optional(),
  emi_amount_paise: z.number().int().positive().optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  first_emi_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  account_id: z.string().optional(),
});
export type CreateLoanDTO = z.infer<typeof CreateLoanSchema>;

export const UpdateLoanSchema = z.object({
  loan_name: z.string().min(2).max(50).optional(),
  lender_name: z.string().min(2).max(50).optional(),
  annual_interest_rate: z.number().min(0).max(100).optional(),
  current_outstanding_paise: z.number().int().nonnegative().optional(),
  remaining_months: z.number().int().nonnegative().optional(),
  emi_amount_paise: z.number().int().positive().optional(),
  first_emi_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  account_id: z.string().nullable().optional(),
});
export type UpdateLoanDTO = z.infer<typeof UpdateLoanSchema>;

export const RecordLoanPaymentSchema = z.object({
  amount_paise: z.number().int().positive('Payment amount must be positive'),
  payment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  payment_type: z.enum(['EMI', 'PREPAYMENT', 'MISSED']).default('EMI'),
  account_id: z.string().optional(),
  notes: z.string().max(300).optional(),
});
export type RecordLoanPaymentDTO = z.infer<typeof RecordLoanPaymentSchema>;

export const ReconcileLoanSchema = z.object({
  reconciled_balance_paise: z.number().int().nonnegative('Reconciled balance cannot be negative'),
  reconciled_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  remaining_months: z.number().int().nonnegative().optional(),
  notes: z.string().max(300).optional(),
});
export type ReconcileLoanDTO = z.infer<typeof ReconcileLoanSchema>;

// Recurring Obligation schema
export const CreateObligationSchema = z.object({
  title: z.string().min(2, 'Title is required').max(50),
  amount_paise: z.number().int().positive('Amount must be a positive integer in paise'),
  frequency: FrequencyEnum.default('MONTHLY'),
  due_day_of_month: z.number().int().min(1).max(31),
  account_id: z.string().min(1, 'Payment account is required'),
  category_id: z.string().optional(),
  auto_deduct: z.boolean().default(false),
});
export type CreateObligationDTO = z.infer<typeof CreateObligationSchema>;

// Journey A Onboarding schema
export const OnboardingPayloadSchema = z.object({
  full_name: z.string().min(2, 'Full name is required'),
  email: z.string().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters').optional(),
  account: z.object({
    name: z.string().min(2, 'Account name is required'),
    account_type: AccountTypeEnum,
    institution_name: z.string().optional(),
    initial_balance_paise: z.number().int().nonnegative(),
  }),
  salary_profile: z.object({
    employer_name: z.string().min(2, 'Employer is required'),
    net_monthly_salary_paise: z.number().int().nonnegative('Salary cannot be negative'),
    pay_day_of_month: z.number().int().min(1).max(31),
    income_type: z.enum(['SALARIED', 'IRREGULAR']).optional().default('SALARIED'),
    essential_living_expenses_paise: z.number().int().nonnegative().nullable().optional(),
    emergency_fund_target_paise: z.number().int().nonnegative().default(0),
    existing_emergency_reserve_paise: z.number().int().nonnegative().optional().default(0),
    monthly_emergency_contribution_paise: z.number().int().nonnegative().optional().default(0),
    monthly_savings_target_paise: z.number().int().nonnegative().default(0),
  }),
  obligations: z.array(
    z.object({
      title: z.string().min(2),
      amount_paise: z.number().int().positive(),
      due_day_of_month: z.number().int().min(1).max(31),
      category_id: z.string().optional(),
    })
  ).default([]),
});
export type OnboardingPayloadDTO = z.infer<typeof OnboardingPayloadSchema>;

// Bank Statement Import schemas
export const ParseStatementSchema = z.object({
  file_base64: z.string().min(1, 'PDF data is required'),
  file_name: z.string().min(1, 'File name is required'),
  password: z.string().optional(),
  account_id: z.string().optional(),
});
export type ParseStatementDTO = z.infer<typeof ParseStatementSchema>;

export const CandidateStatementTransactionSchema = z.object({
  temp_id: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  raw_description: z.string(),
  clean_description: z.string(),
  type: z.enum(['INCOME', 'EXPENSE']),
  amount_paise: z.number().int().positive(),
  category_id: z.string().optional(),
  category_name: z.string().optional(),
  is_potential_duplicate: z.boolean(),
  duplicate_reason: z.string().optional(),
  selected: z.boolean(),
});
export type CandidateStatementTransaction = z.infer<typeof CandidateStatementTransactionSchema>;

export const BatchImportStatementSchema = z.object({
  account_id: z.string().min(1, 'Account ID is required'),
  transactions: z.array(
    z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      description: z.string().min(1),
      type: z.enum(['INCOME', 'EXPENSE']),
      amount_paise: z.number().int().positive(),
      category_id: z.string().optional(),
    })
  ).min(1, 'At least one transaction must be selected for import'),
});
export type BatchImportStatementDTO = z.infer<typeof BatchImportStatementSchema>;

// Loan simulation & preview schemas
export const LoanPreviewSchema = z.object({
  principal_paise: z.number().int().positive('Principal must be a positive integer in paise'),
  annual_interest_rate: z.number().min(0, 'Interest rate cannot be negative').max(100, 'Interest rate cannot exceed 100%'),
  tenure_months: z.number().int().positive('Tenure must be at least 1 month').max(600, 'Tenure cannot exceed 600 months'),
});
export type LoanPreviewDTO = z.infer<typeof LoanPreviewSchema>;

export const SimulatePrepaymentSchema = z.object({
  loan_id: z.string().min(1, 'Loan ID is required'),
  extra_monthly_paise: z.number().int().nonnegative('Extra monthly prepayment cannot be negative'),
});
export type SimulatePrepaymentDTO = z.infer<typeof SimulatePrepaymentSchema>;

// Category suggestion schema
export const CategorySuggestSchema = z.object({
  description: z.string().max(200).optional().default(''),
  type: TransactionTypeEnum.optional(),
});
export type CategorySuggestDTO = z.infer<typeof CategorySuggestSchema>;

// WhatsApp API schemas
export const WhatsAppLinkSchema = z.object({
  phone_number: z.string().trim().min(7, 'Enter a valid phone number').max(20),
});
export type WhatsAppLinkDTO = z.infer<typeof WhatsAppLinkSchema>;

export const WhatsAppSimulateSchema = z.object({
  message: z.string().trim().min(1, 'Message cannot be empty').max(2000, 'Message is too long'),
});
export type WhatsAppSimulateDTO = z.infer<typeof WhatsAppSimulateSchema>;

