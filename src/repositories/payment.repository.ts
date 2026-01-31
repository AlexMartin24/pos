import { Payment } from '../models/payment.model';
import { getDb } from '../config/firebase';
import admin from 'firebase-admin';

const memoryByDocId = new Map<string, Payment>();
const memoryByMpId = new Map<string, Payment>();
const docId = (projectId: string, externalReference: string) => `${projectId}_${externalReference}`;
const toFirestore = (p: Payment) => ({
  id: p.id,
  projectId: p.projectId,
  externalReference: p.externalReference,
  provider: p.provider,
  title: p.title || null,
  description: p.description || null,
  preferenceId: p.preferenceId || null,
  checkoutUrl: p.checkoutUrl || null,
  providerPaymentId: p.providerPaymentId || null,
  amount: p.amount,
  currency: p.currency,
  status: p.status,
  metadata: p.metadata || {},
  callbackUrl: p.callbackUrl,
  createdAt: admin.firestore.Timestamp.fromDate(p.createdAt),
  updatedAt: admin.firestore.Timestamp.fromDate(p.updatedAt),
  paidAt: p.paidAt ? admin.firestore.Timestamp.fromDate(p.paidAt) : null,
  last_notified_status: p.last_notified_status || null,
  notification_retry_count: p.notification_retry_count || 0,
  notification_last_error: p.notification_last_error || null
});
const fromFirestore = (data: any): Payment => ({
  id: data.id,
  projectId: data.projectId,
  externalReference: data.externalReference,
  provider: data.provider,
  title: data.title || undefined,
  description: data.description || undefined,
  preferenceId: data.preferenceId || undefined,
  checkoutUrl: data.checkoutUrl || undefined,
  providerPaymentId: data.providerPaymentId ?? undefined,
  amount: data.amount,
  currency: data.currency,
  status: data.status,
  metadata: data.metadata || {},
  callbackUrl: data.callbackUrl,
  createdAt: data.createdAt instanceof admin.firestore.Timestamp ? data.createdAt.toDate() : new Date(data.createdAt),
  updatedAt: data.updatedAt instanceof admin.firestore.Timestamp ? data.updatedAt.toDate() : new Date(data.updatedAt),
  paidAt: data.paidAt ? (data.paidAt instanceof admin.firestore.Timestamp ? data.paidAt.toDate() : new Date(data.paidAt)) : null,
  last_notified_status: data.last_notified_status || undefined,
  notification_retry_count: data.notification_retry_count || 0,
  notification_last_error: data.notification_last_error || undefined
});

export const paymentRepository = {
  create: async (payment: Payment): Promise<Payment> => {
    const db = getDb();
    const id = docId(payment.projectId, payment.externalReference);
    if (db) {
      await db.collection('payments').doc(id).set(toFirestore(payment));
      if (payment.providerPaymentId) {
        await db.collection('payments').doc(id).update({ providerPaymentId: payment.providerPaymentId });
      }
      return payment;
    } else {
      memoryByDocId.set(id, payment);
      if (payment.providerPaymentId) memoryByMpId.set(payment.providerPaymentId, payment);
      return payment;
    }
  },
  updatePreferenceInfo: async (payment_id: string, preferenceId?: string, checkoutUrl?: string): Promise<void> => {
    const db = getDb();
    if (db) {
      const snap = await db.collection('payments').where('id', '==', payment_id).limit(1).get();
      if (snap.empty) return;
      const ref = snap.docs[0].ref;
      const patch: any = {};
      if (preferenceId) patch.preferenceId = preferenceId;
      if (checkoutUrl) patch.checkoutUrl = checkoutUrl;
      if (Object.keys(patch).length) {
        await ref.update(patch);
      }
    } else {
      for (const [k, p] of memoryByDocId.entries()) {
        if (p.id === payment_id) {
          if (preferenceId) p.preferenceId = preferenceId;
          if (checkoutUrl) p.checkoutUrl = checkoutUrl;
          memoryByDocId.set(k, p);
          break;
        }
      }
    }
  },
  updateStatus: async (payment_id: string, status: Payment['status'], mp_payment_id?: string): Promise<Payment | null> => {
    const db = getDb();
    if (db) {
      const snap = await db.collection('payments').where('id', '==', payment_id).limit(1).get();
      if (snap.empty) return null;
      const ref = snap.docs[0].ref;
      const data = snap.docs[0].data();
      const paidAt = status === 'approved' ? admin.firestore.Timestamp.fromDate(new Date()) : null;
      await ref.update({
        status,
        providerPaymentId: mp_payment_id || data.providerPaymentId || null,
        updatedAt: admin.firestore.Timestamp.fromDate(new Date()),
        paidAt
      });
      const updated = await ref.get();
      return fromFirestore(updated.data());
    } else {
      for (const [k, p] of memoryByDocId.entries()) {
        if (p.id === payment_id) {
          p.status = status;
          if (mp_payment_id) {
            p.providerPaymentId = mp_payment_id;
            memoryByMpId.set(mp_payment_id, p);
          }
          p.updatedAt = new Date();
          if (status === 'approved') p.paidAt = new Date();
          memoryByDocId.set(k, p);
          return p;
        }
      }
      return null;
    }
  },
  updateNotificationStatus: async (payment_id: string, status: Payment['status'], error?: string): Promise<void> => {
    const db = getDb();
    if (db) {
      const snap = await db.collection('payments').where('id', '==', payment_id).limit(1).get();
      if (snap.empty) return;
      const ref = snap.docs[0].ref;
      const data = snap.docs[0].data();
      const currentRetries = data.notification_retry_count || 0;
      
      const patch: any = {
        last_notified_status: status,
        notification_retry_count: currentRetries + (error ? 1 : 0),
        updatedAt: admin.firestore.Timestamp.fromDate(new Date())
      };
      
      if (error) {
        patch.notification_last_error = error;
      }

      await ref.update(patch);
    } else {
       // Memory fallback
       for (const [k, p] of memoryByDocId.entries()) {
        if (p.id === payment_id) {
          p.last_notified_status = status;
          if (error) {
             p.notification_retry_count = (p.notification_retry_count || 0) + 1;
             p.notification_last_error = error;
          }
          p.updatedAt = new Date();
          memoryByDocId.set(k, p);
          break;
        }
      }
    }
  },
  findByExternalReference: async (projectId: string, externalReference: string): Promise<Payment | null> => {
    const db = getDb();
    const id = docId(projectId, externalReference);
    if (db) {
      const doc = await db.collection('payments').doc(id).get();
      if (!doc.exists) return null;
      return fromFirestore(doc.data());
    } else {
      return memoryByDocId.get(id) || null;
    }
  },
  findByMpPaymentId: async (mp_payment_id: string): Promise<Payment | null> => {
    const db = getDb();
    if (db) {
      const snap = await db.collection('payments').where('providerPaymentId', '==', mp_payment_id).limit(1).get();
      if (snap.empty) return null;
      return fromFirestore(snap.docs[0].data());
    } else {
      return memoryByMpId.get(mp_payment_id) || null;
    }
  }
};
