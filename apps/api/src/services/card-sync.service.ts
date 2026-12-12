import crypto from 'node:crypto';
import { getDb, transaction } from '../database/db.js';
import { AccountRepository } from '../repositories/account.repository.js';
import { TransactionService } from './transaction.service.js';
import { CategoryService } from './category.service.js';
import { AppError } from '../middleware/error-handler.js';
import { parseCardPurchase, matchCard } from './card-alert-parser.js';

const hash = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const TOKEN_LIFETIME = 90 * 86400_000;
export class CardSyncService {
  static async createToken(userId: string) {
    const token = 'artha_ing_' + crypto.randomBytes(32).toString('hex');
    const expires_at = new Date(Date.now() + TOKEN_LIFETIME).toISOString();
    await transaction(async () => {
      const db = getDb();
      await db.execute('DELETE FROM card_sync_tokens WHERE user_id = ?', [userId]);
      await db.execute('INSERT INTO card_sync_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)', [userId,hash(token),expires_at]);
    });
    return { token, expires_at };
  }
  static async revoke(userId: string) {
    await getDb().execute('DELETE FROM card_sync_tokens WHERE user_id = ?', [userId]);
  }
  static async status(userId: string) {
    const token = await getDb().queryOne<{expires_at: string}>('SELECT expires_at FROM card_sync_tokens WHERE user_id = ? AND expires_at > ?', [userId,new Date().toISOString()]);
    const alerts = await getDb().queryAll('SELECT id, bank, last4, amount_paise, merchant, transaction_date, status, reason, created_at FROM card_sync_alerts WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',[userId]);
    return { connected: Boolean(token), expires_at: token?.expires_at ?? null, alerts };
  }
  static async ingest(token: string, message: string) {
    if (!/^artha_ing_[a-f0-9]{64}$/.test(token)) throw new AppError('Invalid ingestion token',401,'INVALID_INGESTION_TOKEN');
    const digest = hash(token);
    // Authenticate even malformed or unsupported alerts, before any result is returned.
    return transaction(async () => {
      const db = getDb();
      const owner = await db.queryOne<{user_id:string}>('SELECT user_id FROM card_sync_tokens WHERE token_hash = ? AND expires_at > ?', [digest,new Date().toISOString()]);
      if (!owner) throw new AppError('Invalid or expired ingestion token',401,'INVALID_INGESTION_TOKEN');
      const userId = owner.user_id;
      const parsed = parseCardPurchase(message);
      if (!parsed) return { status: 'IGNORED', reason: 'Unsupported or non-purchase alert. No financial entry created.' };
      const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0,10);
      const oldest = new Date(Date.now() - 45 * 86400_000).toISOString().slice(0,10);
      if (parsed.date > today || parsed.date < oldest) return { status:'IGNORED',reason:'Alert date outside supported range.' };
      const id = crypto.randomUUID();
      const messageHash = hash(message.trim().replace(/\s+/g,' ').toLowerCase());
      const receipt = await db.execute(
        'INSERT INTO card_sync_alerts (id,user_id,message_hash,bank,last4,amount_paise,merchant,transaction_date,status) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT (user_id,message_hash) DO NOTHING',
        [id,userId,messageHash,parsed.bank,parsed.last4,parsed.amountPaise,parsed.merchant,parsed.date,'REVIEW']
      );
      if (!receipt.changes) return { status:'DUPLICATE' };
      const account = matchCard(parsed, await AccountRepository.findByUserId(userId));
      let reason = 'No unique matching card. Add the bank name and exact last four digits in Accounts.';
      if (account) {
        // A same-amount expense on this card/date might already have been entered manually or imported.
        // Do not silently merge or post a second entry: require review.
        const possibleDuplicate = await db.queryOne('SELECT id FROM transactions WHERE user_id = ? AND account_id = ? AND amount_paise = ? AND transaction_date = ? AND type = ? LIMIT 1',
          [userId,account.id,parsed.amountPaise,parsed.date,'EXPENSE']);
        if (!possibleDuplicate) {
          const category = await CategoryService.suggestCategory(parsed.merchant,userId,'EXPENSE');
          const tx = await TransactionService.recordTransaction({account_id:account.id,type:'EXPENSE',amount_paise:parsed.amountPaise,description:parsed.merchant,category_id:category?.type === 'EXPENSE' ? category.id : undefined,transaction_date:parsed.date,notes:'Automatic card alert'},userId);
          await db.execute("UPDATE card_sync_alerts SET status = 'POSTED', transaction_id = ? WHERE id = ? AND user_id = ?",[tx.id,id,userId]);
          return {status:'POSTED', transaction_id:tx.id};
        }
        reason = 'Possible existing transaction. Check your ledger before recording.';
      }
      await db.execute('UPDATE card_sync_alerts SET reason = ? WHERE id = ? AND user_id = ?', [reason,id,userId]);
      return {status:'REVIEW', reason};
    });
  }
  static async dismiss(userId: string, id: string) {
    await getDb().execute("UPDATE card_sync_alerts SET status = 'DISMISSED' WHERE id = ? AND user_id = ? AND status = 'REVIEW'",[id,userId]);
  }
}
