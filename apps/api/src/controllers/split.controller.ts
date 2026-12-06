import { Request, Response, NextFunction } from 'express';
import { SplitService } from '../services/split.service.js';

export class SplitController {
  static async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      let isSettled: boolean | undefined = undefined;
      if (req.query.is_settled !== undefined) {
        isSettled = req.query.is_settled === 'true' || req.query.is_settled === '1';
      }

      const receivables = await SplitService.listReceivables(req.userId, isSettled);
      res.json({ success: true, data: receivables });
    } catch (error) {
      next(error);
    }
  }

  static async summary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const summary = await SplitService.getSummary(req.userId);
      res.json({ success: true, data: summary });
    } catch (error) {
      next(error);
    }
  }

  static async settle(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await SplitService.settleReceivable(req.params.id, req.userId, req.body);
      res.json({
        success: true,
        data: updated,
        message: 'Split payment settled and account balance credited successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  static async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await SplitService.deleteReceivable(req.params.id, req.userId);
      res.json({ success: true, message: 'Split receivable deleted successfully' });
    } catch (error) {
      next(error);
    }
  }

  static async exportCsv(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const csv = await SplitService.exportSplitsCsv(req.userId);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="artha-reimbursements-${Date.now()}.csv"`);
      res.status(200).send(csv);
    } catch (error) {
      next(error);
    }
  }
}
