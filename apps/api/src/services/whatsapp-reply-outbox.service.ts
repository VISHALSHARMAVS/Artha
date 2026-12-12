import { getDb } from '../database/db.js';
import { retryableMetaFailure } from './whatsapp-delivery-policy.js';

export interface DeliveryResult {
  sent: boolean;
  httpStatus?: number;
  metaCode?: number;
  messageId?: string;
}
type Dispatch = (recipient: string, text: string, phoneId: string) => Promise<DeliveryResult>;
interface ReplyRow {
  id: string; recipient: string; phone_id: string; reply_text: string; attempts: number; expires_at: string;
}

export class WhatsAppReplyOutbox {
  static async enqueue(id: string, recipient: string, phoneId: string, reply: string): Promise<void> {
    const now = Date.now();
    await getDb().execute(
      'INSERT INTO whatsapp_reply_outbox (id, recipient, phone_id, reply_text, status, next_attempt_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING',
      [id, recipient, phoneId, reply, 'PENDING', new Date(now).toISOString(), new Date(now + 23 * 3600_000).toISOString()]
    );
  }

  static async drain(dispatch: Dispatch, limit = 20): Promise<void> {
    const db = getDb();
    const now = new Date().toISOString();
    await db.execute("UPDATE whatsapp_reply_outbox SET status = 'EXPIRED', reply_text = '', recipient = '' WHERE status IN ('PENDING', 'SENDING') AND expires_at <= ?", [now]);
    const rows = await db.queryAll<ReplyRow>(
      "SELECT id, recipient, phone_id, reply_text, attempts, expires_at FROM whatsapp_reply_outbox WHERE status IN ('PENDING', 'SENDING') AND next_attempt_at <= ? AND expires_at > ? ORDER BY next_attempt_at LIMIT ?", [now, now, limit]
    );
    for (const row of rows) {
      const attempt = Number(row.attempts) + 1;
      const lease = new Date(Date.now() + 120_000).toISOString();
      const claimed = await db.execute(
        "UPDATE whatsapp_reply_outbox SET status = 'SENDING', attempts = ?, next_attempt_at = ? WHERE id = ? AND attempts = ? AND status IN ('PENDING', 'SENDING') AND next_attempt_at <= ? AND expires_at > ?",
        [attempt, lease, row.id, row.attempts, now, now]
      );
      if (!claimed.changes) continue;
      let result: DeliveryResult;
      try { result = await dispatch(row.recipient, row.reply_text, row.phone_id); } catch { result = { sent: false }; }
      const retry = !result.sent && attempt < 6 && retryableMetaFailure(result.httpStatus, result.metaCode);
      const next = new Date(Date.now() + Math.min(3600_000, 30_000 * 2 ** (attempt - 1))).toISOString();
      const status = result.sent ? 'ACCEPTED' : retry ? 'PENDING' : 'FAILED';
      await db.execute(
        "UPDATE whatsapp_reply_outbox SET status = ?, next_attempt_at = ?, meta_message_id = ?, error_code = ?, reply_text = ?, recipient = ? WHERE id = ? AND attempts = ? AND status = 'SENDING'",
        [status, next, result.messageId ?? null, result.metaCode ?? result.httpStatus ?? null, retry ? row.reply_text : '', retry ? row.recipient : '', row.id, attempt]
      );
      if (!result.sent) console.warn('WhatsApp reply dispatch unsuccessful', { status, attempt, httpStatus: result.httpStatus, metaCode: result.metaCode });
    }
    await db.execute("DELETE FROM whatsapp_reply_outbox WHERE expires_at < ? AND status NOT IN ('PENDING', 'SENDING')", [new Date(Date.now() - 7 * 86400_000).toISOString()]);
  }

  static async recordStatus(messageId: string, status: string): Promise<void> {
    const normalized = ({ sent: 'SENT', delivered: 'DELIVERED', read: 'READ', failed: 'DELIVERY_FAILED' } as Record<string, string>)[status];
    if (!normalized) return;
    const allowed = normalized === 'SENT' ? ['ACCEPTED'] : normalized === 'DELIVERED' ? ['ACCEPTED', 'SENT'] : normalized === 'READ' ? ['ACCEPTED', 'SENT', 'DELIVERED'] : ['ACCEPTED', 'SENT'];
    await getDb().execute(`UPDATE whatsapp_reply_outbox SET status = ? WHERE meta_message_id = ? AND status IN (${allowed.map(() => '?').join(',')})`, [normalized, messageId, ...allowed]);
  }
}
