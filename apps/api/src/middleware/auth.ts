import { Request, Response, NextFunction } from 'express';
import { Security } from '../lib/security.js';
import { AppError } from './error-handler.js';

declare global {
  namespace Express {
    interface Request {
      userId: string;
    }
  }
}

export const DEFAULT_USER_ID = 'usr_artha_demo';

// List of public endpoints that do not require authentication
const PUBLIC_PATHS = [
  '/api/health',
  '/api/v1/auth/register',
  '/api/v1/auth/login',
  '/api/v1/webhooks/whatsapp',
  '/webhooks/whatsapp',
];

const PRIVATE_DIAGNOSTIC_PATHS = ['/api/v1/whatsapp/test-connection', '/whatsapp/test-connection'];

export function authMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const path = req.path;

  // 1. Frontend routes and the signed WhatsApp webhook aliases are public.
  // The diagnostic endpoint is private even though it has a legacy non-API path.
  if (!path.startsWith('/api') && !PRIVATE_DIAGNOSTIC_PATHS.includes(path)) {
    return next();
  }

  // 2. Check if current API request path is public
  if (PUBLIC_PATHS.some((publicPath) => path === publicPath || path === `${publicPath}/`)) {
    return next();
  }

  const authHeader = req.header('authorization');
  if (authHeader) {
    if (!authHeader.startsWith('Bearer ')) {
      throw new AppError('Unauthorized: Authentication token is invalid or has expired. Please sign in.', 401, 'UNAUTHORIZED');
    }
    const token = authHeader.slice(7).trim();
    const payload = Security.verifyToken(token);
    if (payload) {
      if (payload.userId === DEFAULT_USER_ID || payload.userId === 'usr_founder_vishal') {
        throw new AppError('This seeded demo session is no longer valid. Please sign in with your personal account.', 401, 'UNAUTHORIZED');
      }
      req.userId = payload.userId;
      return next();
    }
    throw new AppError('Unauthorized: Authentication token is invalid or has expired. Please sign in.', 401, 'UNAUTHORIZED');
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
    // Prevent anonymous users from corrupting or mutating shared demo financial records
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

  // Reject unauthenticated requests in production if demo mode is explicitly disabled
  throw new AppError('Unauthorized: Authentication token is missing or has expired. Please sign in.', 401, 'UNAUTHORIZED');
}
