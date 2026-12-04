'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Layers, Plus, Search, Edit2, Trash2, CheckCircle2, RefreshCw } from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Modal, ConfirmDialog } from '@/components/ui/Modal';
import { PaginationControls } from '@/components/ui/PaginationControls';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { useAuth } from '@/contexts/AuthContext';
import { apiRequest, BackendPlan } from '@/lib/api';
import { toNumber } from '@/lib/mappers';

type BillingFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

interface PlanFormState {
  name: string;
  description: string;
  billing_frequency: BillingFrequency;
  price: string;
  min_quantity: string;
  available_from: string;
  available_to: string;
  can_auto_close: boolean;
  can_pause: boolean;
  can_renew_early: boolean;
  is_active: boolean;
}

function getDefaultPlanForm(): PlanFormState {
  return {
    name: '',
    description: '',
    billing_frequency: 'MONTHLY',
    price: '0.00',
    min_quantity: '1',
    available_from: new Date().toISOString().slice(0, 10),
    available_to: '',
    can_auto_close: false,
    can_pause: true,
    can_renew_early: true,
    is_active: true,
  };
}

export default function PlansPage() {
  const { isAdmin } = useAuth();
  const [plans, setPlans] = useState<BackendPlan[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [freqFilter, setFreqFilter] = useState<'ALL' | BillingFrequency>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 6;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<BackendPlan | null>(null);
  const [form, setForm] = useState<PlanFormState>(getDefaultPlanForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<BackendPlan | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadPlans = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiRequest<BackendPlan[]>('/plans?limit=200');
      setPlans(data);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load plans.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  const filteredPlans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return plans.filter((p) => {
      const matchesFreq = freqFilter === 'ALL' || p.billing_frequency === freqFilter;
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q);
      return matchesFreq && matchesSearch;
    });
  }, [plans, searchQuery, freqFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredPlans.length / pageSize));
  const paginatedPlans = filteredPlans.slice((page - 1) * pageSize, page * pageSize);

  const openCreateModal = () => {
    setEditingPlan(null);
    setForm(getDefaultPlanForm());
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (plan: BackendPlan) => {
    setEditingPlan(plan);
    setForm({
      name: plan.name,
      description: plan.description || '',
      billing_frequency: plan.billing_frequency,
      price: String(toNumber(plan.price)),
      min_quantity: String(plan.min_quantity),
      available_from: plan.available_from,
      available_to: plan.available_to || '',
      can_auto_close: plan.can_auto_close,
      can_pause: plan.can_pause,
      can_renew_early: plan.can_renew_early,
      is_active: plan.is_active,
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const price = Number(form.price);
    const minQty = Number(form.min_quantity);
    if (!form.name.trim() || Number.isNaN(price) || price < 0 || Number.isNaN(minQty) || minQty < 1) {
      setFormError('Plan name, non-negative price, and minimum quantity (>= 1) are required.');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        billing_frequency: form.billing_frequency,
        price: price.toFixed(2),
        min_quantity: Math.floor(minQty),
        available_from: form.available_from,
        available_to: form.available_to || null,
        can_auto_close: form.can_auto_close,
        can_pause: form.can_pause,
        can_renew_early: form.can_renew_early,
      };
      if (editingPlan) {
        await apiRequest(`/plans/${editingPlan.id}`, {
          method: 'PUT',
          body: JSON.stringify({ ...payload, is_active: form.is_active }),
        });
        setSuccessMessage(`Updated plan "${form.name.trim()}".`);
      } else {
        await apiRequest('/plans', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSuccessMessage(`Created plan "${form.name.trim()}".`);
      }
      setIsModalOpen(false);
      await loadPlans();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save plan.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeletePlan = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await apiRequest(`/plans/${deleteTarget.id}`, { method: 'DELETE' });
      setSuccessMessage(`Removed plan "${deleteTarget.name}".`);
      setDeleteTarget(null);
      await loadPlans();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to delete plan.');
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <DashboardShell allowedRoles={['ADMIN', 'STAFF']}>
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-blush">
          <div>
            <h1 className="text-2xl font-extrabold text-espresso tracking-tight">
              Subscription Plans &amp; Billing Tiers
            </h1>
            <p className="text-xs text-stone-grey mt-1">
              Define recurring billing frequencies, contract rules (pause/auto-close/early renewal), and base tier rates.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={loadPlans} className="gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </Button>
            {isAdmin && (
              <Button variant="primary" size="sm" onClick={openCreateModal} className="gap-1.5">
                <Plus className="w-4 h-4" /> New Plan
              </Button>
            )}
          </div>
        </div>

        {errorMessage && (
          <FeedbackBanner
            variant="error"
            title="Plan API Error"
            message={errorMessage}
            onDismiss={() => setErrorMessage(null)}
            onRetry={loadPlans}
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
              placeholder="Search plan names or descriptions..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-ivory rounded-lg border border-blush text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
            />
          </div>
          <div className="flex items-center gap-1 bg-ivory p-1 rounded-lg border border-blush text-xs flex-wrap">
            {(['ALL', 'MONTHLY', 'YEARLY', 'WEEKLY', 'DAILY'] as const).map((freq) => (
              <button
                key={freq}
                onClick={() => {
                  setFreqFilter(freq);
                  setPage(1);
                }}
                className={`px-3 py-1 rounded font-semibold cursor-pointer transition-colors ${
                  freqFilter === freq ? 'bg-crimson text-white' : 'text-stone-grey hover:text-espresso'
                }`}
              >
                {freq}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-52 rounded-xl bg-ivory-dark animate-pulse border border-blush" />
            ))}
          </div>
        ) : paginatedPlans.length === 0 ? (
          <div className="editorial-card rounded-xl py-12 text-center space-y-2">
            <Layers className="w-8 h-8 text-stone-grey mx-auto opacity-60" />
            <p className="text-sm font-bold text-espresso">No recurring plans matched</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {paginatedPlans.map((plan) => (
              <div key={plan.id} className="editorial-card rounded-xl p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-burgundy/10 text-burgundy">
                        {plan.billing_frequency}
                      </span>
                      <h3 className="text-base font-extrabold text-espresso mt-2">{plan.name}</h3>
                    </div>
                    <StatusBadge status={plan.is_active ? 'ACTIVE' : 'INACTIVE'} size="sm" />
                  </div>

                  <p className="text-2xl font-black text-crimson font-mono mt-3">
                    {formatCurrency(toNumber(plan.price))}
                    <span className="text-xs font-sans font-semibold text-stone-grey">
                      {' '}/ {plan.billing_frequency.toLowerCase()}
                    </span>
                  </p>

                  {plan.description && (
                    <p className="text-xs text-stone-grey mt-2">{plan.description}</p>
                  )}

                  <div className="mt-4 pt-3 border-t border-blush/60 space-y-1.5 text-[11px] text-espresso">
                    <div className="flex items-center justify-between">
                      <span className="text-stone-grey">Min Quantity</span>
                      <span className="font-mono font-bold">{plan.min_quantity}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-stone-grey">Available From</span>
                      <span className="font-mono">{formatDate(plan.available_from)}</span>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5 text-[10px]">
                    {plan.can_pause && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                        <CheckCircle2 className="w-3 h-3" /> Pauseable
                      </span>
                    )}
                    {plan.can_renew_early && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-ivory text-espresso border border-blush font-semibold">
                        Early Renewal
                      </span>
                    )}
                    {plan.can_auto_close && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-ivory text-espresso border border-blush font-semibold">
                        Auto-Close
                      </span>
                    )}
                  </div>
                </div>

                {isAdmin && (
                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-blush/60">
                    <Button variant="outline" size="sm" onClick={() => openEditModal(plan)} className="gap-1">
                      <Edit2 className="w-3 h-3" /> Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeleteTarget(plan)}
                      className="text-crimson hover:bg-crimson/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="editorial-card rounded-xl px-4 py-3">
          <PaginationControls
            currentPage={page}
            totalPages={totalPages}
            totalItems={filteredPlans.length}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </div>

        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title={editingPlan ? 'Edit Subscription Plan' : 'Create Subscription Plan'}
          subtitle="Configure billing cycle rules and base pricing"
        >
          <form onSubmit={handleSavePlan} className="space-y-4">
            {formError && <FeedbackBanner variant="error" message={formError} />}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Plan Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Billing Frequency *</label>
                <select
                  value={form.billing_frequency}
                  onChange={(e) => setForm({ ...form, billing_frequency: e.target.value as BillingFrequency })}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
                >
                  <option value="DAILY">DAILY</option>
                  <option value="WEEKLY">WEEKLY</option>
                  <option value="MONTHLY">MONTHLY</option>
                  <option value="YEARLY">YEARLY</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Base Price ($) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono bg-ivory border border-blush rounded-lg text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Min Quantity *</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={form.min_quantity}
                  onChange={(e) => setForm({ ...form, min_quantity: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono bg-ivory border border-blush rounded-lg text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Available From *</label>
                <input
                  type="date"
                  required
                  value={form.available_from}
                  onChange={(e) => setForm({ ...form, available_from: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Available To (Optional)</label>
                <input
                  type="date"
                  value={form.available_to}
                  onChange={(e) => setForm({ ...form, available_to: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-espresso mb-1">Description</label>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs font-semibold text-espresso pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.can_pause}
                  onChange={(e) => setForm({ ...form, can_pause: e.target.checked })}
                />
                Allow Pause
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.can_renew_early}
                  onChange={(e) => setForm({ ...form, can_renew_early: e.target.checked })}
                />
                Allow Early Renewal
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.can_auto_close}
                  onChange={(e) => setForm({ ...form, can_auto_close: e.target.checked })}
                />
                Auto-Close on Expiry
              </label>
              {editingPlan && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  />
                  Active Plan
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-blush">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={isSaving}>
                {isSaving ? 'Saving...' : editingPlan ? 'Save Plan' : 'Create Plan'}
              </Button>
            </div>
          </form>
        </Modal>

        <ConfirmDialog
          isOpen={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleDeletePlan}
          title="Delete Plan"
          message={`Delete "${deleteTarget?.name}"? Plans used by active subscriptions cannot be deleted.`}
          confirmLabel="Delete Plan"
          isConfirming={isDeleting}
        />
      </div>
    </DashboardShell>
  );
}
