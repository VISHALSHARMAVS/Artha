import { Request, Response, NextFunction } from 'express';
import { WealthService } from '../services/wealth.service.js';

export class WealthController {
  static async getProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await WealthService.getProfileAndIncome(req.userId);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async upsertProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await WealthService.upsertProfile(req.userId, req.body);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async addIncomeSource(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await WealthService.addIncomeSource(req.userId, req.body);
      res.status(201).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async deleteIncomeSource(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await WealthService.deleteIncomeSource(req.params.id, req.userId);
      res.json({ success: true, message: 'Income source removed' });
    } catch (error) {
      next(error);
    }
  }

  static async getHoldings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await WealthService.getHoldingsPortfolio(req.userId);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async createHolding(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await WealthService.createHolding(req.userId, req.body);
      res.status(201).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async listHoldingTransactions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await WealthService.listHoldingTransactions(req.params.id, req.userId);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async recordHoldingTransaction(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await WealthService.recordHoldingTransaction(req.params.id, req.userId, req.body);
      res.status(201).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async deleteHolding(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await WealthService.deleteHolding(req.params.id, req.userId);
      res.json({ success: true, message: 'Asset holding deleted' });
    } catch (error) {
      next(error);
    }
  }

  static async getNetWorth(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await WealthService.getNetWorth(req.userId);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async captureSnapshot(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await WealthService.captureNetWorthSnapshot(req.userId);
      res.status(201).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async listGoals(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await WealthService.listGoals(req.userId);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async createGoal(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await WealthService.createGoal(req.userId, req.body);
      res.status(201).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async updateGoal(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await WealthService.updateGoal(req.params.id, req.userId, req.body);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async deleteGoal(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await WealthService.deleteGoal(req.params.id, req.userId);
      res.json({ success: true, message: 'Goal deleted' });
    } catch (error) {
      next(error);
    }
  }
}
