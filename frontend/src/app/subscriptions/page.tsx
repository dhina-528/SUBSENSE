'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Repeat,
  Plus,
  Search,
  PauseCircle,
  PlayCircle,
  XCircle,
  History,
  RefreshCw,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Modal, ConfirmDialog } from '@/components/ui/Modal';
import { PaginationControls } from '@/components/ui/PaginationControls';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { useAuth } from '@/contexts/AuthContext';
import {
  apiRequest,
  BackendCustomer,
  BackendPlan,
  BackendProduct,
  BackendRenewalHistory,
  BackendSubscription,
  BackendSubscriptionLifecycleEntry,
} from '@/lib/api';
import { toNumber } from '@/lib/mappers';

type SubFilter = 'ALL' | 'ACTIVE' | 'CONFIRMED' | 'DRAFT' | 'PAUSED' | 'CLOSED';

interface SubLineDraft {
  product_id: string;
  quantity: number;
  unit_price: number;
  tax_rate: number;
  discount_amount: number;
}

export default function SubscriptionsPage() {
  const { currentRole } = useAuth();
  const isStaffOrAdmin = currentRole === 'ADMIN' || currentRole === 'STAFF';

  const [subscriptions, setSubscriptions] = useState<BackendSubscription[]>([]);
  const [customers, setCustomers] = useState<BackendCustomer[]>([]);
  const [plans, setPlans] = useState<BackendPlan[]>([]);
  const [products, setProducts] = useState<BackendProduct[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<SubFilter>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  // Create Subscription modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [planId, setPlanId] = useState('');
  const [initialStatus, setInitialStatus] = useState<'DRAFT' | 'CONFIRMED' | 'ACTIVE'>('ACTIVE');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expiryDate, setExpiryDate] = useState(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [paymentTerms, setPaymentTerms] = useState('Net 30');
  const [lines, setLines] = useState<SubLineDraft[]>([]);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Lifecycle modals
  const [pauseTarget, setPauseTarget] = useState<BackendSubscription | null>(null);
  const [pauseReason, setPauseReason] = useState('Seasonal contract hold requested');
  const [closeTarget, setCloseTarget] = useState<BackendSubscription | null>(null);
  const [historySub, setHistorySub] = useState<BackendSubscription | null>(null);
  const [historyLogs, setHistoryLogs] = useState<BackendSubscriptionLifecycleEntry[]>([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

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
        apiRequest<BackendSubscription[]>('/subscriptions?limit=200'),
        apiRequest<BackendPlan[]>('/plans?limit=200'),
        apiRequest<BackendProduct[]>('/products?limit=200'),
      ];
      if (isStaffOrAdmin) {
        requests.push(apiRequest<BackendCustomer[]>('/customers?limit=200'));
      }
      const results = await Promise.all(requests);
      setSubscriptions(results[0] as BackendSubscription[]);
      setPlans(results[1] as BackendPlan[]);
      setProducts(results[2] as BackendProduct[]);
      if (isStaffOrAdmin && results[3]) {
        setCustomers(results[3] as BackendCustomer[]);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to load subscriptions.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [isStaffOrAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers]
  );
  const planMap = useMemo(() => new Map(plans.map((p) => [p.id, p])), [plans]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const filteredSubs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return subscriptions.filter((sub) => {
      const cust = customerMap.get(sub.customer_id);
      const plan = planMap.get(sub.plan_id);
      const matchesStatus = statusFilter === 'ALL' || sub.status === statusFilter;
      const matchesSearch =
        !q ||
        sub.subscription_number.toLowerCase().includes(q) ||
        (cust?.company_name || '').toLowerCase().includes(q) ||
        (plan?.name || '').toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [subscriptions, customerMap, planMap, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredSubs.length / pageSize));
  const paginatedSubs = filteredSubs.slice((page - 1) * pageSize, page * pageSize);

  const openCreateModal = () => {
    setCustomerId(customers[0]?.id || '');
    setPlanId(plans[0]?.id || '');
    const firstProd = products[0];
    setLines(
      firstProd
        ? [
            {
              product_id: firstProd.id,
              quantity: 1,
              unit_price: toNumber(firstProd.sales_price),
              tax_rate: 10,
              discount_amount: 0,
            },
          ]
        : []
    );
    setCreateError(null);
    setIsCreateOpen(true);
  };

  const handleCreateSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!customerId || !planId || lines.length === 0) {
      setCreateError('Customer, plan, and at least one product line are required.');
      return;
    }

    setIsSaving(true);
    try {
      const created = await apiRequest<BackendSubscription>('/subscriptions', {
        method: 'POST',
        body: JSON.stringify({
          customer_id: customerId,
          plan_id: planId,
          status: initialStatus,
          start_date: startDate,
          expiry_date: expiryDate,
          payment_terms: paymentTerms,
          auto_close: false,
          lines: lines.map((l) => ({
            product_id: l.product_id,
            quantity: Math.max(1, Math.floor(l.quantity)),
            unit_price: l.unit_price.toFixed(2),
            tax_rate: l.tax_rate.toFixed(2),
            discount_amount: l.discount_amount.toFixed(2),
          })),
        }),
      });
      setIsCreateOpen(false);
      setSuccessMessage(`Created subscription ${created.subscription_number}.`);
      await loadData();
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'Unable to create subscription.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleStatusChange = async (sub: BackendSubscription, nextStatus: string) => {
    setBusyActionId(sub.id);
    try {
      await apiRequest(`/subscriptions/${sub.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setSuccessMessage(`${sub.subscription_number} transitioned to ${nextStatus}.`);
      await loadData();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to update subscription status.'
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handlePauseConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pauseTarget) return;
    setBusyActionId(pauseTarget.id);
    try {
      await apiRequest(`/subscriptions/${pauseTarget.id}/pause`, {
        method: 'POST',
        body: JSON.stringify({ reason: pauseReason.trim() || 'Paused via console' }),
      });
      setSuccessMessage(`Paused subscription ${pauseTarget.subscription_number}.`);
      setPauseTarget(null);
      await loadData();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to pause subscription.'
      );
      setPauseTarget(null);
    } finally {
      setBusyActionId(null);
    }
  };

  const handleResume = async (sub: BackendSubscription) => {
    setBusyActionId(sub.id);
    try {
      await apiRequest(`/subscriptions/${sub.id}/resume`, { method: 'POST' });
      setSuccessMessage(`Resumed subscription ${sub.subscription_number}.`);
      await loadData();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to resume subscription.'
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handleRenew = async (sub: BackendSubscription) => {
    setBusyActionId(sub.id);
    try {
      const renewed = await apiRequest<BackendRenewalHistory>(`/renewals/${sub.id}/renew`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setSuccessMessage(
        `Renewed ${sub.subscription_number} (${formatDate(renewed.previous_expiry_date)} → ${formatDate(renewed.renewed_to_date)}, ${formatCurrency(toNumber(renewed.renewal_amount))}).`
      );
      await loadData();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to renew subscription.'
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handleCloseConfirm = async () => {
    if (!closeTarget) return;
    setBusyActionId(closeTarget.id);
    try {
      await apiRequest(`/subscriptions/${closeTarget.id}/close`, { method: 'POST' });
      setSuccessMessage(`Closed subscription ${closeTarget.subscription_number}.`);
      setCloseTarget(null);
      await loadData();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to close subscription.'
      );
      setCloseTarget(null);
    } finally {
      setBusyActionId(null);
    }
  };

  const openHistoryModal = async (sub: BackendSubscription) => {
    setHistorySub(sub);
    setHistoryLogs([]);
    setIsHistoryLoading(true);
    try {
      const logs = await apiRequest<BackendSubscriptionLifecycleEntry[]>(
        `/subscriptions/${sub.id}/lifecycle-history`
      );
      setHistoryLogs(logs);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to load lifecycle history.'
      );
    } finally {
      setIsHistoryLoading(false);
    }
  };

  return (
    <DashboardShell>
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-blush">
          <div>
            <h1 className="text-2xl font-extrabold text-espresso tracking-tight">
              Subscription Lifecycle Manager
            </h1>
            <p className="text-xs text-stone-grey mt-1">
              Track contract states (Draft → Confirmed → Active → Paused → Closed), trigger renewals, and audit history.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={loadData} className="gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </Button>
            {isStaffOrAdmin && (
              <Button variant="primary" size="sm" onClick={openCreateModal} className="gap-1.5">
                <Plus className="w-4 h-4" /> New Subscription
              </Button>
            )}
          </div>
        </div>

        {errorMessage && (
          <FeedbackBanner
            variant="error"
            title="Subscription API Error"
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
              placeholder="Search subscription #, customer, or plan..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-ivory rounded-lg border border-blush text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
            />
          </div>

          <div className="flex items-center gap-1 bg-ivory p-1 rounded-lg border border-blush text-xs flex-wrap">
            {(['ALL', 'ACTIVE', 'CONFIRMED', 'DRAFT', 'PAUSED', 'CLOSED'] as SubFilter[]).map((st) => (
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
          ) : paginatedSubs.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Repeat className="w-8 h-8 text-stone-grey mx-auto opacity-60" />
              <p className="text-sm font-bold text-espresso">No subscriptions found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-ivory/70 border-b border-blush text-stone-grey font-bold text-[10.5px] uppercase tracking-wider">
                    <th className="py-3.5 px-4">Subscription #</th>
                    <th className="py-3.5 px-4">Customer &amp; Plan</th>
                    <th className="py-3.5 px-4">Term &amp; Next Billing</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Contract Value</th>
                    <th className="py-3.5 px-4 text-right">Lifecycle Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-blush/50">
                  {paginatedSubs.map((sub) => {
                    const cust = customerMap.get(sub.customer_id);
                    const plan = planMap.get(sub.plan_id);
                    const busy = busyActionId === sub.id;

                    return (
                      <tr key={sub.id} className="hover:bg-ivory/50 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-espresso">
                          {sub.subscription_number}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-bold text-espresso">
                            {cust?.company_name || `Account ${sub.customer_id.slice(0, 8)}`}
                          </p>
                          <p className="text-[10.5px] text-stone-grey">
                            {plan?.name || 'Plan'} ({plan?.billing_frequency || 'MONTHLY'})
                          </p>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-[11px] text-stone-grey-dark">
                          <p>
                            {formatDate(sub.start_date)} → {formatDate(sub.expiry_date)}
                          </p>
                          {sub.next_billing_date && (
                            <p className="text-[10px] text-stone-grey">
                              Next Bill: {formatDate(sub.next_billing_date)}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusBadge status={sub.status} size="sm" />
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-extrabold text-espresso">
                          {formatCurrency(toNumber(sub.grand_total))}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openHistoryModal(sub)}
                              className="px-2 py-1 text-espresso"
                              title="Audit History"
                            >
                              <History className="w-3.5 h-3.5" />
                            </Button>

                            {isStaffOrAdmin && sub.status === 'DRAFT' && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busy}
                                onClick={() => handleStatusChange(sub, 'CONFIRMED')}
                                className="text-xs gap-1"
                              >
                                <CheckCircle2 className="w-3 h-3" /> Confirm
                              </Button>
                            )}

                            {isStaffOrAdmin &&
                              (sub.status === 'DRAFT' || sub.status === 'CONFIRMED' || sub.status === 'QUOTATION') && (
                                <Button
                                  variant="primary"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => handleStatusChange(sub, 'ACTIVE')}
                                  className="text-xs gap-1"
                                >
                                  <PlayCircle className="w-3 h-3" /> Activate
                                </Button>
                              )}

                            {isStaffOrAdmin && sub.status === 'ACTIVE' && (
                              <>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => setPauseTarget(sub)}
                                  className="text-xs gap-1"
                                >
                                  <PauseCircle className="w-3 h-3" /> Pause
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => handleRenew(sub)}
                                  className="text-xs gap-1 text-emerald-800 border-emerald-200"
                                >
                                  <RefreshCw className="w-3 h-3" /> Renew
                                </Button>
                              </>
                            )}

                            {isStaffOrAdmin && sub.status === 'PAUSED' && (
                              <Button
                                variant="primary"
                                size="sm"
                                disabled={busy}
                                onClick={() => handleResume(sub)}
                                className="text-xs gap-1"
                              >
                                <PlayCircle className="w-3 h-3" /> Resume
                              </Button>
                            )}

                            {isStaffOrAdmin && sub.status !== 'CLOSED' && (
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={busy}
                                onClick={() => setCloseTarget(sub)}
                                className="text-crimson hover:bg-crimson/10 px-2 py-1"
                                title="Close Subscription"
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
              totalItems={filteredSubs.length}
              pageSize={pageSize}
              onPageChange={setPage}
            />
          </div>
        </div>

        {/* Create Subscription Modal */}
        <Modal
          isOpen={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          title="Create Subscription Contract"
          subtitle="Provision a recurring billing agreement"
          maxWidthClass="max-w-2xl"
        >
          <form onSubmit={handleCreateSubscription} className="space-y-4">
            {createError && <FeedbackBanner variant="error" message={createError} />}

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

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Initial Status</label>
                <select
                  value={initialStatus}
                  onChange={(e) => setInitialStatus(e.target.value as 'DRAFT' | 'CONFIRMED' | 'ACTIVE')}
                  className="w-full px-2.5 py-2 text-xs bg-ivory border border-blush rounded-lg"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="CONFIRMED">CONFIRMED</option>
                  <option value="DRAFT">DRAFT</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Start Date</label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-ivory border border-blush rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Expiry Date</label>
                <input
                  type="date"
                  required
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-ivory border border-blush rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Terms</label>
                <select
                  value={paymentTerms}
                  onChange={(e) => setPaymentTerms(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-ivory border border-blush rounded-lg"
                >
                  <option value="Immediate">Immediate</option>
                  <option value="Net 15">Net 15</option>
                  <option value="Net 30">Net 30</option>
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-espresso">
                  Contract Lines
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const p = products[0];
                    if (!p) return;
                    setLines((prev) => [
                      ...prev,
                      {
                        product_id: p.id,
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

            <div className="flex justify-end gap-2 pt-3 border-t border-blush">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={isSaving}>
                {isSaving ? 'Creating...' : 'Create Subscription'}
              </Button>
            </div>
          </form>
        </Modal>

        {/* Pause Reason Modal */}
        <Modal
          isOpen={Boolean(pauseTarget)}
          onClose={() => setPauseTarget(null)}
          title={`Pause ${pauseTarget?.subscription_number || ''}`}
          subtitle="Record a business reason before suspending recurring billing"
        >
          <form onSubmit={handlePauseConfirm} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-espresso mb-1">Pause Reason</label>
              <input
                type="text"
                required
                value={pauseReason}
                onChange={(e) => setPauseReason(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-blush">
              <Button type="button" variant="outline" size="sm" onClick={() => setPauseTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm">
                Pause Subscription
              </Button>
            </div>
          </form>
        </Modal>

        {/* Audit History Modal */}
        <Modal
          isOpen={Boolean(historySub)}
          onClose={() => setHistorySub(null)}
          title={`Lifecycle Audit History — ${historySub?.subscription_number || ''}`}
          subtitle="Immutable event log for state transitions and renewals"
        >
          {isHistoryLoading ? (
            <div className="py-8 text-center text-xs text-stone-grey">Loading audit log...</div>
          ) : historyLogs.length === 0 ? (
            <div className="py-8 text-center text-xs text-stone-grey">
              No lifecycle transitions recorded yet for this contract.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {historyLogs.map((log) => (
                <div key={log.id} className="p-3 rounded-lg bg-ivory border border-blush text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-espresso">
                      {log.from_status
                        ? `${log.from_status} → ${log.to_status}`
                        : `Initialized as ${log.to_status}`}
                    </span>
                    <span className="text-[10px] font-mono text-stone-grey">
                      {formatDate(log.changed_at)}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-grey-dark mt-1">
                    {log.reason || 'Lifecycle status transition recorded'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Modal>

        <ConfirmDialog
          isOpen={Boolean(closeTarget)}
          onClose={() => setCloseTarget(null)}
          onConfirm={handleCloseConfirm}
          title="Close Subscription"
          message={`Permanently close subscription "${closeTarget?.subscription_number}"? Closed subscriptions cannot be reactivated.`}
          confirmLabel="Close Contract"
        />
      </div>
    </DashboardShell>
  );
}
