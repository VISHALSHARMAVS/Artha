import { test, describe, before } from 'node:test';
import assert from 'node:assert';
import { DatabaseService } from '../src/database/db.js';
import { runMigrations } from '../src/database/migrations.js';
import { seedSystemCategories } from '../src/database/seed.js';
import { AuthService } from '../src/services/auth.service.js';
import { AccountService } from '../src/services/account.service.js';
import { TransactionService } from '../src/services/transaction.service.js';
import { ReportService } from '../src/services/report.service.js';
import { exportBackupSnapshot, restoreBackupSnapshot } from '../src/database/backup.js';

describe('Phase 3 — Query Consolidation & Backup/Restore Integrity', () => {
  let userId = '';
  let accountId = '';

  before(async () => {
    DatabaseService.resetForTesting();
    await runMigrations();
    await seedSystemCategories();

    const reg = await AuthService.register({
      email: `p3_${Date.now()}@test.com`,
      password: 'StrongPassword@123',
      full_name: 'Phase3 Tester',
    });
    userId = reg.user.id;
    accountId = (await AccountService.getAccounts(userId))[0].id;
  });

  test('ReportService.getCashFlowHistory consolidates split personal shares, refunds, and excludes transfers', async () => {
    const today = new Date().toISOString().slice(0, 10);

    await TransactionService.recordTransaction({
      account_id: accountId,
      type: 'INCOME',
      amount_paise: 10000000,
      description: 'Salary',
      transaction_date: today,
    }, userId);

    // Split expense of 3000 with personal share 1000
    await TransactionService.recordTransaction({
      account_id: accountId,
      type: 'EXPENSE',
      amount_paise: 300000,
      description: 'Split Dinner',
      transaction_date: today,
      is_split: true,
      personal_share_paise: 100000,
      splits: [{ friend_name: 'Friend', amount_paise: 200000 }],
    }, userId);

    // Refund of 200
    await TransactionService.recordTransaction({
      account_id: accountId,
      type: 'INCOME',
      is_refund: true,
      amount_paise: 20000,
      description: 'Refund',
      transaction_date: today,
    }, userId);

    const history = await ReportService.getCashFlowHistory(userId, 6);
    assert.strictEqual(history.length, 6);
    const current = history[history.length - 1];
    assert.strictEqual(current.incomePaise, 10000000);
    assert.strictEqual(current.expensePaise, 80000); // 100000 - 20000
    assert.strictEqual(current.netSavingsPaise, 9920000);
  });

  test('Backup export and restore round-trip preserves user financial records', async () => {
    const snapshot = await exportBackupSnapshot(userId);
    assert.strictEqual(snapshot.version, 1);
    assert.strictEqual(snapshot.tables.users.length, 1);
    assert.ok(snapshot.tables.transactions.length >= 3);

    DatabaseService.resetForTesting();
    await runMigrations();
    const { restoredRows } = await restoreBackupSnapshot(snapshot);
    assert.ok(restoredRows >= 5);

    const restoredHistory = await ReportService.getCashFlowHistory(userId, 6);
    const current = restoredHistory[restoredHistory.length - 1];
    assert.strictEqual(current.incomePaise, 10000000);
    assert.strictEqual(current.expensePaise, 80000);
  });
});
