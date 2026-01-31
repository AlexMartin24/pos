import { getDb } from '../config/firebase';
import admin from 'firebase-admin';

export const eventsRepository = {
  logPaymentEvent: async (paymentId: string, provider: 'mercadopago', type: string, raw: any, ip?: string): Promise<void> => {
    const db = getDb();
    if (!db) return;
    await db.collection('payment_events').add({
      paymentId,
      provider,
      type,
      raw,
      ip: ip || null,
      receivedAt: admin.firestore.Timestamp.fromDate(new Date())
    });
  },

  logWebhookAttempt: async (data: {
    headers: any;
    body: any;
    ip?: string;
    processed: boolean;
    reason_if_failed?: string;
    payment_id?: string;
  }): Promise<void> => {
    const db = getDb();
    if (!db) return;
    await db.collection('webhook_logs').add({
      ...data,
      receivedAt: admin.firestore.Timestamp.fromDate(new Date())
    });
  }
};
