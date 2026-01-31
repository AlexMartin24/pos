import axios from 'axios';
import crypto from 'crypto';
import { Payment } from '../models/payment.model';
import { env } from '../config/env.config';
import { logger } from '../utils/logger';

const MAX_RETRIES = 3;

export const notificationService = {
  notifyResult: async (payment: Payment): Promise<void> => {
    if (payment.last_notified_status === payment.status) {
      return;
    }
    const body = {
      paymentId: payment.id,
      projectId: payment.projectId,
      externalReference: payment.externalReference,
      status: payment.status,
      amount: payment.amount,
      currency: payment.currency,
      payerEmail: payment.metadata?.customerEmail,
      mpPaymentId: payment.providerPaymentId,
      paidAt: payment.paidAt ? payment.paidAt.toISOString() : undefined,
      metadata: payment.metadata
    };
    const payload = JSON.stringify(body);
    const signature = env.PAYMENT_CALLBACK_SECRET
      ? crypto.createHmac('sha256', env.PAYMENT_CALLBACK_SECRET).update(payload).digest('hex')
      : '';
    let attempt = 0;
    let lastError: any;
    while (attempt < MAX_RETRIES) {
      try {
        attempt++;
        await axios.post(payment.callbackUrl, body, {
          headers: {
            'Content-Type': 'application/json',
            'x-payment-signature': signature
          },
          timeout: 10000
        });
        logger.info('Callback delivered', payment.externalReference, 'attempt', attempt);
        payment.last_notified_status = payment.status;
        return;
      } catch (err) {
        lastError = err;
        logger.warn('Callback failed', payment.externalReference, 'attempt', attempt);
        await new Promise((r) => setTimeout(r, 500 * attempt));
      }
    }
    logger.error('Callback permanently failed', payment.externalReference, lastError?.message || lastError);
  }
};
