import { Request, Response, NextFunction } from 'express';
import { PlanningService } from '../services/planning.service.js';

export class PlanningController {
  static async getTaxComparison(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await PlanningService.compareTax(req.userId);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async compareTaxCustom(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await PlanningService.compareTax(req.userId, req.body);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async getFireProjection(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await PlanningService.getFireProjection(req.userId);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async simulateScenario(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await PlanningService.simulateScenario(req.userId, req.body);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static getEducation(_req: Request, res: Response): void {
    res.json({ success: true, data: PlanningService.getEducationCatalog() });
  }
}
