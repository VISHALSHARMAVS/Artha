import { Request, Response, NextFunction } from 'express';
import { LoanService } from '../services/loan.service.js';

export class LoanController {
  static async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const loans = await LoanService.getLoans(req.userId);
      res.json({ success: true, data: loans });
    } catch (error) {
      next(error);
    }
  }

  static async getSchedule(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const schedule = await LoanService.getAmortizationSchedule(req.params.id, req.userId);
      res.json({ success: true, data: schedule });
    } catch (error) {
      next(error);
    }
  }

  static preview(req: Request, res: Response, next: NextFunction): void {
    try {
      const { principal_paise, annual_interest_rate, tenure_months } = req.body;
      const preview = LoanService.calculatePreview(
        Number(principal_paise),
        Number(annual_interest_rate),
        Number(tenure_months)
      );
      res.json({ success: true, data: preview });
    } catch (error) {
      next(error);
    }
  }

  static async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const loan = await LoanService.createLoan(req.body, req.userId);
      res.status(201).json({ success: true, data: loan });
    } catch (error) {
      next(error);
    }
  }

  static async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const loan = await LoanService.updateLoan(req.params.id, req.body, req.userId);
      res.json({ success: true, data: loan });
    } catch (error) {
      next(error);
    }
  }

  static async listPayments(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payments = await LoanService.getLoanPayments(req.params.id, req.userId);
      res.json({ success: true, data: payments });
    } catch (error) {
      next(error);
    }
  }

  static async recordPayment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await LoanService.recordPayment(req.params.id, req.userId, req.body);
      res.status(201).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  static async reconcile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const loan = await LoanService.reconcileLoan(req.params.id, req.userId, req.body);
      res.json({ success: true, data: loan });
    } catch (error) {
      next(error);
    }
  }

  static async freedomSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const summary = await LoanService.getDebtFreedomSummary(req.userId);
      res.json({ success: true, data: summary });
    } catch (error) {
      next(error);
    }
  }

  static async simulatePrepayment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { loan_id, extra_monthly_paise } = req.body;
      const result = await LoanService.simulatePrepayment(
        loan_id,
        Number(extra_monthly_paise || 0),
        req.userId
      );
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
}
