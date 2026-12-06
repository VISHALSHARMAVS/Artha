import crypto from 'node:crypto';
import { AccountRepository, AccountRecord } from '../repositories/account.repository.js';
import type { CreateAccountDTO } from '@artha/domain';
import { AppError } from '../middleware/error-handler.js';

export class AccountService {
  static async getAccounts(userId: string): Promise<AccountRecord[]> {
    return AccountRepository.findByUserId(userId);
  }

  static async getAccount(id: string, userId: string): Promise<AccountRecord> {
    const account = await AccountRepository.findById(id, userId);
    if (!account) {
      throw new AppError('Financial account not found', 404, 'ACCOUNT_NOT_FOUND');
    }
    return account;
  }

  static async createAccount(dto: CreateAccountDTO, userId: string): Promise<AccountRecord> {
    const id = `acc_${crypto.randomUUID().slice(0, 8)}`;
    return AccountRepository.create({
      id,
      user_id: userId,
      name: dto.name,
      account_type: dto.account_type,
      institution_name: dto.institution_name,
      account_number_mask: dto.account_number_mask,
      balance_paise: dto.initial_balance_paise || 0,
      credit_limit_paise: dto.credit_limit_paise || 0,
    });
  }

  static async deleteAccount(id: string, userId: string): Promise<void> {
    const account = await AccountRepository.findById(id, userId);
    if (!account) {
      throw new AppError('Financial account not found', 404, 'ACCOUNT_NOT_FOUND');
    }
    await AccountRepository.delete(id, userId);
  }
}
