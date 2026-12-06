import { Request, Response, NextFunction } from 'express';
import { TransactionService } from '../services/transaction.service.js';

export class TransactionController {
  static async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;

      const result = await TransactionService.listTransactions({
        userId: req.userId,
        type: req.query.type as any,
        accountId: req.query.account_id as string,
        categoryId: req.query.category_id as string,
        startDate: req.query.start_date as string,
        endDate: req.query.end_date as string,
        search: req.query.search as string,
        page,
        limit,
      });

      res.json({
        success: true,
        data: result.transactions,
        pagination: {
          total: result.total,
          page,
          limit,
          totalPages: Math.ceil(result.total / limit),
        },
      });
    } catch (error) {
      next(error);
    }
  }

  static async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const tx = await TransactionService.getTransaction(req.params.id, req.userId);
      res.json({ success: true, data: tx });
    } catch (error) {
      next(error);
    }
  }

  static async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const tx = await TransactionService.recordTransaction(req.body, req.userId);
      res.status(201).json({ success: true, data: tx });
    } catch (error) {
      next(error);
    }
  }

  static async quickAdd(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const tx = await TransactionService.quickAdd(req.body, req.userId);
      res.status(201).json({ success: true, data: tx });
    } catch (error) {
      next(error);
    }
  }

  static async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const tx = await TransactionService.updateTransaction(req.params.id, req.body, req.userId);
      res.json({ success: true, data: tx, message: 'Transaction updated and account balance updated successfully' });
    } catch (error) {
      next(error);
    }
  }

  static async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await TransactionService.deleteTransaction(req.params.id, req.userId);
      res.json({ success: true, message: 'Transaction deleted and account balance updated successfully' });
    } catch (error) {
      next(error);
    }
  }

  static async undo(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const tx = await TransactionService.undoLatestTransaction(req.userId);
      res.json({ success: true, data: tx, message: 'Latest transaction undone and account balance restored' });
    } catch (error) {
      next(error);
    }
  }
}
