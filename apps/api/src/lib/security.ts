import crypto from 'node:crypto';

let generatedDevelopmentSecret: string | null = null;

function getJwtSecret(): string {
  const configuredSecret = process.env.JWT_SECRET;
  if (configuredSecret) {
    if (Buffer.byteLength(configuredSecret) < 32) {
      throw new Error('JWT_SECRET must be at least 32 bytes long.');
    }
    return configuredSecret;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be configured in production.');
  }

  if (!generatedDevelopmentSecret) {
    generatedDevelopmentSecret = crypto.randomBytes(32).toString('base64url');
  }
  return generatedDevelopmentSecret;
}

export interface TokenPayload {
  userId: string;
  email: string;
  jti?: string;
  iat: number;
  exp: number;
}

export class Security {
  static assertConfiguration(): void {
    getJwtSecret();
  }

  /**
   * Hashes a password using scrypt with a cryptographically secure random salt.
   */
  static hashPassword(password: string): { hash: string; salt: string } {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return { hash, salt };
  }

  /**
   * Constant-time password verification using scrypt and timingSafeEqual.
   */
  static verifyPassword(password: string, hash: string, salt: string): boolean {
    try {
      const derivedKey = crypto.scryptSync(password, salt, 64);
      const originalKey = Buffer.from(hash, 'hex');
      if (derivedKey.length !== originalKey.length) {
        return false;
      }
      return crypto.timingSafeEqual(derivedKey, originalKey);
    } catch {
      return false;
    }
  }

  static hashWhatsAppLinkCode(challengeId: string, code: string): string {
    return crypto.createHmac('sha256', getJwtSecret()).update(`${challengeId}:${code}`).digest('hex');
  }

  static verifyWhatsAppLinkCode(challengeId: string, code: string, expectedHash: string): boolean {
    const actual = Buffer.from(this.hashWhatsAppLinkCode(challengeId, code), 'hex');
    const expected = Buffer.from(expectedHash, 'hex');
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  }

  static generateCsrfToken(): string {
    return crypto.randomBytes(24).toString('base64url');
  }

  /**
   * Generates a signed, URL-safe JWT (HMAC-SHA256) valid for 7 days.
   */
  static generateToken(payload: { userId: string; email: string; jti?: string }): string {
    const header = { alg: 'HS256', typ: 'JWT' };
    const now = Math.floor(Date.now() / 1000);
    const fullPayload: TokenPayload = {
      userId: payload.userId,
      email: payload.email,
      jti: payload.jti ?? crypto.randomUUID(),
      iat: now,
      exp: now + 7 * 24 * 60 * 60, // 7 days expiration
    };

    const encodedHeader = Buffer.from(JSON.stringify(header)).toString('base64url');
    const encodedPayload = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
    const signature = crypto
      .createHmac('sha256', getJwtSecret())
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest('base64url');

    return `${encodedHeader}.${encodedPayload}.${signature}`;
  }

  /**
   * Verifies HMAC-SHA256 signature and checks expiration.
   */
  static verifyToken(token: string): TokenPayload | null {
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return null;

      const [encodedHeader, encodedPayload, signature] = parts;

      // Verify HMAC signature in constant time
      const expectedSignature = crypto
        .createHmac('sha256', getJwtSecret())
        .update(`${encodedHeader}.${encodedPayload}`)
        .digest('base64url');

      const expectedBuf = Buffer.from(expectedSignature);
      const signatureBuf = Buffer.from(signature);

      if (expectedBuf.length !== signatureBuf.length) return null;
      if (!crypto.timingSafeEqual(expectedBuf, signatureBuf)) return null;

      const header: unknown = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
      if (!header || typeof header !== 'object' || (header as { alg?: unknown }).alg !== 'HS256' || (header as { typ?: unknown }).typ !== 'JWT') {
        return null;
      }

      // Parse payload and require a complete, unexpired session claim set.
      const payload: TokenPayload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
      const now = Math.floor(Date.now() / 1000);
      if (
        !payload ||
        typeof payload.userId !== 'string' ||
        !payload.userId ||
        typeof payload.email !== 'string' ||
        !Number.isInteger(payload.iat) ||
        !Number.isInteger(payload.exp) ||
        payload.exp <= now
      ) {
        return null;
      }

      return payload;
    } catch {
      return null;
    }
  }
}
