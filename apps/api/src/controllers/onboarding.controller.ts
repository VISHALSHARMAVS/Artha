import { Request, Response, NextFunction } from 'express';
import { OnboardingService } from '../services/onboarding.service.js';
import { setSessionCookies } from './auth.controller.js';

export class OnboardingController {
  static async getCurrent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await OnboardingService.getCurrentSetup(req.userId);
      res.json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  static async submit(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await OnboardingService.completeOnboarding(req.body, req.userId);
      setSessionCookies(res, result.token, result.csrfToken);
      res.status(201).json({
        success: true,
        data: result,
        message: 'Onboarding completed successfully. Welcome to Artha.',
      });
    } catch (error) {
      next(error);
    }
  }
}
