import { Request, Response, NextFunction } from 'express';
import { CfoService } from '../services/ai/cfo.service.js';

export class CfoController {
  static async getBriefing(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await CfoService.getBriefing(req.userId);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async ask(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await CfoService.ask(req.userId, req.body.question);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
}
