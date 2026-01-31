import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { env } from '../config/env.config';

export const mpSignatureMiddleware = (req: Request, res: Response, next: NextFunction) => {
  if (env.MP_WEBHOOK_SECRET) {
    const signature = req.header('x-signature');
    if (!signature) {
      res.status(400).json({ error: 'missing_signature' });
      return;
    }
    const raw = (req as any).rawBody || '';
    const reqId = req.header('x-request-id') || '';
    let valid = false;
    if (signature.includes('=') && signature.includes(',')) {
      const parts = Object.fromEntries(
        signature.split(',').map((p) => {
          const [k, v] = p.trim().split('=');
          return [k, v];
        })
      ) as Record<string, string>;
      const ts = parts['ts'] || '';
      const v1 = parts['v1'] || '';
      const data = `${ts}:${reqId}:${raw}`;
      const expected = crypto.createHmac('sha256', env.MP_WEBHOOK_SECRET).update(data).digest('hex');
      valid = v1 === expected;
    } else {
      const expected = crypto.createHmac('sha256', env.MP_WEBHOOK_SECRET).update(raw).digest('hex');
      valid = signature === expected;
    }
    if (!valid) {
      res.status(401).json({ error: 'invalid_signature' });
      return;
    }
  }
  next();
};
