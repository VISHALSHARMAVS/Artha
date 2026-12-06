import { Request, Response, NextFunction } from 'express';
import { AccountService } from '../services/account.service.js';

export class AccountController {
  static async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const accounts = await AccountService.getAccounts(req.userId);
      res.json({ success: true, data: accounts });
    } catch (error) {
      next(error);
    }
  }

  static async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const account = await AccountService.getAccount(req.params.id, req.userId);
      res.json({ success: true, data: account });
    } catch (error) {
      next(error);
    }
  }

  static async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const created = await AccountService.createAccount(req.body, req.userId);
      res.status(201).json({ success: true, data: created });
    } catch (error) {
      next(error);
    }
  }

  static async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await AccountService.deleteAccount(req.params.id, req.userId);
      res.json({ success: true, message: 'Account deleted successfully' });
    } catch (error) {
      next(error);
    }
  }
}
