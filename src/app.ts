import express from 'express';
import cors from 'cors';
import { env } from './config/env.config';
import { logger } from './utils/logger';
import paymentsRoutes from './routes/payments.routes';
import webhookRoutes from './routes/webhook.routes';
import adminRoutes from './routes/admin.routes';

const app = express();
app.use(cors());
app.use(express.json({
  verify: (req: any, _res, buf) => {
    req.rawBody = buf.toString();
  }
}));

app.use(paymentsRoutes);
app.use(webhookRoutes);
app.use(adminRoutes);

app.get('/health', (_req, res) => res.json({ ok: true }));

app.listen(env.PORT, () => {
  logger.info('Payment Orchestrator listening on port', env.PORT);
});
