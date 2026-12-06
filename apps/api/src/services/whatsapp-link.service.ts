import crypto from 'node:crypto';
import { getDb, transaction } from '../database/db.js';
import { UserRepository, normalizePhoneNumber, UserRecord } from '../repositories/user.repository.js';
import { Security } from '../lib/security.js';
import { AppError } from '../middleware/error-handler.js';

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;
const MAX_CHALLENGES_PER_HOUR = 5;
const challengeRequestsByUser = new Map<string, number[]>();

interface LinkChallenge {
  id: string;
  user_id: string;
  phone_number: string;
  code_hash: string;
  expires_at: string;
  attempts: number;
}

export class WhatsAppLinkService {
  static async startChallenge(userId: string, rawPhoneNumber: string): Promise<{
    phone_number: string;
    verification_code: string;
    expires_at: string;
  }> {
    const normalizedPhone = normalizePhoneNumber(rawPhoneNumber);
    const digitCount = normalizedPhone.replace(/\D/g, '').length;
    if (digitCount < 10 || digitCount > 15) {
      throw new AppError('Enter a valid WhatsApp phone number.', 400, 'INVALID_PHONE_NUMBER');
    }

    if (!(await UserRepository.findById(userId))) {
      throw new AppError('User profile not found.', 404, 'USER_NOT_FOUND');
    }

    const owner = await UserRepository.findByPhoneNumber(normalizedPhone);
    if (owner?.id === userId && owner.whatsapp_linked) {
      throw new AppError('This WhatsApp number is already linked to your account.', 409, 'PHONE_ALREADY_LINKED');
    }
    if (owner && owner.id !== userId) {
      throw new AppError('This WhatsApp number is linked to another Artha account.', 409, 'PHONE_IN_USE');
    }

    const db = getDb();
    const existingChallenges = await db.queryAll<{ user_id: string; expires_at: string }>(`
      SELECT user_id, expires_at FROM whatsapp_link_challenges WHERE phone_number = ?
    `, [normalizedPhone]);
    const activeOtherUserChallenge = existingChallenges.find((challenge) =>
      challenge.user_id !== userId && Date.parse(challenge.expires_at) > Date.now()
    );
    if (activeOtherUserChallenge) {
      throw new AppError('A link request is already pending for this number. Try again later.', 409, 'PHONE_LINK_PENDING');
    }

    const now = Date.now();
    const recentRequests = (challengeRequestsByUser.get(userId) || []).filter((timestamp) => now - timestamp < 60 * 60 * 1000);
    if (recentRequests.length >= MAX_CHALLENGES_PER_HOUR) {
      throw new AppError('Too many WhatsApp link requests. Try again in an hour.', 429, 'PHONE_LINK_RATE_LIMIT');
    }
    recentRequests.push(now);
    challengeRequestsByUser.set(userId, recentRequests);

    const id = crypto.randomUUID();
    const verificationCode = String(crypto.randomInt(100000, 1000000));
    const expiresAt = new Date(Date.now() + CODE_TTL_MS).toISOString();

    await transaction(async () => {
      await db.execute('DELETE FROM whatsapp_link_challenges WHERE user_id = ? OR phone_number = ?', [userId, normalizedPhone]);
      await db.execute(`
        INSERT INTO whatsapp_link_challenges (id, user_id, phone_number, code_hash, expires_at)
        VALUES (?, ?, ?, ?, ?)
      `, [id, userId, normalizedPhone, Security.hashWhatsAppLinkCode(id, verificationCode), expiresAt]);
    });

    return {
      phone_number: normalizedPhone,
      verification_code: verificationCode,
      expires_at: expiresAt,
    };
  }

  static async confirmFromWhatsApp(rawSenderPhone: string, verificationCode: string): Promise<UserRecord | null> {
    const normalizedPhone = normalizePhoneNumber(rawSenderPhone);
    const db = getDb();
    const challenge = await db.queryOne<LinkChallenge>(`
      SELECT id, user_id, phone_number, code_hash, expires_at, attempts
      FROM whatsapp_link_challenges WHERE phone_number = ?
    `, [normalizedPhone]);

    if (!challenge) return null;

    if (Date.parse(challenge.expires_at) <= Date.now() || challenge.attempts >= MAX_CODE_ATTEMPTS) {
      await db.execute('DELETE FROM whatsapp_link_challenges WHERE id = ?', [challenge.id]);
      return null;
    }

    if (!Security.verifyWhatsAppLinkCode(challenge.id, verificationCode, challenge.code_hash)) {
      const attempts = challenge.attempts + 1;
      if (attempts >= MAX_CODE_ATTEMPTS) {
        await db.execute('DELETE FROM whatsapp_link_challenges WHERE id = ?', [challenge.id]);
      } else {
        await db.execute('UPDATE whatsapp_link_challenges SET attempts = ? WHERE id = ?', [attempts, challenge.id]);
      }
      return null;
    }

    const owner = await UserRepository.findByPhoneNumber(normalizedPhone);
    if (owner && owner.id !== challenge.user_id) {
      await db.execute('DELETE FROM whatsapp_link_challenges WHERE id = ?', [challenge.id]);
      return null;
    }

    let linkedUser: UserRecord | null = null;
    await transaction(async () => {
      await UserRepository.linkPhoneNumber(challenge.user_id, normalizedPhone);
      await db.execute('DELETE FROM whatsapp_link_challenges WHERE id = ?', [challenge.id]);
      linkedUser = (await UserRepository.findById(challenge.user_id)) ?? null;
    });

    return linkedUser;
  }
}
