import type { Request, Response, NextFunction } from 'express';
import { CardSyncService } from '../services/card-sync.service.js';
import { AppError } from '../middleware/error-handler.js';
import { DEFAULT_USER_ID } from '../middleware/auth.js';

function realUser(req: Request): string {
  if (!req.userId || req.userId === DEFAULT_USER_ID || req.userId === 'usr_founder_vishal') throw new AppError('Sign in to manage card sync',401,'UNAUTHORIZED');
  return req.userId;
}
export class CardSyncController {
  static async create(req: Request,res: Response,next: NextFunction) {
    try { res.set('Cache-Control','no-store').status(201).json({success:true,data:await CardSyncService.createToken(realUser(req))}); } catch(err) { next(err); }
  }
  static async revoke(req: Request,res: Response,next: NextFunction) {
    try { await CardSyncService.revoke(realUser(req)); res.json({success:true,data:{revoked:true}}); } catch(err) { next(err); }
  }
  static async status(req: Request,res: Response,next: NextFunction) {
    try { res.set('Cache-Control','no-store').json({success:true,data:await CardSyncService.status(realUser(req))}); } catch(err) { next(err); }
  }
  static async ingest(req: Request,res: Response,next: NextFunction) {
    try {
      const token = req.get('Authorization')?.match(/^Bearer (.+)$/)?.[1] || '';
      const message = req.body?.message;
      if (typeof message !== 'string' || !message.trim() || message.length > 1600) throw new AppError('Invalid alert payload',400,'INVALID_ALERT');
      res.set('Cache-Control','no-store').json({success:true,data:await CardSyncService.ingest(token,message)});
    } catch(err) { next(err); }
  }
  static async dismiss(req: Request,res: Response,next: NextFunction) {
    try { await CardSyncService.dismiss(realUser(req),req.params.id); res.json({success:true,data:{dismissed:true}}); } catch(err) { next(err); }
  }
}
