import { Request, Response } from 'express';
import { mercadoPagoService } from '../services/mercadoPago.service';
import { paymentRepository } from '../repositories/payment.repository';
import { notificationService } from '../services/notification.service';
import { eventsRepository } from '../repositories/events.repository';
import { logger } from '../utils/logger';

export const mercadopagoWebhook = async (req: Request, res: Response) => {
  try {
    const topic = req.query.topic || req.query.type;
    const id = req.query.id || req.query['data.id'];
    
    // Log para depuración
    logger.info('Webhook received:', { query: req.query, body: req.body });

    let mp_payment_id: string | undefined;

    // Caso 1: Notificación tipo "payment" vía Query Params (IPN legacy o Webhooks v1)
    if (topic === 'payment' && id) {
      mp_payment_id = String(id);
    }
    // Caso 2: Webhook payload JSON (action: payment.created / payment.updated)
    else if (req.body?.type === 'payment' || req.body?.action?.startsWith('payment.')) {
      mp_payment_id = req.body?.data?.id ? String(req.body.data.id) : undefined;
    }
    // Fallback: intentar leer data.id directamente del body si existe
    else if (req.body?.data?.id) {
       mp_payment_id = String(req.body.data.id);
    }

    if (!mp_payment_id) {
      logger.info('Webhook ignored: No payment ID found');
      res.status(200).json({ received: true });
      return;
    }

    logger.info(`Processing payment ID: ${mp_payment_id}`);
    const mp = await mercadoPagoService.getPaymentById(mp_payment_id);
    
    if (!mp) {
      logger.warn(`Payment ${mp_payment_id} not found in MercadoPago`);
      res.status(200).json({ received: true });
      return;
    }

    logger.info(`Payment ${mp_payment_id} status: ${mp.status}, External Ref: ${mp.external_reference}`);

    const status = mp.status === 'approved' ? 'approved' : mp.status === 'rejected' ? 'rejected' : mp.status === 'cancelled' ? 'cancelled' : 'pending';
    const ext = mp.external_reference;
    
    let payment = await paymentRepository.findByMpPaymentId(mp_payment_id);
    
    if (!payment && ext) {
      // Intentar descomponer el external_reference (formato esperado: PROJECTID_REF)
      // Si no hay guion bajo, asumimos que todo es la referencia o que algo anda mal, 
      // pero el código original asumía un split. Vamos a hacerlo más robusto.
      let projectId = '';
      let externalReference = '';

      const parts = ext.split('_');
      if (parts.length >= 2) {
        projectId = parts[0];
        externalReference = parts.slice(1).join('_'); // Unir el resto por si la ref tiene guiones
      } else {
         // Si no tiene prefijo, tal vez es un sistema legacy o prueba manual.
         // Sin projectId no podemos encontrarlo en este esquema multi-tenant.
         logger.warn(`Invalid external_reference format: ${ext}`);
      }

      if (projectId && externalReference) {
        payment = await paymentRepository.findByExternalReference(projectId, externalReference);
      }
    }

    if (payment) {
      logger.info(`Updating payment ${payment.id} (Ref: ${payment.externalReference}) to ${status}`);
      payment = await paymentRepository.updateStatus(payment.id, status, mp_payment_id);
      
      if (payment) {
        await eventsRepository.logPaymentEvent(payment.id, 'mercadopago', (req.body && req.body.action) || 'payment.updated', req.body);
        await notificationService.notifyResult(payment);
        logger.info(`Payment ${payment.id} updated successfully`);
      }
    } else {
      logger.warn(`Payment not found in local DB for MP ID ${mp_payment_id} or Ref ${ext}`);
    }

    res.json({ received: true });
  } catch (error) {
    logger.error('Webhook Error:', error);
    res.status(200).json({ received: true }); // Siempre responder 200 a MP para evitar reintentos infinitos si es un error nuestro
  }
};
