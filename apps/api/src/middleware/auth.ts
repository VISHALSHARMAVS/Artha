import crypto from 'node:crypto';
import { Request, Response, NextFunction } from 'express';
import { Security } from '../lib/security.js';
import { SessionRepository } from '../repositories/session.repository.js';
import { AppError } from './error-handler.js';

declare global {
  namespace Express {
    interface Request {
      userId: string;
      sessionJti?: string;
      requestId?: string;
    }
  }
}

export const DEFAULT_USER_ID = 'usr_artha_demo';
export const SESSION_COOKIE_NAME = 'artha_session';
export const CSRF_COOKIE_NAME = 'artha_csrf';

// List of public endpoints that do not require authentication
const PUBLIC_PATHS = [
  '/api/health',
  '/api/ready',
  '/api/v1/auth/register',
  '/api/v1/auth/login',
  '/api/v1/webhooks/whatsapp',
  '/api/v1/card-sync/ingest',
  '/webhooks/whatsapp',
];

const PRIVATE_DIAGNOSTIC_PATHS = ['/api/v1/whatsapp/test-connection', '/whatsapp/test-connection'];

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function authenticateRequest(req: Request, next: NextFunction): Promise<void> {
  const path = req.path;

  // 1. Frontend routes and the signed WhatsApp webhook aliases are public.
  if (!path.startsWith('/api') && !PRIVATE_DIAGNOSTIC_PATHS.includes(path)) {
    return next();
  }

  // 2. Public endpoints
  if (PUBLIC_PATHS.some((publicPath) => path === publicPath || path === `${publicPath}/`)) {
    return next();
  }

  const authHeader = req.header('authorization');
  const cookies = parseCookies(req.header('cookie'));
  const cookieToken = cookies[SESSION_COOKIE_NAME];

  let token: string | null = null;
  let usedCookieAuth = false;

  if (authHeader) {
    if (!authHeader.startsWith('Bearer ')) {
      throw new AppError('Unauthorized: Authentication token is invalid or has expired. Please sign in.', 401, 'UNAUTHORIZED');
    }
    token = authHeader.slice(7).trim();
  } else if (cookieToken) {
    token = cookieToken;
    usedCookieAuth = true;
  }

  if (token) {
    const payload = Security.verifyToken(token);
    if (!payload) {
      throw new AppError('Unauthorized: Authentication token is invalid or has expired. Please sign in.', 401, 'UNAUTHORIZED');
    }
    if (payload.userId === DEFAULT_USER_ID || payload.userId === 'usr_founder_vishal') {
      throw new AppError('This seeded demo session is no longer valid. Please sign in with your personal account.', 401, 'UNAUTHORIZED');
    }

    if (payload.jti) {
      const activeSession = await SessionRepository.findActiveByJti(payload.jti);
      if (!activeSession) {
        throw new AppError('Session has been revoked or expired. Please sign in again.', 401, 'SESSION_REVOKED');
      }

      // Enforce double-submit CSRF protection on cookie-authenticated mutations
      const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
      if (usedCookieAuth && isMutation) {
        const csrfCookie = cookies[CSRF_COOKIE_NAME];
        const csrfHeader = req.header('x-csrf-token');
        if (
          !csrfCookie ||
          !csrfHeader ||
          !timingSafeEquals(csrfCookie, csrfHeader) ||
          !timingSafeEquals(activeSession.csrf_token, csrfHeader)
        ) {
          throw new AppError('CSRF validation failed. Please refresh and try again.', 403, 'CSRF_INVALID');
        }
      }

      req.sessionJti = payload.jti;
    }

    req.userId = payload.userId;
    return next();
  }

  // Developer / test mode ONLY: allow x-user-id in automated test suite
  if (process.env.NODE_ENV === 'test') {
    const headerUserId = req.header('x-user-id');
    if (headerUserId && headerUserId.trim()) {
      req.userId = headerUserId.trim();
      return next();
    }
  }

  if (PRIVATE_DIAGNOSTIC_PATHS.includes(path)) {
    throw new AppError('Authentication required to inspect WhatsApp integration status.', 401, 'UNAUTHORIZED');
  }

  // Demo mode fallback: allow read-only exploration of sample data
  if (process.env.NODE_ENV !== 'production' || process.env.ALLOW_DEMO_MODE === 'true') {
    const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);

    if (isMutation && process.env.NODE_ENV !== 'test') {
      throw new AppError(
        'Authentication required. Shared demo data is protected against anonymous modifications. Please create a free account or sign in to record transactions.',
        401,
        'DEMO_MUTATION_FORBIDDEN'
      );
    }

    req.userId = DEFAULT_USER_ID;
    return next();
  }

  throw new AppError('Unauthorized: Authentication token is missing or has expired. Please sign in.', 401, 'UNAUTHORIZED');
}

export function authMiddleware(req: Request, res: Response, next: NextFunction): void {
  void res;
  authenticateRequest(req, next).catch(next);
}
