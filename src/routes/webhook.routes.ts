import { Router } from 'express';
import { mercadopagoWebhook } from '../controllers/webhook.controller';
import { mpSignatureMiddleware } from '../middlewares/mp-signature.middleware';

const router = Router();

router.post('/webhook/mercadopago', mpSignatureMiddleware, mercadopagoWebhook);

export default router;
