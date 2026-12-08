import crypto from 'node:crypto';
import { UserRepository } from '../repositories/user.repository.js';
import { AccountRepository } from '../repositories/account.repository.js';
import { ObligationRepository } from '../repositories/obligation.repository.js';
import { TransactionRepository } from '../repositories/transaction.repository.js';
import { CategoryRepository } from '../repositories/category.repository.js';
import { Security } from '../lib/security.js';
import { AuthService } from './auth.service.js';
import { getDb, transaction } from '../database/db.js';
import { DateIST, type OnboardingPayloadDTO } from '@artha/domain';
import type { AccountRecord } from '../repositories/account.repository.js';
import type { TransactionRecord } from '../repositories/transaction.repository.js';

export class OnboardingService {
  /**
   * Complete Journey A: User onboarding setup in a single atomic transaction.
   * Completely idempotent: editing or re-running setup updates existing profiles and
   * dedupes salary credits without duplicating transactions or accounts.
   */
  static async completeOnboarding(dto: OnboardingPayloadDTO, userId: string) {
    let stage = 'begin_transaction';
    return transaction(async () => {
      const db = getDb();

      stage = 'user_profile';
      // 1. Create or update user profile
      let user = await UserRepository.findById(userId);
      if (!user) {
        user = await UserRepository.create({
          id: userId,
          email: dto.email,
          full_name: dto.full_name,
        });
      } else if (dto.full_name && dto.full_name.trim() !== user.full_name) {
        await UserRepository.updateFullName(userId, dto.full_name.trim());
        user = (await UserRepository.findById(userId))!;
      }

      stage = 'primary_account';
      // 2. Primary Financial Account:
      // If an account with the same name already exists for this user, reuse and update it.
      // Otherwise, create a new financial account.
      const existingAccounts = await AccountRepository.findByUserId(userId);
      const matchingAccount = existingAccounts.find(
        (a) => a.name.trim().toLowerCase() === dto.account.name.trim().toLowerCase()
      );

      let account: AccountRecord;
      let accountId: string;

      if (matchingAccount) {
        account = matchingAccount;
        accountId = account.id;
        await AccountRepository.updateDetails(account.id, userId, {
          name: dto.account.name,
          account_type: dto.account.account_type,
          institution_name: dto.account.institution_name,
          balance_paise: dto.account.initial_balance_paise,
        });
        account = (await AccountRepository.findById(accountId, userId))!;
      } else {
        accountId = `acc_${crypto.randomUUID().slice(0, 8)}`;
        account = await AccountRepository.create({
          id: accountId,
          user_id: userId,
          name: dto.account.name,
          account_type: dto.account.account_type,
          institution_name: dto.account.institution_name,
          balance_paise: dto.account.initial_balance_paise,
        });
      }

      stage = 'salary_profile';
      // 3. Record or update salary profile
      const salaryProfileId = `sal_${crypto.randomUUID().slice(0, 8)}`;
      await UserRepository.upsertSalaryProfile({
        id: salaryProfileId,
        user_id: userId,
        employer_name: dto.salary_profile.employer_name,
        net_monthly_salary_paise: dto.salary_profile.net_monthly_salary_paise,
        pay_day_of_month: dto.salary_profile.pay_day_of_month,
        income_type: dto.salary_profile.income_type ?? 'SALARIED',
        essential_living_expenses_paise: dto.salary_profile.essential_living_expenses_paise ?? 0,
        emergency_fund_target_paise: dto.salary_profile.emergency_fund_target_paise ?? 0,
        existing_emergency_reserve_paise: dto.salary_profile.existing_emergency_reserve_paise ?? 0,
        monthly_emergency_contribution_paise: dto.salary_profile.monthly_emergency_contribution_paise ?? 0,
        monthly_savings_target_paise: dto.salary_profile.monthly_savings_target_paise ?? 0,
      });

      stage = 'salary_transaction';
      // 4. Record or update salary transaction (IDEMPOTENT — only 1 salary transaction per month)
      const today = DateIST.toDateString();
      const currentMonthPrefix = today.slice(0, 7);

      // A zero salary is valid profile data, but ledger transactions must be positive.
      // Do not create, update or delete actual income entries when the configured salary is zero.
      if (dto.salary_profile.net_monthly_salary_paise > 0) {
        const salaryCategory = await CategoryRepository.findByName('Salary & Income', userId);

        // Find any salary transactions in the current month
        const existingSalaryTxs = await db.queryAll<{ id: string; amount_paise: number }>(`
          SELECT id, amount_paise FROM transactions 
          WHERE user_id = ? 
            AND type = 'INCOME' 
            AND (category_id = ? OR description LIKE 'Salary%')
            AND transaction_date LIKE ?
          ORDER BY created_at ASC
        `, [userId, salaryCategory?.id || '', `${currentMonthPrefix}%`]);

        if (existingSalaryTxs.length > 0) {
          // Keep the primary salary transaction and update its amount and description
          const primaryTx = existingSalaryTxs[0];
          await db.execute(`
            UPDATE transactions 
            SET amount_paise = ?, 
                description = ?, 
                account_id = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND user_id = ?
          `, [
            dto.salary_profile.net_monthly_salary_paise,
            `Salary — ${dto.salary_profile.employer_name}`,
            accountId,
            primaryTx.id,
            userId
          ]);

          // Delete any duplicate salary transactions that were previously created by re-running setup
          if (existingSalaryTxs.length > 1) {
            for (let i = 1; i < existingSalaryTxs.length; i++) {
              await db.execute('DELETE FROM transactions WHERE id = ? AND user_id = ?', [existingSalaryTxs[i].id, userId]);
            }
          }
        } else {
          // Only create an initial salary transaction if none exists for this month
          await TransactionRepository.create({
            id: `tx_sal_${crypto.randomUUID().slice(0, 8)}`,
            user_id: userId,
            account_id: accountId,
            category_id: salaryCategory?.id,
            type: 'INCOME',
            amount_paise: dto.salary_profile.net_monthly_salary_paise,
            description: `Salary — ${dto.salary_profile.employer_name}`,
            notes: 'Monthly salary credited',
            transaction_date: today,
          });
        }
      }

      stage = 'recurring_obligations';
      // 5. Replace recurring obligations cleanly (deactivate previous, insert current)
      await db.execute('UPDATE recurring_obligations SET is_active = 0 WHERE user_id = ?', [userId]);

      for (const obl of dto.obligations) {
        const oblId = `obl_${crypto.randomUUID().slice(0, 8)}`;
        const maxDay = DateIST.getDaysInMonth(currentMonthPrefix);
        let dueDateStr = `${currentMonthPrefix}-${String(Math.min(obl.due_day_of_month, maxDay)).padStart(2, '0')}`;
        if (dueDateStr < today) {
          dueDateStr = DateIST.addMonthsClamped(dueDateStr, 1, obl.due_day_of_month);
        }

        await ObligationRepository.create({
          id: oblId,
          user_id: userId,
          account_id: accountId,
          category_id: obl.category_id,
          title: obl.title,
          amount_paise: obl.amount_paise,
          frequency: 'MONTHLY',
          due_day_of_month: obl.due_day_of_month,
          next_due_date: dueDateStr,
        });
      }

      stage = 'password_update';
      // 6. If a password was provided during onboarding, hash and save it so user can log in later
      if (dto.password && dto.password.length >= 6) {
        const { hash, salt } = Security.hashPassword(dto.password);
        await UserRepository.setPassword(userId, hash, salt, dto.full_name);
      }

      stage = 'session_creation';
      const { token, csrfToken } = await AuthService.createSession(user.id, user.email);

      stage = 'read_saved_profile';
      const salaryProfile = await UserRepository.getSalaryProfile(userId);
      stage = 'commit_transaction';
      return {
        user,
        account,
        salaryProfile,
        obligationsCount: dto.obligations.length,
        token,
        csrfToken,
      };
    }).catch((error: unknown) => {
      // Log the failed stage and a structured database code, never request data or credentials.
      const rawCode = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
      const databaseCode = typeof rawCode === 'string' && /^(?:[0-9A-Z]{5}|SQLITE_[A-Z_]+|ERR_SQLITE_ERROR)$/.test(rawCode) ? rawCode : undefined;
      console.error(JSON.stringify({ level: 'ERROR', event: 'onboarding_failed', stage, databaseCode }));
      throw error;
    });
  }

