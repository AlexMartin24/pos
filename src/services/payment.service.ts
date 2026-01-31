import { v4 as uuid } from 'uuid';
import { Payment } from '../models/payment.model';
import { paymentRepository } from '../repositories/payment.repository';
import { mercadoPagoService } from './mercadoPago.service';
import { projectsRepository } from '../repositories/projects.repository';

export const paymentService = {
  createPaymentAndPreference: async (data: {
    projectId: string;
    externalReference: string;
    title?: string;
    description?: string;
    amount: number;
    currency: string;
    payerEmail: string;
    metadata?: any;
    callbackUrl: string;
    notification_url: string;
  }): Promise<Payment & { preferenceId: string; init_point?: string }> => {
    const now = new Date();
    const project = await projectsRepository.findById(data.projectId);
    const payment: Payment = {
      id: `pay_${uuid()}`,
      projectId: data.projectId,
      externalReference: data.externalReference,
      provider: 'mercadopago',
      title: data.title,
      description: data.description,
      amount: data.amount,
      currency: data.currency,
      status: 'pending',
      metadata: {
        ...data.metadata,
        customerEmail: data.payerEmail
      },
      callbackUrl: data.callbackUrl || project?.callbackUrl || '',
      createdAt: now,
      updatedAt: now,
      paidAt: null
    };
    await paymentRepository.create(payment);
    const pref = await mercadoPagoService.createPreference({
      project_id: data.projectId,
      external_reference: data.externalReference,
      amount: data.amount,
      currency: data.currency,
      payerEmail: data.payerEmail,
      notification_url: data.notification_url,
      back_urls: {
        success: payment.callbackUrl,
        failure: payment.callbackUrl,
        pending: payment.callbackUrl
      },
      auto_return: 'approved'
    });
    payment.preferenceId = pref.id;
    // En producción usamos init_point. sandbox_init_point es solo para pruebas con usuarios de prueba.
    payment.checkoutUrl = pref.init_point;
    await paymentRepository.updatePreferenceInfo(payment.id, payment.preferenceId, payment.checkoutUrl);
    await paymentRepository.updateStatus(payment.id, payment.status);
    return { ...payment, preferenceId: pref.id, init_point: pref.init_point };
  },
  getByExternalReference: async (project_id: string, external_reference: string): Promise<Payment | null> => {
    return paymentRepository.findByExternalReference(project_id, external_reference);
  },
  updateStatusFromMp: async (mp_payment_id: string, status: Payment['status']): Promise<Payment | null> => {
    const p = await paymentRepository.findByMpPaymentId(mp_payment_id);
    if (!p) return null;
    return paymentRepository.updateStatus(p.id, status, mp_payment_id);
  }
};
