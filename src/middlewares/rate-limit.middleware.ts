import { Request, Response, NextFunction } from 'express';

type Bucket = { count: number; windowStart: number };
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 5;
const buckets = new Map<string, Bucket>();

export const adminProjectsRateLimit = (req: Request, res: Response, next: NextFunction) => {
  const ip = req.ip || req.headers['x-forwarded-for']?.toString() || 'unknown';
  const now = Date.now();
  const b = buckets.get(ip);
  if (!b) {
    buckets.set(ip, { count: 1, windowStart: now });
    next();
    return;
  }
  if (now - b.windowStart >= WINDOW_MS) {
    buckets.set(ip, { count: 1, windowStart: now });
    next();
    return;
  }
  if (b.count >= MAX_REQUESTS) {
    res.status(429).json({ success: false, message: 'Rate limit exceeded' });
    return;
  }
  b.count += 1;
  buckets.set(ip, b);
  next();
};
