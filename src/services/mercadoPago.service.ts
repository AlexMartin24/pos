import { mpApi } from '../config/mercadoPago.config';

export const mercadoPagoService = {
  createPreference: async (data: {
    project_id: string;
    external_reference: string;
    amount: number;
    currency: string;
    payerEmail: string;
    notification_url: string;
    back_urls: { success: string; failure: string; pending: string };
    auto_return: 'approved';
  }): Promise<{ id: string; init_point?: string; sandbox_init_point?: string }> => {
    const res = await mpApi.post('/checkout/preferences', {
      external_reference: `${data.project_id}_${data.external_reference}`,
      items: [
        {
          title: data.external_reference,
          quantity: 1,
          unit_price: data.amount,
          currency_id: data.currency
        }
      ],
      payer: { email: data.payerEmail },
      notification_url: data.notification_url,
      back_urls: data.back_urls,
      auto_return: data.auto_return
    });
    return {
      id: res.data.id as string,
      init_point: res.data.init_point as string | undefined,
      sandbox_init_point: res.data.sandbox_init_point as string | undefined
    };
  },
  getPaymentById: async (id: string): Promise<{
    status: string;
    external_reference?: string;
    collector_id?: number;
    transaction_amount?: number;
    currency_id?: string;
  } | null> => {
    const res = await mpApi.get(`/v1/payments/${id}`);
    if (!res.data || !res.data.status) return null;
    return {
      status: String(res.data.status),
      external_reference: res.data.external_reference as string | undefined,
      collector_id: res.data.collector_id ? Number(res.data.collector_id) : undefined,
      transaction_amount: res.data.transaction_amount ? Number(res.data.transaction_amount) : undefined,
      currency_id: res.data.currency_id ? String(res.data.currency_id) : undefined
    };
  }
};
