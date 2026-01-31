import { getDb } from '../config/firebase';
import admin from 'firebase-admin';

export const eventsRepository = {
  logPaymentEvent: async (paymentId: string, provider: 'mercadopago', type: string, raw: any): Promise<void> => {
    const db = getDb();
    if (!db) return;
    await db.collection('payment_events').add({
      paymentId,
      provider,
      type,
      raw,
      receivedAt: admin.firestore.Timestamp.fromDate(new Date())
    });
  }
};
