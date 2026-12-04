export type PaymentMethod = 'BANK_TRANSFER' | 'CREDIT_CARD' | 'ACH' | 'CHECK' | 'CASH' | 'RAZORPAY' | 'STRIPE';
export type PaymentStatus = 'COMPLETED' | 'PENDING' | 'FAILED' | 'REFUNDED';

export interface Payment {
  id: string;
  paymentNumber: string; // e.g. "PAY-2026-0312"
  invoiceId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  amount: number;
  paymentMethod: PaymentMethod;
  paymentDate: string; // YYYY-MM-DD
  status: PaymentStatus;
  currency?: string;
  provider?: string;
  providerOrderId?: string;
  providerTransactionId?: string;
  failureReason?: string;
  referenceNumber?: string;
  note?: string;
  recordedByUserName: string;
  createdAt: string;
}
