import { defineSecret } from "firebase-functions/params";
import { onRequest } from "firebase-functions/v2/https";
import * as admin from "firebase-admin";
import axios from "axios";
import * as crypto from "crypto";

admin.initializeApp();
const db = admin.firestore();

// Secrets en Secret Manager (ya creados por el usuario)
const MP_ACCESS_TOKEN = defineSecret("APP_USR_5463550666716847_122800_AFFC11F8C63989767318D0EE8B94239B_239975906");
const MP_WEBHOOK_SECRET = defineSecret("MP_WEBHOOK_SECRET");
const MP_COLLECTOR_ID = defineSecret("MP_COLLECTOR_ID");

const mpApiBase = "https://api.mercadopago.com";

async function getPaymentById(id: string, token: string): Promise<any | null> {
  try {
    const res = await axios.get(`${mpApiBase}/v1/payments/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 10000
    });
    return res.data || null;
  } catch {
    return null;
  }
}

function parseSignature(sig: string | undefined): { ts?: string; v1?: string } {
  if (!sig) return {};
  return sig
    .split(",")
    .map((p) => p.split("="))
    .reduce((acc, [k, v]) => {
      if (k && v) (acc as any)[k.trim()] = v.trim();
      return acc;
    }, {} as Record<string, string>);
}

async function logWebhookAttempt(data: {
  headers: any;
  body: any;
  ip?: string;
  processed: boolean;
  reason_if_failed?: string;
  payment_id?: string;
}) {
  await db.collection("webhook_logs").add({
    ...data,
    receivedAt: admin.firestore.Timestamp.fromDate(new Date()),
  });
}

export const mercadopagoWebhook = onRequest(
  {
    secrets: [MP_ACCESS_TOKEN, MP_WEBHOOK_SECRET, MP_COLLECTOR_ID],
  },
  async (req, res) => {
  const ip = (req.headers["x-forwarded-for"] as string) || req.ip;
  let processed = false;
  let failureReason: string | undefined;
  let paymentIdForLog: string | undefined;

  try {
    const accessToken = MP_ACCESS_TOKEN.value();
    const webhookSecret = MP_WEBHOOK_SECRET.value();
    const collectorRaw = MP_COLLECTOR_ID.value();
    const collectorId = collectorRaw ? Number(collectorRaw) : undefined;

    if (!webhookSecret) {
      failureReason = "server_configuration_error_missing_secret";
      res.status(500).json({ error: "server_configuration_error" });
      return;
    }

    const signatureHeader = req.header("x-signature") || undefined;
    const reqId = req.header("x-request-id") || undefined;
    const { ts, v1 } = parseSignature(signatureHeader);
    const dataId = (req.query["data.id"] as string) ||
      (req.query["id"] as string) ||
      (req.body?.data?.id ? String(req.body.data.id) : undefined);

    if (!signatureHeader || !reqId || !ts || !v1 || !dataId) {
      failureReason = "missing_signature_parts_or_data_id";
      res.status(401).json({ error: "invalid_signature_or_missing_id" });
      return;
    }

    const manifest = `id:${dataId};request-id:${reqId};ts:${ts};`;
    const digest = crypto.createHmac("sha256", webhookSecret).update(manifest).digest("hex");
    if (digest !== v1) {
      failureReason = "invalid_signature";
      res.status(401).json({ error: "invalid_signature" });
      return;
    }

    let mp_payment_id: string | undefined = undefined;
    const topic = req.query.topic || req.query.type;
    if (topic === "payment" && req.query.id) {
      mp_payment_id = String(req.query.id);
    } else if (req.body?.type === "payment" || req.body?.action?.startsWith("payment.")) {
      mp_payment_id = req.body?.data?.id ? String(req.body.data.id) : undefined;
    } else if (req.body?.data?.id) {
      mp_payment_id = String(req.body.data.id);
    }

    if (!mp_payment_id) {
      failureReason = "no_payment_id";
      res.status(200).json({ received: true });
      return;
    }

    paymentIdForLog = mp_payment_id;
    const mp = await getPaymentById(mp_payment_id, accessToken);
    if (!mp) {
      failureReason = "mp_payment_not_found";
      res.status(200).json({ received: true });
      return;
    }

    if (collectorId && mp.collector_id && Number(mp.collector_id) !== collectorId) {
      failureReason = `collector_id_mismatch_expected_${collectorId}_got_${mp.collector_id}`;
      res.status(200).json({ received: true });
      return;
    }

    let status: "pending" | "approved" | "rejected" | "cancelled" | "in_process" | "charged_back" = "pending";
    if (mp.status === "approved") status = "approved";
    else if (mp.status === "rejected") status = "rejected";
    else if (mp.status === "cancelled") status = "cancelled";
    else if (mp.status === "in_process") status = "in_process";
    else if (mp.status === "charged_back") status = "charged_back";

    const ext = mp.external_reference as string | undefined;
    let paymentSnap:
      | FirebaseFirestore.QuerySnapshot<FirebaseFirestore.DocumentData>
      | FirebaseFirestore.DocumentSnapshot<FirebaseFirestore.DocumentData>
      | null = null;

    let paymentDocRef: FirebaseFirestore.DocumentReference<FirebaseFirestore.DocumentData> | null = null;

    const byMp = await db
      .collection("payments")
      .where("providerPaymentId", "==", mp_payment_id)
      .limit(1)
      .get();
    if (!byMp.empty) {
      paymentSnap = byMp;
      paymentDocRef = byMp.docs[0].ref;
    } else if (ext) {
      const parts = ext.split("_");
      if (parts.length >= 2) {
        const projectId = parts[0];
        const externalReference = parts.slice(1).join("_");
        const docId = `${projectId}_${externalReference}`;
        const byDoc = await db.collection("payments").doc(docId).get();
        if (byDoc.exists) {
          paymentSnap = byDoc;
          paymentDocRef = byDoc.ref;
        }
      }
    }

    if (!paymentDocRef) {
      failureReason = `payment_not_found_for_${mp_payment_id}_${ext || "no_ext"}`;
      res.status(200).json({ received: true });
      return;
    }

    const data = (paymentSnap as any).docs ? (paymentSnap as any).docs[0].data() : (paymentSnap as any).data();
    const TOLERANCE = 0.01;
    if (Math.abs(Number(mp.transaction_amount) - Number(data.amount)) > TOLERANCE) {
      failureReason = `amount_mismatch_mp_${mp.transaction_amount}_db_${data.amount}`;
      res.status(200).json({ received: true });
      return;
    }
    if (mp.currency_id !== data.currency) {
      failureReason = `currency_mismatch_mp_${mp.currency_id}_db_${data.currency}`;
      res.status(200).json({ received: true });
      return;
    }

    const finalStates = ["approved", "rejected", "cancelled", "charged_back"];
    if (finalStates.includes(data.status) && !finalStates.includes(status)) {
      processed = true;
      res.json({ received: true });
      return;
    }

    const paidAt =
      status === "approved" ? admin.firestore.Timestamp.fromDate(new Date()) : null;
    await paymentDocRef.update({
      status,
      providerPaymentId: mp_payment_id,
      updatedAt: admin.firestore.Timestamp.fromDate(new Date()),
      paidAt,
      last_notified_status: status,
    });

    processed = true;
    res.json({ received: true });
  } catch (err: any) {
    failureReason = err?.message || "unknown_error";
    res.status(200).json({ received: true });
  } finally {
    try {
      await logWebhookAttempt({
        headers: req.headers,
        body: req.body,
        ip,
        processed,
        reason_if_failed: failureReason,
        payment_id: paymentIdForLog,
      });
    } catch {
      // swallow
    }
  }
});
