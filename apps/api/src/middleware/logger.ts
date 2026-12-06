import crypto from 'node:crypto';
import { Request, Response, NextFunction } from 'express';

const SENSITIVE_QUERY_KEYS = ['token', 'password', 'secret', 'key', 'code', 'phone', 'authorization'];

export function redactSensitiveUrl(rawUrl: string): string {
  const qIndex = rawUrl.indexOf('?');
  if (qIndex === -1) return rawUrl;

  const base = rawUrl.slice(0, qIndex);
  const query = rawUrl.slice(qIndex + 1);
  const redactedParams = query
    .split('&')
    .map((pair) => {
      const eqIdx = pair.indexOf('=');
      if (eqIdx === -1) return pair;
      const k = pair.slice(0, eqIdx);
      if (SENSITIVE_QUERY_KEYS.some((s) => k.toLowerCase().includes(s))) {
        return `${k}=[REDACTED]`;
      }
      return pair;
    })
    .join('&');

  return `${base}?${redactedParams}`;
}

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  const requestId = req.header('x-request-id')?.trim() || crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const { method, originalUrl } = req;

  res.on('finish', () => {
    const duration = Date.now() - start;
    const statusCode = res.statusCode;

    const logData = {
      timestamp: new Date().toISOString(),
      requestId,
      method,
      path: redactSensitiveUrl(originalUrl),
      status: statusCode,
      durationMs: duration,
      userAgent: req.get('user-agent') || 'internal',
    };

    if (statusCode >= 500) {
      console.error(JSON.stringify({ level: 'ERROR', ...logData }));
    } else if (statusCode >= 400) {
      console.warn(JSON.stringify({ level: 'WARN', ...logData }));
    } else {
      console.log(JSON.stringify({ level: 'INFO', ...logData }));
    }
  });

  next();
}
