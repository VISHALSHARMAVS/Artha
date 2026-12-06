import { Request, Response, NextFunction } from 'express';
import { CategoryService } from '../services/category.service.js';

export class CategoryController {
  static async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const categories = await CategoryService.getCategoriesForUser(req.userId);
      res.json({ success: true, data: categories });
    } catch (error) {
      next(error);
    }
  }

  static async suggest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { description } = req.body;
      const suggested = await CategoryService.suggestCategory(description || '', req.userId);
      res.json({ success: true, data: suggested });
    } catch (error) {
      next(error);
    }
  }
}
