import axios from 'axios';
import crypto from 'crypto';
import { Payment } from '../models/payment.model';
import { env } from '../config/env.config';
import { logger } from '../utils/logger';
import { paymentRepository } from '../repositories/payment.repository';

const MAX_RETRIES = 3;

export const notificationService = {
  notifyResult: async (payment: Payment): Promise<void> => {
    // Idempotency check: if we already successfully notified this status, skip
    if (payment.last_notified_status === payment.status) {
      logger.info('Notification skipped (already notified)', payment.externalReference);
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
      paidAt: payment.paidAt ? (typeof payment.paidAt === 'string' ? payment.paidAt : payment.paidAt.toISOString()) : undefined,
      metadata: payment.metadata
    };
    const payload = JSON.stringify(body);
    const signature = env.PAYMENT_CALLBACK_SECRET
      ? crypto.createHmac('sha256', env.PAYMENT_CALLBACK_SECRET).update(payload).digest('hex')
      : '';
    
    let attempt = 0;
    let lastError: any;
    let success = false;

    while (attempt < MAX_RETRIES && !success) {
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
        success = true;
      } catch (err: any) {
        lastError = err;
        logger.warn('Callback failed', payment.externalReference, 'attempt', attempt, err.message);
        await new Promise((r) => setTimeout(r, 1000 * attempt)); // Exponential backoffish
      }
    }

    if (success) {
      // Update success state (clears error if any)
      await paymentRepository.updateNotificationStatus(payment.id, payment.status);
    } else {
      // Update failure state (increments retry count, saves error)
      const errorMsg = lastError?.message || String(lastError);
      logger.error('Callback permanently failed', payment.externalReference, errorMsg);
      await paymentRepository.updateNotificationStatus(payment.id, payment.status, errorMsg); // We keep the status we TRIED to notify, but log error
    }
  }
};
