import crypto from 'node:crypto';
import { getDb } from '../database/db.js';

export interface SessionRecord {
  id: string;
  user_id: string;
  token_jti: string;
  csrf_token: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}

export class SessionRepository {
  static async create(input: {
    userId: string;
    tokenJti: string;
    csrfToken: string;
    expiresAt: string;
  }): Promise<SessionRecord> {
    const db = getDb();
    const id = `ses_${crypto.randomUUID().slice(0, 12)}`;
    await db.execute(
      `INSERT INTO sessions (id, user_id, token_jti, csrf_token, expires_at)
       VALUES (?, ?, ?, ?, ?)`,
      [id, input.userId, input.tokenJti, input.csrfToken, input.expiresAt]
    );
    const row = await db.queryOne<SessionRecord>('SELECT * FROM sessions WHERE id = ?', [id]);
    if (!row) {
      throw new Error('Failed to persist session');
    }
    return row;
  }

  static async findActiveByJti(jti: string): Promise<SessionRecord | undefined> {
    const db = getDb();
    return db.queryOne<SessionRecord>(
      `SELECT * FROM sessions
       WHERE token_jti = ?
         AND revoked_at IS NULL
         AND expires_at > ?`,
      [jti, new Date().toISOString()]
    );
  }

  static async revokeByJti(jti: string): Promise<void> {
    const db = getDb();
    await db.execute(
      `UPDATE sessions SET revoked_at = ? WHERE token_jti = ? AND revoked_at IS NULL`,
      [new Date().toISOString(), jti]
    );
  }

  static async revokeAllForUser(userId: string): Promise<void> {
    const db = getDb();
    await db.execute(
      `UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`,
      [new Date().toISOString(), userId]
    );
  }
}
