import { Request, Response, NextFunction } from 'express';
import { projectsRepository } from '../repositories/projects.repository';

export const authMiddleware = (req: Request, res: Response, next: NextFunction) => {
  const apiKey = req.header('x-api-key');
  if (!apiKey) {
    res.status(401).json({ error: 'missing_api_key' });
    return;
  }
  projectsRepository.findByApiKey(apiKey).then((proj) => {
    if (!proj || !proj.active) {
      res.status(401).json({ error: 'invalid_api_key' });
      return;
    }
    (req as any).project = proj;
    next();
  }).catch(() => {
    res.status(500).json({ error: 'auth_failed' });
  });
};
