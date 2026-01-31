export interface Payment {
  id: string;
  projectId: string;
  externalReference: string;
  provider: 'mercadopago';
  title?: string;
  description?: string;
  preferenceId?: string;
  checkoutUrl?: string;
  providerPaymentId?: string | null;
  amount: number;
  currency: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'in_process' | 'charged_back';
  metadata?: {
    customerName?: string;
    customerEmail?: string;
    [key: string]: any;
  };
  callbackUrl: string;
  createdAt: Date;
  updatedAt: Date;
  paidAt?: Date | null;
  last_notified_status?: Payment['status'];
  notification_retry_count?: number;
  notification_last_error?: string;
}
