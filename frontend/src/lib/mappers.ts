import {
  BackendCustomer,
  BackendInvoice,
  BackendPayment,
  BackendPlan,
  BackendProduct,
  BackendSubscription,
} from '@/lib/api';
import { Invoice, Payment, Subscription } from '@/types';

export function toNumber(val: string | number | null | undefined): number {
  if (val === null || val === undefined) return 0;
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

export function mapBackendInvoiceToInvoice(
  inv: BackendInvoice,
  customerMap: Map<string, BackendCustomer>,
  productMap: Map<string, BackendProduct>,
  subMap?: Map<string, BackendSubscription>
): Invoice {
  const customer = customerMap.get(inv.customer_id);
  const sub = inv.subscription_id ? subMap?.get(inv.subscription_id) : undefined;
  const totalAmount = toNumber(inv.total_amount);
  const paidAmount = toNumber(inv.paid_amount);
  const outstanding =
    inv.outstanding_amount !== undefined && inv.outstanding_amount !== null
      ? toNumber(inv.outstanding_amount)
      : Math.max(0, totalAmount - paidAmount);

  return {
    id: inv.id,
    invoiceNumber: inv.invoice_number,
    subscriptionId: inv.subscription_id ?? undefined,
    subscriptionNumber: sub?.subscription_number,
    customerId: inv.customer_id,
    customerName: customer?.company_name || `Customer ${inv.customer_id.slice(0, 8)}`,
    customerEmail: customer?.email || '—',
    customerAddress: customer?.billing_address || '—',
    status: inv.status,
    issueDate: inv.issue_date,
    dueDate: inv.due_date,
    periodStart: inv.period_start,
    periodEnd: inv.period_end,
    lines: (inv.lines || []).map((line) => {
      const unitPrice = toNumber(line.unit_price);
      const taxRate = toNumber(line.tax_rate);
      const discount = toNumber(line.discount_amount);
      const lineSub = Math.max(0, unitPrice * line.quantity - discount);
      const taxAmount = Number(((lineSub * taxRate) / 100).toFixed(2));
      const lineTotal = toNumber(line.amount ?? line.total ?? lineSub + taxAmount);
      const product = productMap.get(line.product_id);
      return {
        id: line.id,
        productId: line.product_id,
        productName: product?.name || line.description || 'Subscription Item',
        description: line.description ?? undefined,
        quantity: line.quantity,
        unitPrice,
        taxRatePercent: taxRate,
        taxAmount,
        discountAmount: discount,
        lineTotal,
      };
    }),
    subtotal: toNumber(inv.subtotal),
    taxTotal: toNumber(inv.tax_amount),
    discountTotal: toNumber(inv.discount_amount),
    totalAmount,
    paidAmount,
    balanceDue: outstanding,
    notes: inv.notes ?? undefined,
    createdAt: inv.created_at,
  };
}

export function mapBackendSubscriptionToSubscription(
  sub: BackendSubscription,
  customerMap: Map<string, BackendCustomer>,
  planMap: Map<string, BackendPlan>,
  productMap: Map<string, BackendProduct>
): Subscription {
  const customer = customerMap.get(sub.customer_id);
  const plan = planMap.get(sub.plan_id);
  const mappedStatus = sub.status === 'PAUSED' ? 'ACTIVE' : sub.status;

  return {
    id: sub.id,
    subscriptionNumber: sub.subscription_number,
    customerId: sub.customer_id,
    customerName: customer?.company_name || `Customer ${sub.customer_id.slice(0, 8)}`,
    customerEmail: customer?.email || '—',
    planId: sub.plan_id,
    planName: plan?.name || 'Recurring Plan',
    status: mappedStatus,
    startDate: sub.start_date,
    expiryDate: sub.expiry_date,
    nextBillingDate: sub.next_billing_date || sub.expiry_date,
    paymentTerms: sub.payment_terms,
    isPaused: sub.status === 'PAUSED',
    lines: (sub.lines || []).map((line) => {
      const unitPrice = toNumber(line.unit_price);
      const taxRate = toNumber(line.tax_rate);
      const discount = toNumber(line.discount_amount);
      const lineSub = Math.max(0, unitPrice * line.quantity - discount);
      const taxAmount = Number(((lineSub * taxRate) / 100).toFixed(2));
      const lineTotal = toNumber(line.total ?? line.amount ?? lineSub + taxAmount);
      const product = productMap.get(line.product_id);
      return {
        id: line.id,
        productId: line.product_id,
        productName: product?.name || line.description || 'Product Line',
        variantId: line.variant_id ?? undefined,
        quantity: line.quantity,
        unitPrice,
        taxRatePercent: taxRate,
        taxAmount,
        discountAmount: discount,
        lineTotal,
      };
    }),
    subtotal: toNumber(sub.subtotal),
    taxTotal: toNumber(sub.tax_total),
    discountTotal: toNumber(sub.discount_total),
    grandTotal: toNumber(sub.grand_total),
    createdAt: sub.created_at,
    updatedAt: sub.updated_at || sub.created_at,
  };
}

export function mapBackendPaymentToPayment(
  pay: BackendPayment,
  invoiceMap: Map<string, Invoice>
): Payment {
  const inv = invoiceMap.get(pay.invoice_id);
  return {
    id: pay.id,
    paymentNumber: pay.payment_number,
    invoiceId: pay.invoice_id,
    invoiceNumber: inv?.invoiceNumber || `INV-${pay.invoice_id.slice(0, 8)}`,
    customerId: inv?.customerId || '',
    customerName: inv?.customerName || 'Account Payment',
    amount: toNumber(pay.amount),
    paymentMethod: pay.payment_method,
    paymentDate: pay.payment_date,
    status: (pay.status as Payment['status']) || 'COMPLETED',
    currency: pay.currency || 'INR',
    provider: pay.provider,
    providerOrderId: pay.provider_order_id ?? undefined,
    providerTransactionId: pay.provider_transaction_id ?? undefined,
    failureReason: pay.failure_reason ?? undefined,
    note: pay.note ?? undefined,
    recordedByUserName: 'Finance Ledger',
    createdAt: pay.created_at,
  };
}
