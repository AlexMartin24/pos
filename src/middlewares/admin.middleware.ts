import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env.config';

export const adminMiddleware = (req: Request, res: Response, next: NextFunction) => {
  const key = req.header('x-admin-key');
  if (!key) {
    res.status(401).json({ success: false, message: 'Missing admin key' });
    return;
  }
  if (!env.ADMIN_SECRET_KEY || key !== env.ADMIN_SECRET_KEY) {
    res.status(403).json({ success: false, message: 'Invalid admin key' });
    return;
  }
  next();
};
