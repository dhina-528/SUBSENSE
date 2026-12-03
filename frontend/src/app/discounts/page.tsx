'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Tag, Plus, Search, Trash2, CheckCircle2, RefreshCw } from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Modal, ConfirmDialog } from '@/components/ui/Modal';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { apiRequest, BackendDiscount } from '@/lib/api';
import { toNumber } from '@/lib/mappers';

export default function DiscountsPage() {
  const [discounts, setDiscounts] = useState<BackendDiscount[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Validator state
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [promoAmountInput, setPromoAmountInput] = useState('1000');
  const [validationResult, setValidationResult] = useState<{
    valid: boolean;
    discount_amount?: number;
    message?: string;
  } | null>(null);

  // Create modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<'PERCENTAGE' | 'FIXED'>('PERCENTAGE');
  const [value, setValue] = useState('15');
  const [minAmount, setMinAmount] = useState('0');
  const [minQuantity, setMinQuantity] = useState('0');
  const [validFrom, setValidFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [validTo, setValidTo] = useState('');
  const [maxUses, setMaxUses] = useState('');
  const [appliesTo, setAppliesTo] = useState<'SUBSCRIPTION' | 'PRODUCT'>('SUBSCRIPTION');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<BackendDiscount | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadDiscounts = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiRequest<BackendDiscount[]>('/discounts');
      setDiscounts(data);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load discounts.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDiscounts();
  }, [loadDiscounts]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return discounts.filter(
      (d) =>
        !q ||
        d.code.toLowerCase().includes(q) ||
        (d.description || '').toLowerCase().includes(q)
    );
  }, [discounts, searchQuery]);

  const handleCreateDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const numVal = Number(value);
    if (!code.trim() || Number.isNaN(numVal) || numVal <= 0) {
      setFormError('Promo code and positive value are required.');
      return;
    }

    setIsSaving(true);
    try {
      await apiRequest('/discounts', {
        method: 'POST',
        body: JSON.stringify({
          code: code.trim().toUpperCase(),
          description: description.trim() || null,
          type,
          value: numVal.toFixed(2),
          min_amount: (Number(minAmount) || 0).toFixed(2),
          min_quantity: Math.max(0, Math.floor(Number(minQuantity) || 0)),
          valid_from: validFrom,
          valid_to: validTo || null,
          max_uses: maxUses ? Math.max(1, Math.floor(Number(maxUses))) : null,
          applies_to: appliesTo,
        }),
      });
      setIsCreateOpen(false);
      setCode('');
      setDescription('');
      setSuccessMessage(`Created promo code ${code.trim().toUpperCase()}.`);
      await loadDiscounts();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create discount.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (d: BackendDiscount) => {
    try {
      await apiRequest(`/discounts/${d.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: !d.is_active }),
      });
      setSuccessMessage(
        `${d.code} is now ${!d.is_active ? 'ACTIVE' : 'INACTIVE'}.`
      );
      await loadDiscounts();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to toggle discount.');
    }
  };

  const handleDeleteDiscount = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await apiRequest(`/discounts/${deleteTarget.id}`, { method: 'DELETE' });
      setSuccessMessage(`Deleted discount "${deleteTarget.code}".`);
      setDeleteTarget(null);
      await loadDiscounts();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to delete discount.');
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleValidateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoCodeInput.trim()) return;
    try {
      const res = await apiRequest<{
        valid: boolean;
        discount_amount?: number;
        message?: string;
      }>(
        `/discounts/validate/${encodeURIComponent(
          promoCodeInput.trim().toUpperCase()
        )}?amount=${encodeURIComponent(promoAmountInput || '0')}&quantity=1`
      );
      setValidationResult(res);
    } catch (err) {
      setValidationResult({
        valid: false,
        message: err instanceof Error ? err.message : 'Invalid discount code',
      });
    }
  };

  return (
    <DashboardShell allowedRoles={['ADMIN']}>
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-blush">
          <div>
            <h1 className="text-2xl font-extrabold text-espresso tracking-tight">
              Discounts &amp; Promotional Rules
            </h1>
            <p className="text-xs text-stone-grey mt-1">
              Configure percentage and fixed enterprise coupon codes, usage caps, and eligibility floors.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={loadDiscounts} className="gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </Button>
            <Button variant="primary" size="sm" onClick={() => setIsCreateOpen(true)} className="gap-1.5">
              <Plus className="w-4 h-4" /> New Discount
            </Button>
          </div>
        </div>

        {errorMessage && (
          <FeedbackBanner
            variant="error"
            title="Discount API Error"
            message={errorMessage}
            onDismiss={() => setErrorMessage(null)}
            onRetry={loadDiscounts}
          />
        )}
        {successMessage && (
          <FeedbackBanner
            variant="success"
            message={successMessage}
            onDismiss={() => setSuccessMessage(null)}
          />
        )}

        {/* Live Promo Validator */}
        <form
          onSubmit={handleValidateCode}
          className="editorial-card rounded-xl p-4 flex flex-col sm:flex-row sm:items-end gap-3"
        >
          <div className="flex-1">
            <label className="block text-[10.5px] font-bold uppercase tracking-wider text-stone-grey mb-1">
              Test Promo Eligibility
            </label>
            <input
              type="text"
              value={promoCodeInput}
              onChange={(e) => setPromoCodeInput(e.target.value)}
              placeholder="Enter promo code (e.g. LAUNCH20)"
              className="w-full px-3 py-2 text-xs font-mono uppercase bg-ivory border border-blush rounded-lg text-espresso"
            />
          </div>
          <div className="w-full sm:w-40">
            <label className="block text-[10.5px] font-bold uppercase tracking-wider text-stone-grey mb-1">
              Order Subtotal ($)
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={promoAmountInput}
              onChange={(e) => setPromoAmountInput(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-ivory border border-blush rounded-lg text-espresso"
            />
          </div>
          <Button type="submit" variant="outline" size="sm" className="gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" /> Validate Code
          </Button>
          {validationResult && (
            <div className="text-xs font-semibold">
              {validationResult.valid ? (
                <span className="text-emerald-700">
                  Valid: -{formatCurrency(validationResult.discount_amount || 0)}
                </span>
              ) : (
                <span className="text-crimson">{validationResult.message || 'Not eligible'}</span>
              )}
            </div>
          )}
        </form>

        <div className="editorial-card rounded-xl p-4">
          <div className="relative w-full sm:w-80 mb-4">
            <Search className="w-3.5 h-3.5 text-stone-grey absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter discount codes..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-ivory rounded-lg border border-blush text-espresso"
            />
          </div>

          {isLoading ? (
            <div className="py-8 text-center text-xs text-stone-grey">Loading discounts...</div>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <Tag className="w-8 h-8 text-stone-grey mx-auto opacity-60" />
              <p className="text-xs text-stone-grey">No discount rules configured.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-ivory/70 border-b border-blush text-stone-grey font-bold text-[10.5px] uppercase">
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Value</th>
                    <th className="py-3 px-4">Scope &amp; Min Floor</th>
                    <th className="py-3 px-4">Validity</th>
                    <th className="py-3 px-4">Usage</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-blush/50">
                  {filtered.map((d) => (
                    <tr key={d.id} className="hover:bg-ivory/50">
                      <td className="py-3 px-4">
                        <span className="font-mono font-extrabold text-crimson">{d.code}</span>
                        {d.description && (
                          <p className="text-[10.5px] text-stone-grey">{d.description}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-espresso">
                        {d.type === 'PERCENTAGE'
                          ? `${toNumber(d.value)}%`
                          : formatCurrency(toNumber(d.value))}
                      </td>
                      <td className="py-3 px-4 text-[11px] text-stone-grey-dark">
                        {d.applies_to} · Min {formatCurrency(toNumber(d.min_amount))}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px]">
                        {formatDate(d.valid_from)} → {d.valid_to ? formatDate(d.valid_to) : 'No Expiry'}
                      </td>
                      <td className="py-3 px-4 font-mono">
                        {d.current_uses} / {d.max_uses ?? '∞'}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={d.is_active ? 'ACTIVE' : 'INACTIVE'} size="sm" />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleToggleActive(d)}
                            className="text-xs"
                          >
                            {d.is_active ? 'Disable' : 'Enable'}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteTarget(d)}
                            className="text-crimson hover:bg-crimson/10 p-1.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <Modal
          isOpen={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          title="Create Promotional Discount"
          subtitle="Admin-governed discount configuration"
        >
          <form onSubmit={handleCreateDiscount} className="space-y-4">
            {formError && <FeedbackBanner variant="error" message={formError} />}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Promo Code *</label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="ANNUAL25"
                  className="w-full px-3 py-2 text-xs font-mono uppercase bg-ivory border border-blush rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Applies To</label>
                <select
                  value={appliesTo}
                  onChange={(e) => setAppliesTo(e.target.value as 'SUBSCRIPTION' | 'PRODUCT')}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg"
                >
                  <option value="SUBSCRIPTION">SUBSCRIPTION</option>
                  <option value="PRODUCT">PRODUCT</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Type</label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as 'PERCENTAGE' | 'FIXED')}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg"
                >
                  <option value="PERCENTAGE">PERCENTAGE (%)</option>
                  <option value="FIXED">FIXED ($)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Value *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-ivory border border-blush rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Min Amount ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={minAmount}
                  onChange={(e) => setMinAmount(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-ivory border border-blush rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Valid From</label>
                <input
                  type="date"
                  required
                  value={validFrom}
                  onChange={(e) => setValidFrom(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-ivory border border-blush rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Valid To</label>
                <input
                  type="date"
                  value={validTo}
                  onChange={(e) => setValidTo(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-ivory border border-blush rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Max Uses</label>
                <input
                  type="number"
                  min="1"
                  value={maxUses}
                  onChange={(e) => setMaxUses(e.target.value)}
                  placeholder="Unlimited"
                  className="w-full px-2.5 py-2 text-xs font-mono bg-ivory border border-blush rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-espresso mb-1">Min Quantity</label>
              <input
                type="number"
                min="0"
                value={minQuantity}
                onChange={(e) => setMinQuantity(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-ivory border border-blush rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-espresso mb-1">Description</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-blush">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={isSaving}>
                {isSaving ? 'Creating...' : 'Create Discount'}
              </Button>
            </div>
          </form>
        </Modal>

        <ConfirmDialog
          isOpen={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleDeleteDiscount}
          title="Delete Discount Rule"
          message={`Delete promo code "${deleteTarget?.code}" permanently?`}
          confirmLabel="Delete Code"
          isConfirming={isDeleting}
        />
      </div>
    </DashboardShell>
  );
}
