import { Request, Response, NextFunction } from 'express';
import { ReportService } from '../services/report.service.js';

export class ReportController {
  static async getCashFlow(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const months = req.query.months ? parseInt(req.query.months as string, 10) : 6;
      const history = await ReportService.getCashFlowHistory(req.userId, months);
      res.json({ success: true, data: history });
    } catch (error) {
      next(error);
    }
  }

  static async getCategoryBreakdown(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const now = new Date();
      const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const monthYear = (req.query.month_year as string) || defaultMonth;

      const breakdown = await ReportService.getCategoryBreakdown(req.userId, monthYear);
      res.json({ success: true, data: breakdown });
    } catch (error) {
      next(error);
    }
  }

  static async exportData(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const format = ((req.query.format as string) || 'csv').toLowerCase();
      if (format === 'json') {
        const data = await ReportService.exportTransactionsJson(req.userId);
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="artha-transactions-${Date.now()}.json"`);
        res.json({ success: true, data });
        return;
      }

      const csv = await ReportService.exportTransactionsCsv(req.userId);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="artha-transactions-${Date.now()}.csv"`);
      res.status(200).send(csv);
    } catch (error) {
      next(error);
    }
  }
}
