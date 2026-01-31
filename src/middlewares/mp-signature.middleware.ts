import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { env } from '../config/env.config';
import { logger } from '../utils/logger';
import { eventsRepository } from '../repositories/events.repository';

export const mpSignatureMiddleware = async (req: Request, res: Response, next: NextFunction) => {
  // Helper for logging failure
  const logFailure = async (reason: string, details?: any) => {
    logger.warn(`Webhook rejected: ${reason}`, { ip: req.ip, ...details });
    try {
      await eventsRepository.logWebhookAttempt({
        headers: req.headers,
        body: req.body,
        ip: req.ip || 'unknown',
        processed: false,
        reason_if_failed: reason
      });
    } catch (err) {
      logger.error('Failed to log webhook rejection to Firestore', err);
    }
  };

  // 2️⃣ Rechazar webhooks si falta firma en PROD (o si el secreto no está configurado)
  if (!env.MP_WEBHOOK_SECRET) {
    await logFailure('server_configuration_error_missing_secret');
    res.status(500).json({ error: 'server_configuration_error' });
    return;
  }

  const signature = req.header('x-signature');
  const reqId = req.header('x-request-id');

  if (!signature || !reqId) {
    await logFailure('missing_signature_headers');
    res.status(401).json({ error: 'missing_signature_headers' });
    return;
  }

  const parts = signature.split(',').reduce((acc, part) => {
    const [key, value] = part.split('=');
    if (key && value) acc[key.trim()] = value.trim();
    return acc;
  }, {} as Record<string, string>);

  const ts = parts['ts'];
  const hash = parts['v1'];

  if (!ts || !hash) {
    await logFailure('invalid_signature_format', { signature });
    res.status(401).json({ error: 'invalid_signature_format' });
    return;
  }

  // Validar template oficial: id:[data.id];request-id:[x-request-id];ts:[ts];
  // Si falta data.id en el body o query, no podemos validar con este template.
  const dataId = req.body?.data?.id || req.query['data.id'];
  
  if (!dataId) {
     await logFailure('missing_data_id');
     res.status(401).json({ error: 'missing_data_id' });
     return;
  }

  const manifest = `id:${dataId};request-id:${reqId};ts:${ts};`;
  const hmac = crypto.createHmac('sha256', env.MP_WEBHOOK_SECRET);
  const digest = hmac.update(manifest).digest('hex');

  if (digest !== hash) {
    await logFailure('invalid_signature', { received: hash, calculated: digest, manifest });
    res.status(401).json({ error: 'invalid_signature' });
    return;
  }

  next();
};
