import { test, describe } from 'node:test';
import assert from 'node:assert';
import { AuthService } from '../src/services/auth.service.js';
import { TransactionService } from '../src/services/transaction.service.js';
import { AccountService } from '../src/services/account.service.js';
import { DashboardService } from '../src/services/dashboard.service.js';
import { Security } from '../src/lib/security.js';
import { UserRepository } from '../src/repositories/user.repository.js';

describe('Multi-User Authentication & Data Isolation Tests', () => {
  const userAEmail = `user_a_${Date.now()}@test.com`;
  const userBEmail = `user_b_${Date.now()}@test.com`;
  const password = 'StrongPassword@123';

  let userAId: string;
  let userBId: string;
  let userAToken: string;
  let userBToken: string;

  test('User Registration with scrypt password hashing', async () => {
    const resA = await AuthService.register({
      email: userAEmail,
      password,
      full_name: 'Rahul Sharma',
    });

    assert.ok(resA.user.id);
    assert.strictEqual(resA.user.email, userAEmail);
    assert.ok(resA.token);

    userAId = resA.user.id;
    userAToken = resA.token;

    // Verify token can be verified
    const payload = Security.verifyToken(userAToken);
    assert.ok(payload);
    assert.strictEqual(payload?.userId, userAId);
  });

  test('Rejects duplicate email registration with 409', async () => {
    await assert.rejects(
      async () => {
        await AuthService.register({
          email: userAEmail,
          password: 'AnotherPassword@123',
          full_name: 'Imposter Rahul',
        });
      },
      (err: any) => {
        return err.statusCode === 409 && err.code === 'EMAIL_EXISTS';
      }
    );
  });

  test('User Login with valid password succeeds', async () => {
    const loginRes = await AuthService.login({
      email: userAEmail,
      password,
    });

    assert.strictEqual(loginRes.user.id, userAId);
    assert.ok(loginRes.token);
  });

  test('User Login with invalid password fails with 401', async () => {
    await assert.rejects(
      async () => {
        await AuthService.login({
          email: userAEmail,
          password: 'WrongPassword@999',
        });
      },
      (err: any) => {
        return err.statusCode === 401 && err.code === 'INVALID_CREDENTIALS';
      }
    );
  });

  test('Strict Multi-User Isolation: User A cannot see or corrupt User B data', async () => {
    // 1. Register User B
    const resB = await AuthService.register({
      email: userBEmail,
      password,
      full_name: 'Neha Verma',
    });
    userBId = resB.user.id;
    userBToken = resB.token;

    // User A and User B must have distinct accounts
    const userAAccounts = await AccountService.getAccounts(userAId);
    const userBAccounts = await AccountService.getAccounts(userBId);
    assert.ok(userAAccounts.length > 0);
    assert.ok(userBAccounts.length > 0);
    assert.notStrictEqual(userAAccounts[0].id, userBAccounts[0].id);

    // 2. User A records an expense of ₹2,500 (250000 paise)
    const txA = await TransactionService.recordTransaction({
      account_id: userAAccounts[0].id,
      type: 'EXPENSE',
      amount_paise: 250000,
      description: 'User A Private Purchase',
      transaction_date: new Date().toISOString().slice(0, 10),
    }, userAId);

    // 3. User B's dashboard must NOT show User A's expense!
    const userBOverview = await DashboardService.getOverview(userBId);
    assert.strictEqual(
      userBOverview.answers.expense_mtd_paise,
      0,
      'User B must have 0 expense MTD despite User A spending money'
    );

    // 4. User B cannot see User A's transactions in their list
    const userBTransactions = await TransactionService.listTransactions({ userId: userBId });
    assert.strictEqual(userBTransactions.total, 0);

    // 5. User B cannot delete User A's transaction
    await assert.rejects(
      async () => {
        await TransactionService.deleteTransaction(txA.id, userBId);
      },
      (err: any) => {
        return err.statusCode === 404;
      }
    );

    // 6. User B cannot access User A's account
    await assert.rejects(
      async () => {
        await AccountService.getAccount(userAAccounts[0].id, userBId);
      },
      (err: any) => {
        return err.statusCode === 404;
      }
    );
  });

  test('Passwordless onboarding accounts cannot be claimed without verification', async () => {
    const onboardingEmail = `onboard_${Date.now()}@test.com`;

    // 1. Manually create an onboarding-style user without password
    const guestUser = await UserRepository.create({
      id: `usr_guest_${Date.now()}`,
      email: onboardingEmail,
      full_name: 'Guest Vishal',
      currency_code: 'INR',
    });

    assert.ok(guestUser.id);

    // 2. Attempting to login directly fails with PASSWORD_NOT_SET
    await assert.rejects(
      async () => {
        await AuthService.login({
          email: onboardingEmail,
          password: 'SomePassword@123',
        });
      },
      (err: any) => {
        return err.statusCode === 400 && err.code === 'PASSWORD_NOT_SET';
      }
    );

    // Registering with a matching email must never take over an unverified record.
    await assert.rejects(
      async () => AuthService.register({
        email: onboardingEmail.toUpperCase(),
        password: 'NewSecurePassword@123',
        full_name: 'Vishal Sharma',
      }),
      (err: any) => err.statusCode === 409 && err.code === 'EMAIL_EXISTS'
    );

    assert.strictEqual((await UserRepository.findById(guestUser.id))?.email, onboardingEmail);
  });
});
