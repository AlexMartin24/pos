import { Router } from 'express';
import { createPayment, getPaymentByExternalReference } from '../controllers/payments.controller';
import { authMiddleware } from '../middlewares/auth.middleware';

const router = Router();

router.post('/payments/create', authMiddleware, createPayment);
router.get('/payments/:externalReference', authMiddleware, getPaymentByExternalReference);

export default router;
