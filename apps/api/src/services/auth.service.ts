import crypto from 'node:crypto';
import { UserRepository, UserRecord } from '../repositories/user.repository.js';
import { AccountRepository } from '../repositories/account.repository.js';
import { SessionRepository } from '../repositories/session.repository.js';
import { Security } from '../lib/security.js';
import { AppError } from '../middleware/error-handler.js';
import { transaction } from '../database/db.js';
import type { RegisterDTO, LoginDTO, AuthResponse } from '@artha/domain';

export interface AuthSessionResult extends AuthResponse {
  csrfToken: string;
}

export class AuthService {
  static async createSession(userId: string, email: string): Promise<{ token: string; csrfToken: string }> {
    const jti = crypto.randomUUID();
    const csrfToken = Security.generateCsrfToken();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    await SessionRepository.create({
      userId,
      tokenJti: jti,
      csrfToken,
      expiresAt,
    });
    const token = Security.generateToken({ userId, email, jti });
    return { token, csrfToken };
  }

  /**
   * Register a new user account with secure scrypt password hashing.
   * Isolates financial data strictly to the newly created user_id.
   */
  static async register(dto: RegisterDTO): Promise<AuthSessionResult> {
    return transaction(async () => {
      const cleanEmail = dto.email.trim().toLowerCase();

      // 1. Check uniqueness of email
      const existing = await UserRepository.findByEmail(cleanEmail);
      if (existing) {
        throw new AppError('An account with this email address already exists. Please sign in.', 409, 'EMAIL_EXISTS');
      }

      // 2. Hash password with cryptographic salt
      const { hash, salt } = Security.hashPassword(dto.password);
      const userId = `usr_${crypto.randomUUID().slice(0, 10)}`;

      // 3. Create user record
      const user = await UserRepository.createWithPassword({
        id: userId,
        email: cleanEmail,
        full_name: dto.full_name.trim(),
        password_hash: hash,
        password_salt: salt,
      });

      // 4. Automatically create an initial default account so user can immediately record expenses
      const accountId = `acc_${crypto.randomUUID().slice(0, 8)}`;
      await AccountRepository.create({
        id: accountId,
        user_id: userId,
        name: 'Primary Bank Account',
        account_type: 'SAVINGS',
        institution_name: 'Main Bank',
        account_number_mask: '•••• 1001',
        balance_paise: 0,
      });

      // 5. Generate signed JWT token + persisted session
      const { token, csrfToken } = await AuthService.createSession(user.id, user.email);

      return {
        user: {
          id: user.id,
          email: user.email,
          full_name: user.full_name,
          currency_code: user.currency_code,
          created_at: user.created_at,
        },
        token,
        csrfToken,
      };
    });
  }

  /**
   * Authenticates user credentials and returns signed session token.
   */
  static async login(dto: LoginDTO): Promise<AuthSessionResult> {
    const cleanEmail = dto.email.trim().toLowerCase();
    const user = await UserRepository.findByEmail(cleanEmail);
    if (!user) {
      throw new AppError('No account found with this email. Click "Create Account" below to register.', 401, 'INVALID_CREDENTIALS');
    }

    // Check if account was created without a password (e.g. from Onboarding or WhatsApp linking)
    if (!user.password_hash || user.password_hash.trim() === '') {
      throw new AppError(
        'This account does not have a password. Verify your identity through account recovery before accessing it.',
        400,
        'PASSWORD_NOT_SET'
      );
    }

    const isValidPassword = Security.verifyPassword(dto.password, user.password_hash, user.password_salt);
    if (!isValidPassword) {
      throw new AppError('Incorrect password. Please verify your credentials.', 401, 'INVALID_CREDENTIALS');
    }

    const { token, csrfToken } = await AuthService.createSession(user.id, user.email);

    return {
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        currency_code: user.currency_code,
        created_at: user.created_at,
      },
      token,
      csrfToken,
    };
  }

  static async logout(jti?: string): Promise<void> {
    if (jti) {
      await SessionRepository.revokeByJti(jti);
    }
  }

  static async getMe(userId: string): Promise<UserRecord> {
    const user = await UserRepository.findById(userId);
    if (!user) {
      throw new AppError('User profile not found.', 404, 'USER_NOT_FOUND');
    }
    return user;
  }
}
