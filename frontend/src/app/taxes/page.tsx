'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Percent, Plus, Trash2, Edit2, RefreshCw } from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Modal, ConfirmDialog } from '@/components/ui/Modal';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { formatCurrency } from '@/lib/formatters';
import { apiRequest, BackendTax } from '@/lib/api';
import { toNumber } from '@/lib/mappers';

export default function TaxesPage() {
  const [taxes, setTaxes] = useState<BackendTax[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [sampleSubtotal, setSampleSubtotal] = useState('1000');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTax, setEditingTax] = useState<BackendTax | null>(null);
  const [name, setName] = useState('');
  const [ratePercent, setRatePercent] = useState('10');
  const [regionCode, setRegionCode] = useState('US-FED');
  const [isCompound, setIsCompound] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<BackendTax | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadTaxes = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiRequest<BackendTax[]>('/taxes');
      setTaxes(data);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load taxes.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTaxes();
  }, [loadTaxes]);

  const openCreateModal = () => {
    setEditingTax(null);
    setName('');
    setRatePercent('10');
    setRegionCode('US-FED');
    setIsCompound(false);
    setIsActive(true);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (tax: BackendTax) => {
    setEditingTax(tax);
    setName(tax.name);
    setRatePercent(String(toNumber(tax.rate_percent)));
    setRegionCode(tax.region_code || '');
    setIsCompound(tax.is_compound);
    setIsActive(tax.is_active);
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSaveTax = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const rate = Number(ratePercent);
    if (!name.trim() || Number.isNaN(rate) || rate < 0 || rate > 100) {
      setFormError('Tax name and valid percentage between 0 and 100 are required.');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        name: name.trim(),
        rate_percent: rate.toFixed(2),
        region_code: regionCode.trim() || null,
        is_compound: isCompound,
      };
      if (editingTax) {
        await apiRequest(`/taxes/${editingTax.id}`, {
          method: 'PUT',
          body: JSON.stringify({ ...payload, is_active: isActive }),
        });
        setSuccessMessage(`Updated tax rule "${name.trim()}".`);
      } else {
        await apiRequest('/taxes', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSuccessMessage(`Created tax rule "${name.trim()}".`);
      }
      setIsModalOpen(false);
      await loadTaxes();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save tax rule.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteTax = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await apiRequest(`/taxes/${deleteTarget.id}`, { method: 'DELETE' });
      setSuccessMessage(`Deleted tax "${deleteTarget.name}".`);
      setDeleteTarget(null);
      await loadTaxes();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to delete tax rule.');
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const previewAmount = Math.max(0, Number(sampleSubtotal) || 0);
  const activeTaxes = taxes.filter((t) => t.is_active);
  const baseTax = activeTaxes
    .filter((t) => !t.is_compound)
    .reduce((sum, t) => sum + (previewAmount * toNumber(t.rate_percent)) / 100, 0);
  const compoundTax = activeTaxes
    .filter((t) => t.is_compound)
    .reduce((sum, t) => sum + ((previewAmount + baseTax) * toNumber(t.rate_percent)) / 100, 0);

  return (
    <DashboardShell allowedRoles={['ADMIN']}>
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-blush">
          <div>
            <h1 className="text-2xl font-extrabold text-espresso tracking-tight">
              Tax Jurisdictions &amp; Compliance Rules
            </h1>
            <p className="text-xs text-stone-grey mt-1">
              Manage regional VAT, GST, and compounding tax rates applied across recurring invoices and quotes.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={loadTaxes} className="gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </Button>
            <Button variant="primary" size="sm" onClick={openCreateModal} className="gap-1.5">
              <Plus className="w-4 h-4" /> New Tax Rule
            </Button>
          </div>
        </div>

        {errorMessage && (
          <FeedbackBanner
            variant="error"
            title="Tax API Error"
            message={errorMessage}
            onDismiss={() => setErrorMessage(null)}
            onRetry={loadTaxes}
          />
        )}
        {successMessage && (
          <FeedbackBanner
            variant="success"
            message={successMessage}
            onDismiss={() => setSuccessMessage(null)}
          />
        )}

        {/* Tax Preview Simulator */}
        <div className="editorial-card rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold text-espresso whitespace-nowrap">
              Tax Simulation Base ($):
            </label>
            <input
              type="number"
              min="0"
              step="10"
              value={sampleSubtotal}
              onChange={(e) => setSampleSubtotal(e.target.value)}
              className="w-36 px-3 py-1.5 text-xs font-mono bg-ivory border border-blush rounded-lg text-espresso"
            />
          </div>
          <div className="text-xs font-mono flex flex-wrap items-center gap-4">
            <span>Base Taxes: <strong>{formatCurrency(baseTax)}</strong></span>
            <span>Compound Taxes: <strong>{formatCurrency(compoundTax)}</strong></span>
            <span className="text-crimson font-extrabold">
              Simulated Gross Total: {formatCurrency(previewAmount + baseTax + compoundTax)}
            </span>
          </div>
        </div>

        <div className="editorial-card rounded-xl overflow-hidden">
          {isLoading ? (
            <div className="p-8 text-center text-xs text-stone-grey">Loading tax rules...</div>
          ) : taxes.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Percent className="w-8 h-8 text-stone-grey mx-auto opacity-60" />
              <p className="text-sm font-bold text-espresso">No tax rules configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-ivory/70 border-b border-blush text-stone-grey font-bold text-[10.5px] uppercase">
                    <th className="py-3.5 px-4">Tax Name</th>
                    <th className="py-3.5 px-4">Region Code</th>
                    <th className="py-3.5 px-4">Rate %</th>
                    <th className="py-3.5 px-4">Compounding</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-blush/50">
                  {taxes.map((tax) => (
                    <tr key={tax.id} className="hover:bg-ivory/50">
                      <td className="py-3.5 px-4 font-bold text-espresso">{tax.name}</td>
                      <td className="py-3.5 px-4 font-mono text-stone-grey-dark">
                        {tax.region_code || 'GLOBAL'}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-extrabold text-crimson">
                        {toNumber(tax.rate_percent).toFixed(2)}%
                      </td>
                      <td className="py-3.5 px-4 text-[11px] font-semibold">
                        {tax.is_compound ? 'Compound' : 'Simple'}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusBadge status={tax.is_active ? 'ACTIVE' : 'INACTIVE'} size="sm" />
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditModal(tax)}
                            className="p-1.5 text-espresso"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteTarget(tax)}
                            className="p-1.5 text-crimson hover:bg-crimson/10"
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
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title={editingTax ? 'Edit Tax Jurisdiction' : 'Create Tax Jurisdiction'}
          subtitle="Admin-governed tax computation parameters"
        >
          <form onSubmit={handleSaveTax} className="space-y-4">
            {formError && <FeedbackBanner variant="error" message={formError} />}
            <div>
              <label className="block text-xs font-semibold text-espresso mb-1">Tax Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Standard GST 18%"
                className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Rate (%) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  required
                  value={ratePercent}
                  onChange={(e) => setRatePercent(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-ivory border border-blush rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Region Code</label>
                <input
                  type="text"
                  value={regionCode}
                  onChange={(e) => setRegionCode(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-ivory border border-blush rounded-lg"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-4 text-xs font-semibold text-espresso">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isCompound}
                  onChange={(e) => setIsCompound(e.target.checked)}
                />
                Compound Tax
              </label>
              {editingTax && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                  />
                  Active Tax Rule
                </label>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-blush">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={isSaving}>
                {isSaving ? 'Saving...' : editingTax ? 'Save Tax' : 'Create Tax'}
              </Button>
            </div>
          </form>
        </Modal>

        <ConfirmDialog
          isOpen={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleDeleteTax}
          title="Delete Tax Rule"
          message={`Delete "${deleteTarget?.name}" (${toNumber(deleteTarget?.rate_percent)}%) permanently?`}
          confirmLabel="Delete Tax"
          isConfirming={isDeleting}
        />
      </div>
    </DashboardShell>
  );
}
