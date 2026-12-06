import { Request, Response, NextFunction } from 'express';
import { AppError } from './error-handler.js';

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  message?: string;
  maxEntries?: number;
  keyExtractor?: (req: Request) => string;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const stores = new Map<string, Map<string, Bucket>>();

// Periodic cleanup of expired rate-limit entries to prevent unbounded memory growth
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const store of stores.values()) {
    for (const [k, b] of store.entries()) {
      if (now >= b.resetAt) {
        store.delete(k);
      }
    }
  }
}, 5 * 60 * 1000);
cleanupTimer.unref();

export function resetRateLimiters(): void {
  for (const store of stores.values()) {
    store.clear();
  }
}

export function getClientIp(req: Request): string {
  const trustProxy = Boolean(req.app?.get('trust proxy'));
  let rawIp = req.ip || req.socket?.remoteAddress || 'unknown';
  if (trustProxy) {
    const forwarded = req.header('x-forwarded-for');
    if (forwarded) {
      const first = forwarded.split(',')[0]?.trim();
      if (first) rawIp = first;
    }
  }
  return rawIp.replace(/^::ffff:/, '');
}

export function createRateLimiter(options: RateLimitOptions) {
  const store = new Map<string, Bucket>();
  const maxEntries = options.maxEntries ?? 10000;
  stores.set(options.keyPrefix, store);

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const subjectKey = options.keyExtractor ? options.keyExtractor(req) : getClientIp(req);
    const key = `${options.keyPrefix}:${subjectKey}`;

    let bucket = store.get(key);
    if (!bucket || now >= bucket.resetAt) {
      // Enforce bounded memory cap with expired sweep + oldest-key eviction
      if (store.size >= maxEntries) {
        for (const [k, b] of store.entries()) {
          if (now >= b.resetAt) store.delete(k);
        }
        if (store.size >= maxEntries) {
          const oldestKey = store.keys().next().value;
          if (oldestKey !== undefined) store.delete(oldestKey);
        }
      }
      bucket = { count: 0, resetAt: now + options.windowMs };
      store.set(key, bucket);
    }

    bucket.count += 1;

    const remaining = Math.max(0, options.maxRequests - bucket.count);
    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      next(
        new AppError(
          options.message || 'Too many requests. Please slow down and try again shortly.',
          429,
          'RATE_LIMIT_EXCEEDED'
        )
      );
      return;
    }

    next();
  };
}

// Higher IP threshold for shared NAT/office Wi-Fi, paired with strict per-account limiter
export const authIpRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 60,
  keyPrefix: 'auth-ip',
  message: 'Too many authentication attempts from this network. Please try again in 15 minutes.',
});

export const authAccountRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  keyPrefix: 'auth-account',
  keyExtractor: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return email || getClientIp(req);
  },
  message: 'Too many login attempts for this account. Please try again in 15 minutes.',
});

// Keep backward-compatible export name for /auth/register
export const authRateLimiter = authIpRateLimiter;

export const pdfRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  keyPrefix: 'pdf',
  message: 'Too many statement parsing requests. Please wait before uploading again.',
});

export const whatsappRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 40,
  keyPrefix: 'whatsapp',
  message: 'Too many WhatsApp requests. Please slow down.',
});

// Higher threshold for Meta Cloud API webhook deliveries & retries from shared Meta egress IPs
export const whatsappWebhookRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 300,
  keyPrefix: 'whatsapp-webhook',
  message: 'Webhook rate limit exceeded.',
});
