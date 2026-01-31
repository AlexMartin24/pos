import { Request, Response } from "express";
import { mercadoPagoService } from "../services/mercadoPago.service";
import { paymentRepository } from "../repositories/payment.repository";
import { notificationService } from "../services/notification.service";
import { eventsRepository } from "../repositories/events.repository";
import { logger } from "../utils/logger";
import { env } from "../config/env.config";
import { Payment } from "../models/payment.model";

export const mercadopagoWebhook = async (req: Request, res: Response) => {
  console.log("========== WEBHOOK MP ==========");
  console.log("BODY:", JSON.stringify(req.body, null, 2));
  console.log("QUERY:", req.query);
  console.log("HEADERS:", req.headers);
  console.log("================================");

  let processed = false;
  let failureReason: string | undefined;
  let paymentIdForLog: string | undefined;

  try {
    const topic = req.query.topic || req.query.type;
    const id = req.query.id || req.query["data.id"];

    // Log para depuración
    logger.info("Webhook received:", { query: req.query, body: req.body });

    let mp_payment_id: string | undefined;

    // Caso 1: Notificación tipo "payment" vía Query Params (IPN legacy o Webhooks v1)
    if (topic === "payment" && id) {
      mp_payment_id = String(id);
    }
    // Caso 2: Webhook payload JSON (action: payment.created / payment.updated)
    else if (
      req.body?.type === "payment" ||
      req.body?.action?.startsWith("payment.")
    ) {
      mp_payment_id = req.body?.data?.id ? String(req.body.data.id) : undefined;
    }
    // Fallback: intentar leer data.id directamente del body si existe
    else if (req.body?.data?.id) {
      mp_payment_id = String(req.body.data.id);
    }

    if (!mp_payment_id) {
      logger.info("Webhook ignored: No payment ID found");
      res.status(200).json({ received: true });
      processed = false;
      failureReason = "no_payment_id";
      return; // Logged in finally
    }

    paymentIdForLog = mp_payment_id;

    logger.info(`Processing payment ID: ${mp_payment_id}`);
    const mp = await mercadoPagoService.getPaymentById(mp_payment_id);

    if (!mp) {
      logger.warn(`Payment ${mp_payment_id} not found in MercadoPago`);
      res.status(200).json({ received: true });
      processed = false;
      failureReason = "mp_payment_not_found";
      return;
    }

    // 3️⃣ Validar que el pago pertenece a TU cuenta
    if (
      env.MP_COLLECTOR_ID &&
      mp.collector_id &&
      Number(mp.collector_id) !== env.MP_COLLECTOR_ID
    ) {
      logger.error(
        `Payment ${mp_payment_id} rejected: collector_id mismatch (${mp.collector_id} !== ${env.MP_COLLECTOR_ID})`,
      );
      res.status(200).json({ received: true }); // Return 200 to stop retries
      processed = false;
      failureReason = `collector_id_mismatch_expected_${env.MP_COLLECTOR_ID}_got_${mp.collector_id}`;
      return;
    }

    logger.info(
      `Payment ${mp_payment_id} status: ${mp.status}, External Ref: ${mp.external_reference}`,
    );

    // Mapping states
    let status: Payment["status"] = "pending";
    if (mp.status === "approved") status = "approved";
    else if (mp.status === "rejected") status = "rejected";
    else if (mp.status === "cancelled") status = "cancelled";
    else if (mp.status === "in_process") status = "in_process";
    else if (mp.status === "charged_back") status = "charged_back";

    const ext = mp.external_reference;

    let payment = await paymentRepository.findByMpPaymentId(mp_payment_id);

    if (!payment && ext) {
      let projectId = "";
      let externalReference = "";

      const parts = ext.split("_");
      if (parts.length >= 2) {
        projectId = parts[0];
        externalReference = parts.slice(1).join("_");
      } else {
        logger.warn(`Invalid external_reference format: ${ext}`);
      }

      if (projectId && externalReference) {
        payment = await paymentRepository.findByExternalReference(
          projectId,
          externalReference,
        );
      }
    }

    if (payment) {
      // 4️⃣ Validar monto y moneda
      const TOLERANCE = 0.01;
      if (typeof mp.transaction_amount === 'number' && Math.abs(mp.transaction_amount - payment.amount) > TOLERANCE) {
        logger.error(
          `Payment ${mp_payment_id} rejected: Amount mismatch (MP: ${mp.transaction_amount}, DB: ${payment.amount})`,
        );
        res.status(200).json({ received: true });
        processed = false;
        failureReason = `amount_mismatch_mp_${mp.transaction_amount}_db_${payment.amount}`;
        return;
      }

      if (mp.currency_id && mp.currency_id !== payment.currency) {
        logger.error(
          `Payment ${mp_payment_id} rejected: Currency mismatch (MP: ${mp.currency_id}, DB: ${payment.currency})`,
        );
        res.status(200).json({ received: true });
        processed = false;
        failureReason = `currency_mismatch_mp_${mp.currency_id}_db_${payment.currency}`;
        return;
      }

      // Idempotency: check if status is already the same
      if (payment.status === status) {
        logger.info(
          `Idempotency check: Payment ${payment.id} already has status ${status}. Skipping update.`,
        );
        await notificationService.notifyResult(payment);
        res.json({ received: true });
        processed = true;
        return;
      }

      // Prevent regression from final states (approved/rejected/cancelled) to pending/in_process
      // but allow chargeback (approved -> charged_back)
      const finalStates = ["approved", "rejected", "cancelled", "charged_back"];
      if (
        finalStates.includes(payment.status) &&
        !finalStates.includes(status)
      ) {
        logger.warn(
          `Ignored state regression for ${payment.id}: ${payment.status} -> ${status}`,
        );
        res.json({ received: true });
        processed = true; // Ignored is technically processed successfully (as in "handled")
        return;
      }

      // 6️⃣ Manejar charged_back
      if (status === "charged_back") {
        logger.error(
          `ALERTA: Payment ${payment.id} CHARGED BACK! Action required.`,
        );
        // TODO: Add automatic user blocking logic here if needed
      }

      logger.info(
        `Updating payment ${payment.id} (Ref: ${payment.externalReference}) to ${status}`,
      );
      payment = await paymentRepository.updateStatus(
        payment.id,
        status,
        mp_payment_id,
      );

      if (payment) {
        await eventsRepository.logPaymentEvent(
          payment.id,
          "mercadopago",
          (req.body && req.body.action) || "payment.updated",
          req.body,
          req.ip,
        );
        await notificationService.notifyResult(payment);
        logger.info(`Payment ${payment.id} updated successfully`);
        processed = true;
      }
    } else {
      logger.warn(
        `Payment not found in local DB for MP ID ${mp_payment_id} or Ref ${ext}`,
      );
      processed = false;
      failureReason = "payment_not_found_in_db";
    }

    res.json({ received: true });
  } catch (error: any) {
    logger.error("Webhook Error:", error);
    processed = false;
    failureReason = error.message || "unknown_error";
    res.status(200).json({ received: true }); // Always return 200 to MP
  } finally {
    // 5️⃣ Logs persistentes
    try {
      await eventsRepository.logWebhookAttempt({
        headers: req.headers,
        body: req.body,
        ip: req.ip || "unknown",
        processed,
        reason_if_failed: failureReason,
        payment_id: paymentIdForLog,
      });
    } catch (logErr) {
      logger.error("Failed to log webhook attempt to Firestore", logErr);
    }
  }
};
