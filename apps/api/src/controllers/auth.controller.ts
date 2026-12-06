import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service.js';
import { CSRF_COOKIE_NAME, SESSION_COOKIE_NAME } from '../middleware/auth.js';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function setSessionCookies(res: Response, token: string, csrfToken: string): void {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    maxAge: SEVEN_DAYS_MS,
    path: '/',
  });
  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    sameSite: 'lax',
    secure: isProd,
    maxAge: SEVEN_DAYS_MS,
    path: '/',
  });
}

export function clearSessionCookies(res: Response): void {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie(SESSION_COOKIE_NAME, { httpOnly: true, sameSite: 'lax', secure: isProd, path: '/' });
  res.clearCookie(CSRF_COOKIE_NAME, { httpOnly: false, sameSite: 'lax', secure: isProd, path: '/' });
}

export class AuthController {
  static async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await AuthService.register(req.body);
      setSessionCookies(res, result.token, result.csrfToken);
      res.status(201).json({
        success: true,
        data: {
          user: result.user,
          token: result.token,
          csrfToken: result.csrfToken,
        },
        message: 'Account registered successfully. Welcome to Artha.',
      });
    } catch (error) {
      next(error);
    }
  }

  static async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await AuthService.login(req.body);
      setSessionCookies(res, result.token, result.csrfToken);
      res.status(200).json({
        success: true,
        data: {
          user: result.user,
          token: result.token,
          csrfToken: result.csrfToken,
        },
        message: 'Signed in successfully.',
      });
    } catch (error) {
      next(error);
    }
  }

  static async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await AuthService.logout(req.sessionJti);
      clearSessionCookies(res);
      res.status(200).json({
        success: true,
        message: 'Signed out successfully.',
      });
    } catch (error) {
      next(error);
    }
  }

  static async me(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await AuthService.getMe(req.userId);
      res.status(200).json({
        success: true,
        data: user,
      });
    } catch (error) {
      next(error);
    }
  }
}