  /**
   * Returns current onboarding/financial setup data for prefilling the setup modal when editing.
   */
  static async getCurrentSetup(userId: string) {
    const user = await UserRepository.findById(userId);
    const accounts = await AccountRepository.findByUserId(userId);
    const salaryProfile = await UserRepository.getSalaryProfile(userId);
    const obligations = await ObligationRepository.listAll(userId);

    const primaryAccount = accounts.length > 0 ? accounts[0] : null;

    return {
      user: user ? { full_name: user.full_name, email: user.email } : null,
      account: primaryAccount ? {
        id: primaryAccount.id,
        name: primaryAccount.name,
        account_type: primaryAccount.account_type,
        institution_name: primaryAccount.institution_name,
        balance_paise: primaryAccount.balance_paise,
      } : null,
      salary_profile: salaryProfile ? {
        employer_name: salaryProfile.employer_name,
        net_monthly_salary_paise: salaryProfile.net_monthly_salary_paise,
        pay_day_of_month: salaryProfile.pay_day_of_month,
        income_type: salaryProfile.income_type || 'SALARIED',
        essential_living_expenses_paise: salaryProfile.essential_living_expenses_paise ?? 0,
        emergency_fund_target_paise: salaryProfile.emergency_fund_target_paise,
        existing_emergency_reserve_paise: salaryProfile.existing_emergency_reserve_paise ?? 0,
        monthly_emergency_contribution_paise: salaryProfile.monthly_emergency_contribution_paise ?? 0,
        monthly_savings_target_paise: salaryProfile.monthly_savings_target_paise,
      } : null,
      obligations: obligations.map(o => ({
        id: o.id,
        title: o.title,
        amount_paise: o.amount_paise,
        due_day_of_month: o.due_day_of_month,
      })),
    };
  }
}
