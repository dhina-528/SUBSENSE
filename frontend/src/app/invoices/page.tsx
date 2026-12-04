'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Receipt,
  Plus,
  Search,
  Play,
  CheckCircle2,
  XCircle,
  Eye,
  CreditCard,
  Download,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Modal, ConfirmDialog } from '@/components/ui/Modal';
import { PaginationControls } from '@/components/ui/PaginationControls';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { exportInvoiceReceiptCsv } from '@/lib/exportCsv';
import { useAuth } from '@/contexts/AuthContext';
import {
  apiRequest,
  BackendCheckoutSessionResponse,
  BackendCustomer,
  BackendInvoice,
  BackendPaymentProviderStatus,
  BackendProduct,
  BackendSubscription,
} from '@/lib/api';
import { mapBackendInvoiceToInvoice, toNumber } from '@/lib/mappers';
import { launchRazorpayCheckoutForInvoice } from '@/lib/razorpay';
import { Invoice } from '@/types';

type InvFilter = 'ALL' | 'DRAFT' | 'CONFIRMED' | 'PAID' | 'CANCELLED';

interface InvoiceLineDraft {
  product_id: string;
  description: string;
  quantity: number;
  unit_price: number;
  tax_rate: number;
  discount_amount: number;
}

export default function InvoicesPage() {
  const { currentRole } = useAuth();
  const isStaffOrAdmin = currentRole === 'ADMIN' || currentRole === 'STAFF';

  const [rawInvoices, setRawInvoices] = useState<BackendInvoice[]>([]);
  const [customers, setCustomers] = useState<BackendCustomer[]>([]);
  const [products, setProducts] = useState<BackendProduct[]>([]);
  const [subscriptions, setSubscriptions] = useState<BackendSubscription[]>([]);
  const [providerStatus, setProviderStatus] = useState<BackendPaymentProviderStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<InvFilter>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [isRunningBilling, setIsRunningBilling] = useState(false);

  // Create Manual Invoice modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [periodStart, setPeriodStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [periodEnd, setPeriodEnd] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<InvoiceLineDraft[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Inspect, Cancel, Pay modals
  const [inspectInvoice, setInspectInvoice] = useState<Invoice | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Invoice | null>(null);
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'CREDIT_CARD' | 'BANK_TRANSFER' | 'ACH' | 'CHECK' | 'CASH'>('CREDIT_CARD');
  const [payNote, setPayNote] = useState('');
  const [isPaying, setIsPaying] = useState(false);
  const [busyInvoiceId, setBusyInvoiceId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('search');
      if (q) setSearchQuery(q);
    }
  }, []);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const requests: Promise<unknown>[] = [
        apiRequest<BackendInvoice[]>('/invoices?limit=250'),
        apiRequest<BackendProduct[]>('/products?limit=200'),
        apiRequest<BackendSubscription[]>('/subscriptions?limit=250'),
        apiRequest<BackendPaymentProviderStatus>('/payments/provider-status'),
      ];
      if (isStaffOrAdmin) {
        requests.push(apiRequest<BackendCustomer[]>('/customers?limit=200'));
      }
      const results = await Promise.all(requests);
      setRawInvoices(results[0] as BackendInvoice[]);
      setProducts(results[1] as BackendProduct[]);
      setSubscriptions(results[2] as BackendSubscription[]);
      setProviderStatus(results[3] as BackendPaymentProviderStatus);
      if (isStaffOrAdmin && results[4]) {
        setCustomers(results[4] as BackendCustomer[]);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load invoices.');
    } finally {
      setIsLoading(false);
    }
  }, [isStaffOrAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const subMap = useMemo(() => new Map(subscriptions.map((s) => [s.id, s])), [subscriptions]);

  const mappedInvoices = useMemo(
    () =>
      rawInvoices.map((inv) =>
        mapBackendInvoiceToInvoice(inv, customerMap, productMap, subMap)
      ),
    [rawInvoices, customerMap, productMap, subMap]
  );

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mappedInvoices.filter((inv) => {
      const matchesStatus = statusFilter === 'ALL' || inv.status === statusFilter;
      const matchesSearch =
        !q ||
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        (inv.subscriptionNumber || '').toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [mappedInvoices, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / pageSize));
  const paginatedInvoices = filteredInvoices.slice((page - 1) * pageSize, page * pageSize);

  const handleBillingRun = async () => {
    setIsRunningBilling(true);
    setErrorMessage(null);
    try {
      const res = await apiRequest<{
        invoices_generated: number;
        total_amount: string | number;
        skipped_existing: number;
      }>('/invoices/generate-billing-run', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setSuccessMessage(
        `Billing run completed: ${res.invoices_generated} invoice(s) generated (${formatCurrency(
          toNumber(res.total_amount)
        )}), ${res.skipped_existing} existing cycle(s) skipped.`
      );
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Billing run failed.');
    } finally {
      setIsRunningBilling(false);
    }
  };

  const openCreateModal = () => {
    setCustomerId(customers[0]?.id || '');
    const prod = products[0];
    setLines(
      prod
        ? [
            {
              product_id: prod.id,
              description: prod.name,
              quantity: 1,
              unit_price: toNumber(prod.sales_price),
              tax_rate: 10,
              discount_amount: 0,
            },
          ]
        : []
    );
    setNotes('');
    setFormError(null);
    setIsCreateOpen(true);
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!customerId || lines.length === 0) {
      setFormError('Select a customer and at least one invoice line.');
      return;
    }

    setIsSaving(true);
    try {
      const created = await apiRequest<BackendInvoice>('/invoices', {
        method: 'POST',
        body: JSON.stringify({
          customer_id: customerId,
          issue_date: issueDate,
          due_date: dueDate,
          period_start: periodStart,
          period_end: periodEnd,
          notes: notes.trim() || null,
          lines: lines.map((l) => ({
            product_id: l.product_id,
            description: l.description.trim() || null,
            quantity: Math.max(1, Math.floor(l.quantity)),
            unit_price: l.unit_price.toFixed(2),
            tax_rate: l.tax_rate.toFixed(2),
            discount_amount: l.discount_amount.toFixed(2),
          })),
        }),
      });
      setIsCreateOpen(false);
      setSuccessMessage(`Created draft invoice ${created.invoice_number}.`);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create invoice.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmInvoice = async (inv: Invoice) => {
    setBusyInvoiceId(inv.id);
    try {
      await apiRequest(`/invoices/${inv.id}/confirm`, { method: 'PATCH' });
      setSuccessMessage(`Confirmed ${inv.invoiceNumber}. Ready for payment collection.`);
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to confirm invoice.');
    } finally {
      setBusyInvoiceId(null);
    }
  };

  const handleCancelInvoice = async () => {
    if (!cancelTarget) return;
    setBusyInvoiceId(cancelTarget.id);
    try {
      await apiRequest(`/invoices/${cancelTarget.id}/cancel`, { method: 'PATCH' });
      setSuccessMessage(`Cancelled invoice ${cancelTarget.invoiceNumber}.`);
      setCancelTarget(null);
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to cancel invoice.');
      setCancelTarget(null);
    } finally {
      setBusyInvoiceId(null);
    }
  };

  const openPayModal = async (inv: Invoice) => {
    const activeProvider = (providerStatus?.active_provider || '').toLowerCase();
    if (activeProvider === 'razorpay') {
      setBusyInvoiceId(inv.id);
      setErrorMessage(null);
      try {
        await launchRazorpayCheckoutForInvoice({
          invoiceId: inv.id,
          onOrderCreated: (order) => {
            setSuccessMessage(
              `Razorpay order ${order.order_id} (${formatCurrency(
                toNumber(order.amount),
                order.currency || 'INR'
              )}) created for ${inv.invoiceNumber}. Complete payment inside Razorpay Checkout.`
            );
          },
          onVerifying: () => {
            setSuccessMessage(`Verifying Razorpay payment signature for ${inv.invoiceNumber}...`);
          },
          onSuccess: async (verified) => {
            setSuccessMessage(
              `Verified Razorpay payment ${verified.payment.payment_number} settled ${inv.invoiceNumber} (${verified.invoice_status}).`
            );
            await loadData();
          },
          onError: (msg) => {
            setErrorMessage(msg);
          },
          onDismiss: () => {
            setSuccessMessage(`Razorpay Checkout dismissed for ${inv.invoiceNumber}. Invoice remains unpaid.`);
          },
        });
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to initiate Razorpay Checkout.');
      } finally {
        setBusyInvoiceId(null);
      }
      return;
    }

    if (providerStatus && !providerStatus.is_simulated_mode && !providerStatus.is_demo_mode) {
      setBusyInvoiceId(inv.id);
      try {
        const session = await apiRequest<BackendCheckoutSessionResponse>(
          '/payments/checkout-session',
          {
            method: 'POST',
            body: JSON.stringify({ invoice_id: inv.id }),
          }
        );
        if (session.checkout_url && typeof window !== 'undefined') {
          window.location.href = session.checkout_url;
          return;
        }
        setErrorMessage('Payment gateway did not provide a checkout URL.');
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to start checkout session.');
      } finally {
        setBusyInvoiceId(null);
      }
      return;
    }
    setPayTarget(inv);
    setPayAmount(inv.balanceDue.toFixed(2));
    setPayMethod('CREDIT_CARD');
    setPayNote(`Settlement for ${inv.invoiceNumber}`);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const amount = Number(payAmount);
    if (Number.isNaN(amount) || amount <= 0) {
      setErrorMessage('Enter a valid positive payment amount.');
      return;
    }
    setIsPaying(true);
    try {
      await apiRequest(`/invoices/${payTarget.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: amount.toFixed(2),
          payment_method: payMethod,
          payment_date: new Date().toISOString().slice(0, 10),
          note: payNote.trim() || null,
        }),
      });
      setSuccessMessage(
        `Simulated payment of ${formatCurrency(amount)} recorded against ${payTarget.invoiceNumber}.`
      );
      setPayTarget(null);
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Payment failed.');
    } finally {
      setIsPaying(false);
    }
  };

  return (
    <DashboardShell>
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-blush">
          <div>
            <h1 className="text-2xl font-extrabold text-espresso tracking-tight">
              Invoices &amp; Automated Billing
            </h1>
            <p className="text-xs text-stone-grey mt-1">
              Execute idempotent billing runs, manage draft/confirmed receivables, and settle balances.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="outline" size="sm" onClick={loadData} className="gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </Button>
            {isStaffOrAdmin && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleBillingRun}
                  disabled={isRunningBilling}
                  className="gap-1.5 border-crimson/30 text-crimson hover:bg-crimson/10"
                >
                  <Play className="w-3.5 h-3.5" />
                  {isRunningBilling ? 'Running Billing...' : 'Run Billing Cycle'}
                </Button>
                <Button variant="primary" size="sm" onClick={openCreateModal} className="gap-1.5">
                  <Plus className="w-4 h-4" /> Manual Invoice
                </Button>
              </>
            )}
          </div>
        </div>

        {errorMessage && (
          <FeedbackBanner
            variant="error"
            title="Billing API Error"
            message={errorMessage}
            onDismiss={() => setErrorMessage(null)}
            onRetry={loadData}
          />
        )}
        {successMessage && (
          <FeedbackBanner
            variant="success"
            message={successMessage}
            onDismiss={() => setSuccessMessage(null)}
          />
        )}

        <div className="editorial-card rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-3.5 h-3.5 text-stone-grey absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search invoice #, customer, subscription..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-ivory rounded-lg border border-blush text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
            />
          </div>

          <div className="flex items-center gap-1 bg-ivory p-1 rounded-lg border border-blush text-xs flex-wrap">
            {(['ALL', 'DRAFT', 'CONFIRMED', 'PAID', 'CANCELLED'] as InvFilter[]).map((st) => (
              <button
                key={st}
                onClick={() => {
                  setStatusFilter(st);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded font-semibold cursor-pointer transition-colors ${
                  statusFilter === st ? 'bg-crimson text-white' : 'text-stone-grey hover:text-espresso'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="editorial-card rounded-xl overflow-hidden">
          {isLoading ? (
            <div className="p-8 space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 rounded-lg bg-ivory-dark animate-pulse" />
              ))}
            </div>
          ) : paginatedInvoices.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Receipt className="w-8 h-8 text-stone-grey mx-auto opacity-60" />
              <p className="text-sm font-bold text-espresso">No invoices found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-ivory/70 border-b border-blush text-stone-grey font-bold text-[10.5px] uppercase tracking-wider">
                    <th className="py-3.5 px-4">Invoice #</th>
                    <th className="py-3.5 px-4">Account &amp; Cycle</th>
                    <th className="py-3.5 px-4">Due Date</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Total</th>
                    <th className="py-3.5 px-4 text-right">Balance Due</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-blush/50">
                  {paginatedInvoices.map((inv) => {
                    const busy = busyInvoiceId === inv.id;
                    return (
                      <tr key={inv.id} className="hover:bg-ivory/50 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-espresso">
                          {inv.invoiceNumber}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-bold text-espresso">{inv.customerName}</p>
                          <p className="text-[10.5px] font-mono text-stone-grey">
                            {inv.periodStart} → {inv.periodEnd}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-stone-grey-dark">
                          {formatDate(inv.dueDate)}
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusBadge status={inv.status} size="sm" />
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-espresso">
                          {formatCurrency(inv.totalAmount)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-extrabold text-crimson">
                          {formatCurrency(inv.balanceDue)}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setInspectInvoice(inv)}
                              className="px-2 py-1 text-espresso"
                              title="Inspect Invoice"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => exportInvoiceReceiptCsv(inv)}
                              className="px-2 py-1 text-stone-grey-dark"
                              title="Download CSV Receipt"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </Button>

                            {isStaffOrAdmin && inv.status === 'DRAFT' && (
                              <Button
                                variant="primary"
                                size="sm"
                                disabled={busy}
                                onClick={() => handleConfirmInvoice(inv)}
                                className="gap-1 text-xs"
                              >
                                <CheckCircle2 className="w-3 h-3" /> Confirm
                              </Button>
                            )}

                            {inv.status === 'CONFIRMED' && inv.balanceDue > 0 && (
                              <Button
                                variant="primary"
                                size="sm"
                                disabled={busyInvoiceId === inv.id}
                                onClick={() => openPayModal(inv)}
                                className="gap-1 text-xs"
                              >
                                <CreditCard className="w-3 h-3" />{' '}
                                {providerStatus?.active_provider?.toLowerCase() === 'razorpay'
                                  ? busyInvoiceId === inv.id
                                    ? 'Opening...'
                                    : 'Pay with Razorpay'
                                  : 'Pay'}
                              </Button>
                            )}

                            {isStaffOrAdmin &&
                              (inv.status === 'DRAFT' || (inv.status === 'CONFIRMED' && inv.paidAmount === 0)) && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => setCancelTarget(inv)}
                                  className="text-crimson hover:bg-crimson/10 px-2 py-1"
                                  title="Cancel Invoice"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                </Button>
                              )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="px-4 py-3 border-t border-blush/60">
            <PaginationControls
              currentPage={page}
              totalPages={totalPages}
              totalItems={filteredInvoices.length}
              pageSize={pageSize}
              onPageChange={setPage}
            />
          </div>
        </div>

        {/* Create Manual Invoice Modal */}
        <Modal
          isOpen={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          title="Create Manual Draft Invoice"
          subtitle="Generate an ad-hoc invoice outside automated subscription runs"
          maxWidthClass="max-w-2xl"
        >
          <form onSubmit={handleCreateInvoice} className="space-y-4">
            {formError && <FeedbackBanner variant="error" message={formError} />}

            <div>
              <label className="block text-xs font-semibold text-espresso mb-1">Customer *</label>
              <select
                required
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Issue Date</label>
                <input
                  type="date"
                  required
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-ivory border border-blush rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Due Date</label>
                <input
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-ivory border border-blush rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Period Start</label>
                <input
                  type="date"
                  required
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-ivory border border-blush rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Period End</label>
                <input
                  type="date"
                  required
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-ivory border border-blush rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-espresso">Lines</label>
                <button
                  type="button"
                  onClick={() => {
                    const p = products[0];
                    if (!p) return;
                    setLines((prev) => [
                      ...prev,
                      {
                        product_id: p.id,
                        description: p.name,
                        quantity: 1,
                        unit_price: toNumber(p.sales_price),
                        tax_rate: 10,
                        discount_amount: 0,
                      },
                    ]);
                  }}
                  className="text-xs font-semibold text-crimson hover:underline cursor-pointer"
                >
                  + Add Line
                </button>
              </div>

              {lines.map((line, idx) => (
                <div key={idx} className="p-2.5 rounded-lg bg-ivory border border-blush grid grid-cols-12 gap-2 items-end">
                  <div className="col-span-5">
                    <label className="text-[10px] text-stone-grey block mb-0.5">Product</label>
                    <select
                      value={line.product_id}
                      onChange={(e) => {
                        const prod = productMap.get(e.target.value);
                        setLines((prev) =>
                          prev.map((l, i) =>
                            i === idx
                              ? {
                                  ...l,
                                  product_id: e.target.value,
                                  description: prod?.name || '',
                                  unit_price: toNumber(prod?.sales_price),
                                }
                              : l
                          )
                        );
                      }}
                      className="w-full px-2 py-1.5 text-xs bg-white border border-blush rounded"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2">
                    <label className="text-[10px] text-stone-grey block mb-0.5">Qty</label>
                    <input
                      type="number"
                      min="1"
                      value={line.quantity}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l, i) =>
                            i === idx ? { ...l, quantity: Math.max(1, Number(e.target.value) || 1) } : l
                          )
                        )
                      }
                      className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-blush rounded"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="text-[10px] text-stone-grey block mb-0.5">Unit ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.unit_price}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l, i) =>
                            i === idx ? { ...l, unit_price: Math.max(0, Number(e.target.value) || 0) } : l
                          )
                        )
                      }
                      className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-blush rounded"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="text-[10px] text-stone-grey block mb-0.5">Tax %</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={line.tax_rate}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l, i) =>
                            i === idx ? { ...l, tax_rate: Math.max(0, Number(e.target.value) || 0) } : l
                          )
                        )
                      }
                      className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-blush rounded"
                    />
                  </div>
                  <div className="col-span-1 text-right">
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 text-crimson hover:bg-crimson/10 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold text-espresso mb-1">Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-blush">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={isSaving}>
                {isSaving ? 'Creating...' : 'Create Draft Invoice'}
              </Button>
            </div>
          </form>
        </Modal>

        {/* Simulated Payment Modal */}
        <Modal
          isOpen={Boolean(payTarget)}
          onClose={() => setPayTarget(null)}
          title={`Record Payment — ${payTarget?.invoiceNumber || ''}`}
          subtitle="Simulated payment processing for demo & reconciliation workflows"
        >
          <form onSubmit={handleRecordPayment} className="space-y-4">
            <FeedbackBanner
              variant="info"
              message="Simulated payment processing: payments are recorded directly in the SUBSENSE database ledger without charging a live external gateway."
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">
                  Amount ($) (Max {formatCurrency(payTarget?.balanceDue || 0)})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-ivory border border-blush rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Method</label>
                <select
                  value={payMethod}
                  onChange={(e) =>
                    setPayMethod(
                      e.target.value as 'CREDIT_CARD' | 'BANK_TRANSFER' | 'ACH' | 'CHECK' | 'CASH'
                    )
                  }
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg"
                >
                  <option value="CREDIT_CARD">CREDIT_CARD (Simulated)</option>
                  <option value="BANK_TRANSFER">BANK_TRANSFER</option>
                  <option value="ACH">ACH</option>
                  <option value="CHECK">CHECK</option>
                  <option value="CASH">CASH</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-espresso mb-1">Reference Note</label>
              <input
                type="text"
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-blush">
              <Button type="button" variant="outline" size="sm" onClick={() => setPayTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={isPaying}>
                {isPaying ? 'Recording...' : 'Record Payment'}
              </Button>
            </div>
          </form>
        </Modal>

        {/* Inspect Modal */}
        <Modal
          isOpen={Boolean(inspectInvoice)}
          onClose={() => setInspectInvoice(null)}
          title={inspectInvoice?.invoiceNumber || 'Invoice Details'}
          subtitle={inspectInvoice?.customerName}
        >
          {inspectInvoice && (
            <div className="space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <StatusBadge status={inspectInvoice.status} />
                <span className="font-mono text-stone-grey">
                  Issued {formatDate(inspectInvoice.issueDate)} · Due {formatDate(inspectInvoice.dueDate)}
                </span>
              </div>
              <div className="divide-y divide-blush border border-blush rounded-lg overflow-hidden">
                {inspectInvoice.lines.map((l) => (
                  <div key={l.id} className="p-2.5 flex items-center justify-between bg-ivory/50">
                    <div>
                      <p className="font-semibold text-espresso">{l.productName}</p>
                      <p className="text-[10.5px] font-mono text-stone-grey">
                        Qty {l.quantity} × {formatCurrency(l.unitPrice)} · Tax {l.taxRatePercent}%
                      </p>
                    </div>
                    <span className="font-mono font-bold text-espresso">
                      {formatCurrency(l.lineTotal)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="p-3 rounded-lg bg-ivory border border-blush space-y-1 text-right font-mono">
                <p>Subtotal: {formatCurrency(inspectInvoice.subtotal)}</p>
                <p>Discount: -{formatCurrency(inspectInvoice.discountTotal)}</p>
                <p>Tax: {formatCurrency(inspectInvoice.taxTotal)}</p>
                <p>Paid: {formatCurrency(inspectInvoice.paidAmount)}</p>
                <p className="text-sm font-black text-crimson pt-1 border-t border-blush">
                  Balance Due: {formatCurrency(inspectInvoice.balanceDue)}
                </p>
              </div>
            </div>
          )}
        </Modal>

        <ConfirmDialog
          isOpen={Boolean(cancelTarget)}
          onClose={() => setCancelTarget(null)}
          onConfirm={handleCancelInvoice}
          title="Cancel Invoice"
          message={`Cancel invoice "${cancelTarget?.invoiceNumber}"? Invoices with recorded payments cannot be cancelled.`}
          confirmLabel="Cancel Invoice"
        />
      </div>
    </DashboardShell>
  );
}
