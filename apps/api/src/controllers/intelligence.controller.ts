import { Request, Response, NextFunction } from 'express';
import { IntelligenceService } from '../services/intelligence.service.js';

export class IntelligenceController {
  static async getSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const report = await IntelligenceService.getFullReport(req.userId);
      res.json({ success: true, data: report });
    } catch (error) {
      next(error);
    }
  }
}
