'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FileText,
  Plus,
  Search,
  Send,
  ArrowRightCircle,
  Eye,
  XCircle,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Modal } from '@/components/ui/Modal';
import { PaginationControls } from '@/components/ui/PaginationControls';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { formatCurrency, formatDate } from '@/lib/formatters';
import {
  apiRequest,
  BackendCustomer,
  BackendPlan,
  BackendProduct,
  BackendQuotation,
} from '@/lib/api';
import { toNumber } from '@/lib/mappers';

type QuoteStatusFilter = 'ALL' | 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED';

interface LineDraft {
  product_id: string;
  variant_id: string;
  quantity: number;
  unit_price: number;
  tax_rate: number;
  discount_amount: number;
}

export default function QuotationsPage() {
  const [quotations, setQuotations] = useState<BackendQuotation[]>([]);
  const [customers, setCustomers] = useState<BackendCustomer[]>([]);
  const [plans, setPlans] = useState<BackendPlan[]>([]);
  const [products, setProducts] = useState<BackendProduct[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<QuoteStatusFilter>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  // Create Modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [planId, setPlanId] = useState('');
  const [validUntil, setValidUntil] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [paymentTerms, setPaymentTerms] = useState('Net 30');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<LineDraft[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Convert Modal
  const [convertTarget, setConvertTarget] = useState<BackendQuotation | null>(null);
  const [convertStatus, setConvertStatus] = useState<'CONFIRMED' | 'ACTIVE'>('ACTIVE');
  const [convertStartDate, setConvertStartDate] = useState(
    () => new Date().toISOString().slice(0, 10)
  );
  const [isConverting, setIsConverting] = useState(false);

  // Details Modal
  const [inspectQuote, setInspectQuote] = useState<BackendQuotation | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [quoteData, custData, planData, prodData] = await Promise.all([
        apiRequest<BackendQuotation[]>('/quotations?limit=200'),
        apiRequest<BackendCustomer[]>('/customers?limit=200'),
        apiRequest<BackendPlan[]>('/plans?limit=200'),
        apiRequest<BackendProduct[]>('/products?limit=200'),
      ]);
      setQuotations(quoteData);
      setCustomers(custData);
      setPlans(planData);
      setProducts(prodData);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to load quotations.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers]
  );
  const planMap = useMemo(() => new Map(plans.map((p) => [p.id, p])), [plans]);
  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const filteredQuotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return quotations.filter((quote) => {
      const cust = customerMap.get(quote.customer_id);
      const matchesStatus = statusFilter === 'ALL' || quote.status === statusFilter;
      const matchesSearch =
        !q ||
        quote.quotation_number.toLowerCase().includes(q) ||
        (cust?.company_name || '').toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [quotations, customerMap, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredQuotes.length / pageSize));
  const paginatedQuotes = filteredQuotes.slice((page - 1) * pageSize, page * pageSize);

  const openCreateModal = () => {
    const firstCust = customers[0]?.id || '';
    const firstPlan = plans[0]?.id || '';
    const firstProd = products[0];
    setCustomerId(firstCust);
    setPlanId(firstPlan);
    setNotes('');
    setFormError(null);
    setLines(
      firstProd
        ? [
            {
              product_id: firstProd.id,
              variant_id: '',
              quantity: 1,
              unit_price: toNumber(firstProd.sales_price),
              tax_rate: 10,
              discount_amount: 0,
            },
          ]
        : []
    );
    setIsCreateOpen(true);
  };

  const addLineItem = () => {
    const prod = products[0];
    if (!prod) return;
    setLines((prev) => [
      ...prev,
      {
        product_id: prod.id,
        variant_id: '',
        quantity: 1,
        unit_price: toNumber(prod.sales_price),
        tax_rate: 10,
        discount_amount: 0,
      },
    ]);
  };

  const updateLineProduct = (index: number, nextProductId: string, nextVariantId = '') => {
    const prod = productMap.get(nextProductId);
    const variant = prod?.variants.find((v) => v.id === nextVariantId);
    const price = toNumber(prod?.sales_price) + toNumber(variant?.additional_price);
    setLines((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? {
              ...item,
              product_id: nextProductId,
              variant_id: nextVariantId,
              unit_price: Number(price.toFixed(2)),
            }
          : item
      )
    );
  };

  const linePreview = useMemo(() => {
    let subtotal = 0;
    let taxTotal = 0;
    let discountTotal = 0;
    for (const line of lines) {
      const gross = line.unit_price * line.quantity;
      const discounted = Math.max(0, gross - line.discount_amount);
      const tax = (discounted * line.tax_rate) / 100;
      subtotal += gross;
      discountTotal += line.discount_amount;
      taxTotal += tax;
    }
    return {
      subtotal,
      discountTotal,
      taxTotal,
      grandTotal: Math.max(0, subtotal - discountTotal + taxTotal),
    };
  }, [lines]);

  const handleCreateQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!customerId || !planId || lines.length === 0) {
      setFormError('Select a customer, plan, and at least one product line item.');
      return;
    }

    setIsSaving(true);
    try {
      const created = await apiRequest<BackendQuotation>('/quotations', {
        method: 'POST',
        body: JSON.stringify({
          customer_id: customerId,
          plan_id: planId,
          valid_until: validUntil,
          payment_terms: paymentTerms,
          notes: notes.trim() || null,
          lines: lines.map((l) => ({
            product_id: l.product_id,
            variant_id: l.variant_id || null,
            quantity: Math.max(1, Math.floor(l.quantity)),
            unit_price: l.unit_price.toFixed(2),
            tax_rate: l.tax_rate.toFixed(2),
            discount_amount: l.discount_amount.toFixed(2),
          })),
        }),
      });
      setIsCreateOpen(false);
      setSuccessMessage(`Created draft quotation ${created.quotation_number}.`);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create quotation.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendQuote = async (quote: BackendQuotation) => {
    try {
      await apiRequest(`/quotations/${quote.id}/send`, { method: 'POST' });
      setSuccessMessage(`Marked ${quote.quotation_number} as SENT.`);
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to send quotation.');
    }
  };

  const handleRejectQuote = async (quote: BackendQuotation) => {
    try {
      await apiRequest(`/quotations/${quote.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'REJECTED' }),
      });
      setSuccessMessage(`Marked ${quote.quotation_number} as REJECTED.`);
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to reject quotation.');
    }
  };

  const handleConvertQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertTarget) return;
    setIsConverting(true);
    try {
      await apiRequest(`/quotations/${convertTarget.id}/convert`, {
        method: 'POST',
        body: JSON.stringify({
          target_status: convertStatus,
          start_date: convertStartDate,
        }),
      });
      setSuccessMessage(
        `Converted ${convertTarget.quotation_number} to a ${convertStatus} subscription.`
      );
      setConvertTarget(null);
      await loadData();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to convert quotation.'
      );
      setConvertTarget(null);
    } finally {
      setIsConverting(false);
    }
  };

  return (
    <DashboardShell allowedRoles={['ADMIN', 'STAFF']}>
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-blush">
          <div>
            <h1 className="text-2xl font-extrabold text-espresso tracking-tight">
              Commercial Quotations
            </h1>
            <p className="text-xs text-stone-grey mt-1">
              Build multi-line B2B proposals, send to buyers, and convert accepted quotes into live subscriptions.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={loadData} className="gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </Button>
            <Button variant="primary" size="sm" onClick={openCreateModal} className="gap-1.5">
              <Plus className="w-4 h-4" /> New Quotation
            </Button>
          </div>
        </div>

        {errorMessage && (
          <FeedbackBanner
            variant="error"
            title="Quotation API Error"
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
              placeholder="Search quote number or customer..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-ivory rounded-lg border border-blush text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
            />
          </div>

          <div className="flex items-center gap-1 bg-ivory p-1 rounded-lg border border-blush text-xs flex-wrap">
            {(['ALL', 'DRAFT', 'SENT', 'ACCEPTED', 'REJECTED'] as QuoteStatusFilter[]).map((st) => (
              <button
                key={st}
                onClick={() => {
                  setStatusFilter(st);
                  setPage(1);
                }}
                className={`px-3 py-1 rounded font-semibold cursor-pointer transition-colors ${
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
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 rounded-lg bg-ivory-dark animate-pulse" />
              ))}
            </div>
          ) : paginatedQuotes.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <FileText className="w-8 h-8 text-stone-grey mx-auto opacity-60" />
              <p className="text-sm font-bold text-espresso">No quotations found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-ivory/70 border-b border-blush text-stone-grey font-bold text-[10.5px] uppercase tracking-wider">
                    <th className="py-3.5 px-4">Quote #</th>
                    <th className="py-3.5 px-4">Customer &amp; Plan</th>
                    <th className="py-3.5 px-4">Valid Until</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Grand Total</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-blush/50">
                  {paginatedQuotes.map((quote) => {
                    const cust = customerMap.get(quote.customer_id);
                    const plan = planMap.get(quote.plan_id);
                    return (
                      <tr key={quote.id} className="hover:bg-ivory/50 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-espresso">
                          {quote.quotation_number}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-bold text-espresso">
                            {cust?.company_name || quote.customer_id.slice(0, 8)}
                          </p>
                          <p className="text-[10.5px] text-stone-grey">
                            {plan?.name || 'Custom Plan'} · {quote.payment_terms}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-stone-grey-dark">
                          {formatDate(quote.valid_until)}
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusBadge status={quote.status} size="sm" />
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-extrabold text-espresso">
                          {formatCurrency(toNumber(quote.grand_total))}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setInspectQuote(quote)}
                              className="px-2 py-1 text-espresso"
                              title="View Quote Details"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </Button>
                            {quote.status === 'DRAFT' && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleSendQuote(quote)}
                                className="gap-1 text-xs"
                              >
                                <Send className="w-3 h-3" /> Send
                              </Button>
                            )}
                            {(quote.status === 'DRAFT' || quote.status === 'SENT') && (
                              <>
                                <Button
                                  variant="primary"
                                  size="sm"
                                  onClick={() => setConvertTarget(quote)}
                                  className="gap-1 text-xs"
                                >
                                  <ArrowRightCircle className="w-3 h-3" /> Convert
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleRejectQuote(quote)}
                                  className="text-crimson hover:bg-crimson/10 px-2 py-1"
                                  title="Reject Quotation"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                </Button>
                              </>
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
              totalItems={filteredQuotes.length}
              pageSize={pageSize}
              onPageChange={setPage}
            />
          </div>
        </div>

        {/* Create Quotation Modal */}
        <Modal
          isOpen={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          title="Create Commercial Quotation"
          subtitle="Configure customer, billing plan, and itemized pricing lines"
          maxWidthClass="max-w-2xl"
        >
          <form onSubmit={handleCreateQuotation} className="space-y-4">
            {formError && <FeedbackBanner variant="error" message={formError} />}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Customer *</label>
                <select
                  required
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.company_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Plan *</label>
                <select
                  required
                  value={planId}
                  onChange={(e) => setPlanId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.billing_frequency})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Valid Until *</label>
                <input
                  type="date"
                  required
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Payment Terms</label>
                <select
                  value={paymentTerms}
                  onChange={(e) => setPaymentTerms(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso"
                >
                  <option value="Immediate">Immediate</option>
                  <option value="Net 15">Net 15</option>
                  <option value="Net 30">Net 30</option>
                  <option value="Net 45">Net 45</option>
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-espresso">
                  Line Items
                </label>
                <button
                  type="button"
                  onClick={addLineItem}
                  className="text-xs font-semibold text-crimson hover:underline cursor-pointer"
                >
                  + Add Line
                </button>
              </div>

              {lines.map((line, idx) => {
                const selectedProduct = productMap.get(line.product_id);
                return (
                  <div
                    key={idx}
                    className="p-3 rounded-lg bg-ivory border border-blush grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
                  >
                    <div className="sm:col-span-4">
                      <label className="text-[10px] font-semibold text-stone-grey block mb-0.5">Product</label>
                      <select
                        value={line.product_id}
                        onChange={(e) => updateLineProduct(idx, e.target.value, '')}
                        className="w-full px-2 py-1.5 text-xs bg-white border border-blush rounded text-espresso"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[10px] font-semibold text-stone-grey block mb-0.5">Qty</label>
                      <input
                        type="number"
                        min="1"
                        value={line.quantity}
                        onChange={(e) => {
                          const qty = Math.max(1, Number(e.target.value) || 1);
                          setLines((prev) =>
                            prev.map((l, i) => (i === idx ? { ...l, quantity: qty } : l))
                          );
                        }}
                        className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-blush rounded"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[10px] font-semibold text-stone-grey block mb-0.5">Unit ($)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={line.unit_price}
                        onChange={(e) => {
                          const unit_price = Math.max(0, Number(e.target.value) || 0);
                          setLines((prev) =>
                            prev.map((l, i) => (i === idx ? { ...l, unit_price } : l))
                          );
                        }}
                        className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-blush rounded"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[10px] font-semibold text-stone-grey block mb-0.5">Tax %</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={line.tax_rate}
                        onChange={(e) => {
                          const tax_rate = Math.max(0, Number(e.target.value) || 0);
                          setLines((prev) =>
                            prev.map((l, i) => (i === idx ? { ...l, tax_rate } : l))
                          );
                        }}
                        className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-blush rounded"
                      />
                    </div>
                    <div className="sm:col-span-2 flex items-center justify-between gap-1">
                      <div className="flex-1">
                        <label className="text-[10px] font-semibold text-stone-grey block mb-0.5">Disc ($)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={line.discount_amount}
                          onChange={(e) => {
                            const discount_amount = Math.max(0, Number(e.target.value) || 0);
                            setLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, discount_amount } : l))
                            );
                          }}
                          className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-blush rounded"
                        />
                      </div>
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 text-crimson hover:bg-crimson/10 rounded cursor-pointer mt-4"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    {selectedProduct && selectedProduct.variants.length > 0 && (
                      <div className="sm:col-span-12">
                        <label className="text-[10px] font-semibold text-stone-grey mr-2">Variant:</label>
                        <select
                          value={line.variant_id}
                          onChange={(e) => updateLineProduct(idx, line.product_id, e.target.value)}
                          className="px-2 py-1 text-[11px] bg-white border border-blush rounded"
                        >
                          <option value="">Base Product</option>
                          {selectedProduct.variants.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name} (+{formatCurrency(toNumber(v.additional_price))})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="p-3 rounded-lg bg-ivory border border-blush text-xs flex flex-wrap justify-between gap-3">
              <span>Subtotal: <strong className="font-mono">{formatCurrency(linePreview.subtotal)}</strong></span>
              <span>Discount: <strong className="font-mono text-crimson">-{formatCurrency(linePreview.discountTotal)}</strong></span>
              <span>Tax: <strong className="font-mono">{formatCurrency(linePreview.taxTotal)}</strong></span>
              <span className="font-bold text-espresso">
                Estimated Total: <strong className="font-mono text-crimson">{formatCurrency(linePreview.grandTotal)}</strong>
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-espresso mb-1">Proposal Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-blush">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={isSaving}>
                {isSaving ? 'Creating...' : 'Create Draft Quote'}
              </Button>
            </div>
          </form>
        </Modal>

        {/* Convert Modal */}
        <Modal
          isOpen={Boolean(convertTarget)}
          onClose={() => setConvertTarget(null)}
          title={`Convert ${convertTarget?.quotation_number || ''}`}
          subtitle="Generate a subscription contract from this commercial quote"
        >
          <form onSubmit={handleConvertQuote} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-espresso mb-1">Target Subscription Status</label>
              <select
                value={convertStatus}
                onChange={(e) => setConvertStatus(e.target.value as 'CONFIRMED' | 'ACTIVE')}
                className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso"
              >
                <option value="ACTIVE">ACTIVE (Starts recurring billing immediately)</option>
                <option value="CONFIRMED">CONFIRMED (Reserved pending go-live activation)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-espresso mb-1">Contract Start Date</label>
              <input
                type="date"
                required
                value={convertStartDate}
                onChange={(e) => setConvertStartDate(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-blush">
              <Button type="button" variant="outline" size="sm" onClick={() => setConvertTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={isConverting}>
                {isConverting ? 'Converting...' : 'Confirm Conversion'}
              </Button>
            </div>
          </form>
        </Modal>

        {/* Inspect Quote Modal */}
        <Modal
          isOpen={Boolean(inspectQuote)}
          onClose={() => setInspectQuote(null)}
          title={inspectQuote?.quotation_number || 'Quotation Details'}
          subtitle={customerMap.get(inspectQuote?.customer_id || '')?.company_name}
        >
          {inspectQuote && (
            <div className="space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <StatusBadge status={inspectQuote.status} />
                <span className="font-mono text-stone-grey">
                  Valid until {formatDate(inspectQuote.valid_until)} · {inspectQuote.payment_terms}
                </span>
              </div>
              <div className="divide-y divide-blush border border-blush rounded-lg overflow-hidden">
                {inspectQuote.lines.map((l) => (
                  <div key={l.id} className="p-2.5 flex items-center justify-between bg-ivory/50">
                    <div>
                      <p className="font-semibold text-espresso">
                        {productMap.get(l.product_id)?.name || l.product_id}
                      </p>
                      <p className="text-[10.5px] text-stone-grey font-mono">
                        Qty {l.quantity} × {formatCurrency(toNumber(l.unit_price))} · Tax {toNumber(l.tax_rate)}%
                      </p>
                    </div>
                    <span className="font-mono font-bold text-espresso">
                      {formatCurrency(toNumber(l.total ?? l.amount))}
                    </span>
                  </div>
                ))}
              </div>
              <div className="p-3 rounded-lg bg-ivory border border-blush space-y-1 text-right font-mono">
                <p>Subtotal: {formatCurrency(toNumber(inspectQuote.subtotal))}</p>
                <p>Discount: -{formatCurrency(toNumber(inspectQuote.discount_total))}</p>
                <p>Tax: {formatCurrency(toNumber(inspectQuote.tax_total))}</p>
                <p className="text-sm font-black text-crimson pt-1 border-t border-blush">
                  Grand Total: {formatCurrency(toNumber(inspectQuote.grand_total))}
                </p>
              </div>
            </div>
          )}
        </Modal>
      </div>
    </DashboardShell>
  );
}
