import { Request, Response, NextFunction } from 'express';
import { getDb } from '../database/db.js';
import { AppError } from './error-handler.js';

interface IdempotencyRow {
  idempotency_key: string;
  user_id: string;
  method: string;
  path: string;
  status_code: number;
  response_body: string;
}

export function idempotencyMiddleware(req: Request, res: Response, next: NextFunction): void {
  const key = req.header('idempotency-key')?.trim();
  if (!key) {
    return next();
  }

  if (key.length > 128) {
    return next(new AppError('Idempotency-Key must be 128 characters or fewer.', 400, 'INVALID_IDEMPOTENCY_KEY'));
  }

  const userId = req.userId;
  if (!userId) {
    return next();
  }

  const method = req.method.toUpperCase();
  const path = req.baseUrl + req.path;

  (async () => {
    const db = getDb();
    const existing = await db.queryOne<IdempotencyRow>(
      `SELECT idempotency_key, user_id, method, path, status_code, response_body
       FROM idempotency_keys
       WHERE user_id = ? AND idempotency_key = ?`,
      [userId, key]
    );

    if (existing) {
      if (existing.method !== method || existing.path !== path) {
        throw new AppError(
          'Idempotency-Key has already been used for a different request.',
          409,
          'IDEMPOTENCY_KEY_REUSED'
        );
      }

      res.setHeader('X-Idempotency-Replay', 'true');
      res.status(existing.status_code).json(JSON.parse(existing.response_body));
      return;
    }

    const originalJson = res.json.bind(res);
    let capturedBody: unknown;
    let captured = false;

    res.json = ((body: unknown) => {
      capturedBody = body;
      captured = true;
      return originalJson(body);
    }) as Response['json'];

    res.on('finish', () => {
      if (!captured) return;
      if (res.statusCode >= 200 && res.statusCode < 300) {
        const serialized = JSON.stringify(capturedBody ?? {});
        db.execute(
          `INSERT INTO idempotency_keys (idempotency_key, user_id, method, path, status_code, response_body)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT (user_id, idempotency_key) DO NOTHING`,
          [key, userId, method, path, res.statusCode, serialized]
        ).catch((err) => {
          console.error('Failed to persist idempotency key:', err?.message || err);
        });
      }
    });

    next();
  })().catch(next);
}
