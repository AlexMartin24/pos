import { Request, Response } from 'express';
import { paymentService } from '../services/payment.service';
import { paymentRepository } from '../repositories/payment.repository';
import { env } from '../config/env.config';

export const createPayment = async (req: Request, res: Response) => {
  const { projectId, externalReference, title, description, amount, currency, payerEmail, metadata, callbackUrl } = req.body || {};
  const apiKey = req.header('x-api-key');
  if (!apiKey) {
    res.status(401).json({ success: false, error_code: 'UNAUTHORIZED', message: 'Missing API Key' });
    return;
  }
  if (!projectId || !externalReference || !amount || !payerEmail || !callbackUrl) {
    res.status(400).json({ success: false, error_code: 'MISSING_FIELDS', message: 'Required fields are missing' });
    return;
  }
  if (typeof amount !== 'number' || amount <= 0) {
    res.status(400).json({ success: false, error_code: 'INVALID_AMOUNT', message: 'Amount must be greater than 0' });
    return;
  }
  const cur = currency && typeof currency === 'string' ? currency : 'ARS';
  if (!String(callbackUrl).startsWith('https://')) {
    res.status(400).json({ success: false, error_code: 'INVALID_CALLBACK_URL', message: 'Callback URL must be HTTPS' });
    return;
  }
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(payerEmail));
  if (!emailOk) {
    res.status(400).json({ success: false, error_code: 'INVALID_EMAIL', message: 'Invalid payer_email format' });
    return;
  }
  try {
    const existing = await paymentRepository.findByExternalReference(projectId, externalReference);
    if (existing) {
      res.status(409).json({ success: false, error_code: 'EXTERNAL_REFERENCE_EXISTS', message: 'external_reference already exists for project' });
      return;
    }
    const notification_url = (env.MP_WEBHOOK_URL && env.MP_WEBHOOK_URL.startsWith('http'))
      ? env.MP_WEBHOOK_URL
      : (
          (env.PUBLIC_BASE_URL && env.PUBLIC_BASE_URL.startsWith('http'))
            ? (env.PUBLIC_BASE_URL + '/webhook/mercadopago')
            : (req.protocol + '://' + req.get('host') + '/webhook/mercadopago')
        );
    const result = await paymentService.createPaymentAndPreference({
      projectId,
      externalReference,
      title,
      description,
      amount,
      currency: cur,
      payerEmail,
      metadata,
      callbackUrl,
      notification_url
    });
    const checkoutUrl = result.checkoutUrl || undefined;
    res.status(201).json({
      success: true,
      paymentId: result.id,
      externalReference: result.externalReference,
      status: result.status,
      checkoutUrl,
      createdAt: result.createdAt.toISOString()
    });
  } catch (e) {
    res.status(500).json({ success: false, error_code: 'CREATE_FAILED', message: 'Could not create payment' });
  }
};

export const getPaymentByExternalReference = async (req: Request, res: Response) => {
  const { externalReference } = req.params as any;
  const projectId = req.query.projectId ? String(req.query.projectId) : undefined;
  if (!externalReference || !projectId) {
    res.status(400).json({ success: false, error_code: 'MISSING_FIELDS', message: 'project_id and external_reference required' });
    return;
  }
  try {
    const payment = await paymentService.getByExternalReference(projectId, externalReference);
    if (!payment) {
      res.status(404).json({ success: false, error_code: 'NOT_FOUND', message: 'Payment not found' });
      return;
    }
    res.json({
      success: true,
      externalReference: payment.externalReference,
      status: payment.status,
      mpPaymentId: payment.providerPaymentId || undefined,
      preferenceId: payment.preferenceId || undefined
    });
  } catch {
    res.status(500).json({ success: false, error_code: 'QUERY_FAILED', message: 'Could not query payment' });
  }
};
