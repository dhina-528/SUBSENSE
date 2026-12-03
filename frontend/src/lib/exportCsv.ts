import { Subscription, Invoice, Payment } from '@/types';

const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;

export function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  const safe = FORMULA_PREFIX_REGEX.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function triggerFileDownload(content: string, filename: string, mimeType: string) {
  if (typeof window === 'undefined') return;

  const link = document.createElement('a');
  let objectUrl: string | null = null;

  if (typeof Blob !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const blob = new Blob([content], { type: mimeType });
    objectUrl = URL.createObjectURL(blob);
    link.setAttribute('href', objectUrl);
  } else {
    link.setAttribute('href', `data:${mimeType};charset=utf-8,${encodeURIComponent(content)}`);
  }

  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  if (objectUrl) {
    setTimeout(() => URL.revokeObjectURL(objectUrl!), 1000);
  }
}

export function exportRevenueReportCsv(data: {
  subscriptions: Subscription[];
  invoices: Invoice[];
  payments: Payment[];
  period?: string;
}): number {
  if (typeof window === 'undefined') return 0;

  const headers = [
    'Record Type',
    'Identifier',
    'Customer Name',
    'Plan / Item',
    'Status',
    'Date',
    'Amount (USD)',
  ];

  const rows: string[][] = [];

  // Invoices
  data.invoices.forEach((inv) => {
    rows.push([
      escapeCsvCell('Invoice'),
      escapeCsvCell(inv.invoiceNumber),
      escapeCsvCell(inv.customerName),
      escapeCsvCell('Subscription Cycle'),
      escapeCsvCell(inv.status),
      escapeCsvCell(inv.issueDate),
      escapeCsvCell(inv.totalAmount.toFixed(2)),
    ]);
  });

  // Subscriptions
  data.subscriptions.forEach((sub) => {
    rows.push([
      escapeCsvCell('Subscription'),
      escapeCsvCell(sub.subscriptionNumber),
      escapeCsvCell(sub.customerName),
      escapeCsvCell(sub.planName),
      escapeCsvCell(sub.status),
      escapeCsvCell(sub.startDate),
      escapeCsvCell(sub.grandTotal.toFixed(2)),
    ]);
  });

  // Payments
  data.payments.forEach((pay) => {
    rows.push([
      escapeCsvCell('Payment Settlement'),
      escapeCsvCell(pay.paymentNumber),
      escapeCsvCell(pay.customerName),
      escapeCsvCell(pay.paymentMethod),
      escapeCsvCell(pay.status),
      escapeCsvCell(pay.paymentDate),
      escapeCsvCell(pay.amount.toFixed(2)),
    ]);
  });

  const csvContent = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.join(',')),
  ].join('\n');

  const periodSuffix = data.period ? `-${data.period}` : '';
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerFileDownload(
    csvContent,
    `subsense-executive-revenue-report${periodSuffix}-${dateStamp}.csv`,
    'text/csv;charset=utf-8;'
  );

  return rows.length;
}

export function exportInvoiceReceiptCsv(invoice: Invoice): void {
  if (typeof window === 'undefined') return;

  const headers = ['Invoice #', 'Customer', 'Item', 'Qty', 'Unit Price', 'Tax (%)', 'Line Total'];
  const rows = invoice.lines.map((line) => [
    escapeCsvCell(invoice.invoiceNumber),
    escapeCsvCell(invoice.customerName),
    escapeCsvCell(line.productName),
    escapeCsvCell(line.quantity),
    escapeCsvCell(line.unitPrice.toFixed(2)),
    escapeCsvCell(line.taxRatePercent.toFixed(2)),
    escapeCsvCell(line.lineTotal.toFixed(2)),
  ]);

  rows.push([
    escapeCsvCell(invoice.invoiceNumber),
    escapeCsvCell(invoice.customerName),
    escapeCsvCell('SUMMARY TOTAL'),
    escapeCsvCell(''),
    escapeCsvCell(invoice.subtotal.toFixed(2)),
    escapeCsvCell(invoice.taxTotal.toFixed(2)),
    escapeCsvCell(invoice.totalAmount.toFixed(2)),
  ]);

  const csvContent = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.join(',')),
  ].join('\n');

  triggerFileDownload(
    csvContent,
    `subsense-invoice-${invoice.invoiceNumber.toLowerCase()}.csv`,
    'text/csv;charset=utf-8;'
  );
}
