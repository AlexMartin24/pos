import { Router } from 'express';
import { createProject } from '../controllers/admin.controller';
import { adminMiddleware } from '../middlewares/admin.middleware';
import { adminProjectsRateLimit } from '../middlewares/rate-limit.middleware';

const router = Router();

router.post('/admin/projects', adminMiddleware, adminProjectsRateLimit, createProject);

export default router;
