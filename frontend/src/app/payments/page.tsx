'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CreditCard, Plus, Search, RefreshCw } from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Modal } from '@/components/ui/Modal';
import { PaginationControls } from '@/components/ui/PaginationControls';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { useAuth } from '@/contexts/AuthContext';
import {
  apiRequest,
  BackendCustomer,
  BackendInvoice,
  BackendPayment,
} from '@/lib/api';
import { toNumber } from '@/lib/mappers';

type PaymentMethod = 'CREDIT_CARD' | 'BANK_TRANSFER' | 'ACH' | 'CHECK' | 'CASH';

export default function PaymentsPage() {
  const { currentRole } = useAuth();
  const isStaffOrAdmin = currentRole === 'ADMIN' || currentRole === 'STAFF';

  const [payments, setPayments] = useState<BackendPayment[]>([]);
  const [invoices, setInvoices] = useState<BackendInvoice[]>([]);
  const [customers, setCustomers] = useState<BackendCustomer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<'ALL' | PaymentMethod>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  // Simulated Payment Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CREDIT_CARD');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const reqs: Promise<unknown>[] = [
        apiRequest<BackendPayment[]>('/payments?limit=250'),
        apiRequest<BackendInvoice[]>('/invoices?limit=250'),
      ];
      if (isStaffOrAdmin) {
        reqs.push(apiRequest<BackendCustomer[]>('/customers?limit=200'));
      }
      const res = await Promise.all(reqs);
      setPayments(res[0] as BackendPayment[]);
      setInvoices(res[1] as BackendInvoice[]);
      if (isStaffOrAdmin && res[2]) {
        setCustomers(res[2] as BackendCustomer[]);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load payments.');
    } finally {
      setIsLoading(false);
    }
  }, [isStaffOrAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const invoiceMap = useMemo(() => new Map(invoices.map((i) => [i.id, i])), [invoices]);
  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);

  const openInvoices = useMemo(
    () =>
      invoices.filter(
        (inv) =>
          inv.status === 'CONFIRMED' &&
          toNumber(inv.total_amount) - toNumber(inv.paid_amount) > 0
      ),
    [invoices]
  );

  const filteredPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return payments.filter((p) => {
      const inv = invoiceMap.get(p.invoice_id);
      const cust = inv ? customerMap.get(inv.customer_id) : undefined;
      const matchesMethod = methodFilter === 'ALL' || p.payment_method === methodFilter;
      const matchesSearch =
        !q ||
        p.payment_number.toLowerCase().includes(q) ||
        (inv?.invoice_number || '').toLowerCase().includes(q) ||
        (cust?.company_name || '').toLowerCase().includes(q) ||
        (p.note || '').toLowerCase().includes(q);
      return matchesMethod && matchesSearch;
    });
  }, [payments, invoiceMap, customerMap, searchQuery, methodFilter]);

  const totalCollected = useMemo(
    () => payments.reduce((sum, p) => sum + toNumber(p.amount), 0),
    [payments]
  );

  const totalPages = Math.max(1, Math.ceil(filteredPayments.length / pageSize));
  const paginatedPayments = filteredPayments.slice((page - 1) * pageSize, page * pageSize);

  const openPaymentModal = () => {
    const firstOpen = openInvoices[0];
    setSelectedInvoiceId(firstOpen?.id || '');
    const remaining = firstOpen
      ? Math.max(0, toNumber(firstOpen.total_amount) - toNumber(firstOpen.paid_amount))
      : 0;
    setAmount(remaining > 0 ? remaining.toFixed(2) : '');
    setMethod('CREDIT_CARD');
    setNote('Simulated settlement recorded via SUBSENSE ledger');
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedAmount = Number(amount);
    if (!selectedInvoiceId || Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      setFormError('Select an open invoice and enter a valid positive payment amount.');
      return;
    }

    setIsSaving(true);
    try {
      const created = await apiRequest<BackendPayment>('/payments', {
        method: 'POST',
        body: JSON.stringify({
          invoice_id: selectedInvoiceId,
          amount: parsedAmount.toFixed(2),
          payment_method: method,
          payment_date: paymentDate,
          note: note.trim() || null,
        }),
      });
      setIsModalOpen(false);
      setSuccessMessage(
        `Simulated payment ${created.payment_number} (${formatCurrency(
          toNumber(created.amount)
        )}) recorded.`
      );
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <DashboardShell>
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-blush">
          <div>
            <h1 className="text-2xl font-extrabold text-espresso tracking-tight">
              Payments &amp; Cash Collections
            </h1>
            <p className="text-xs text-stone-grey mt-1">
              Track customer settlements and process simulated invoice payments with automatic balance reconciliation.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={loadData} className="gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={openPaymentModal}
              disabled={openInvoices.length === 0}
              className="gap-1.5"
            >
              <Plus className="w-4 h-4" /> Simulate Payment
            </Button>
          </div>
        </div>

        <FeedbackBanner
          variant="info"
          message={`Total Settled Ledger: ${formatCurrency(
            totalCollected
          )} across ${payments.length} transaction(s). Payments recorded here run in simulated ledger mode.`}
        />

        {errorMessage && (
          <FeedbackBanner
            variant="error"
            title="Payment API Error"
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
              placeholder="Search payment #, invoice #, customer..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-ivory rounded-lg border border-blush text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
            />
          </div>

          <div className="flex items-center gap-1 bg-ivory p-1 rounded-lg border border-blush text-xs flex-wrap">
            {(['ALL', 'CREDIT_CARD', 'BANK_TRANSFER', 'ACH', 'CHECK', 'CASH'] as const).map((m) => (
              <button
                key={m}
                onClick={() => {
                  setMethodFilter(m);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded font-semibold cursor-pointer transition-colors ${
                  methodFilter === m ? 'bg-crimson text-white' : 'text-stone-grey hover:text-espresso'
                }`}
              >
                {m.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        <div className="editorial-card rounded-xl overflow-hidden">
          {isLoading ? (
            <div className="p-8 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 rounded-lg bg-ivory-dark animate-pulse" />
              ))}
            </div>
          ) : paginatedPayments.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <CreditCard className="w-8 h-8 text-stone-grey mx-auto opacity-60" />
              <p className="text-sm font-bold text-espresso">No payments recorded yet</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-ivory/70 border-b border-blush text-stone-grey font-bold text-[10.5px] uppercase tracking-wider">
                    <th className="py-3.5 px-4">Payment #</th>
                    <th className="py-3.5 px-4">Invoice &amp; Account</th>
                    <th className="py-3.5 px-4">Method</th>
                    <th className="py-3.5 px-4">Payment Date</th>
                    <th className="py-3.5 px-4">Note</th>
                    <th className="py-3.5 px-4 text-right">Amount</th>
                    <th className="py-3.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-blush/50">
                  {paginatedPayments.map((pay) => {
                    const inv = invoiceMap.get(pay.invoice_id);
                    const cust = inv ? customerMap.get(inv.customer_id) : undefined;
                    return (
                      <tr key={pay.id} className="hover:bg-ivory/50 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-espresso">
                          {pay.payment_number}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-mono font-semibold text-espresso">
                            {inv?.invoice_number || pay.invoice_id.slice(0, 8)}
                          </p>
                          <p className="text-[10.5px] text-stone-grey">
                            {cust?.company_name || 'Account Ledger'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-stone-grey-dark">
                          {pay.payment_method.replace('_', ' ')}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-stone-grey-dark">
                          {formatDate(pay.payment_date)}
                        </td>
                        <td className="py-3.5 px-4 text-stone-grey max-w-xs truncate">
                          {pay.note || '—'}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-extrabold text-emerald-800">
                          {formatCurrency(toNumber(pay.amount))}
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusBadge status="COMPLETED" size="sm" />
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
              totalItems={filteredPayments.length}
              pageSize={pageSize}
              onPageChange={setPage}
            />
          </div>
        </div>

        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title="Simulate Invoice Payment"
          subtitle="Record a full or partial payment against a confirmed open invoice"
        >
          <form onSubmit={handleRecordPayment} className="space-y-4">
            {formError && <FeedbackBanner variant="error" message={formError} />}

            <div>
              <label className="block text-xs font-semibold text-espresso mb-1">Open Invoice *</label>
              <select
                required
                value={selectedInvoiceId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedInvoiceId(id);
                  const inv = invoiceMap.get(id);
                  if (inv) {
                    const rem = Math.max(0, toNumber(inv.total_amount) - toNumber(inv.paid_amount));
                    setAmount(rem.toFixed(2));
                  }
                }}
                className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg"
              >
                {openInvoices.map((inv) => {
                  const rem = Math.max(0, toNumber(inv.total_amount) - toNumber(inv.paid_amount));
                  return (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoice_number} — Balance {formatCurrency(rem)}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Amount ($) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-ivory border border-blush rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Method *</label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg"
                >
                  <option value="CREDIT_CARD">CREDIT_CARD</option>
                  <option value="BANK_TRANSFER">BANK_TRANSFER</option>
                  <option value="ACH">ACH</option>
                  <option value="CHECK">CHECK</option>
                  <option value="CASH">CASH</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-espresso mb-1">Memo / Reference</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-blush">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={isSaving}>
                {isSaving ? 'Recording...' : 'Confirm Simulated Payment'}
              </Button>
            </div>
          </form>
        </Modal>
      </div>
    </DashboardShell>
  );
}
