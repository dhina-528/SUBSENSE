'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users,
  Plus,
  Search,
  Edit2,
  Trash2,
  Building2,
  Mail,
  Phone,
  MapPin,
  RefreshCw,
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
  BackendSubscription,
} from '@/lib/api';
import { toNumber } from '@/lib/mappers';

interface CustomerFormState {
  company_name: string;
  contact_name: string;
  email: string;
  phone: string;
  billing_address: string;
  tax_identifier: string;
  is_active: boolean;
}

const EMPTY_FORM: CustomerFormState = {
  company_name: '',
  contact_name: '',
  email: '',
  phone: '',
  billing_address: '',
  tax_identifier: '',
  is_active: true,
};

export default function CustomersPage() {
  const { isAdmin } = useAuth();
  const [customers, setCustomers] = useState<BackendCustomer[]>([]);
  const [subscriptions, setSubscriptions] = useState<BackendSubscription[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<BackendCustomer | null>(null);
  const [form, setForm] = useState<CustomerFormState>(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<BackendCustomer | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [custData, subData] = await Promise.all([
        apiRequest<BackendCustomer[]>('/customers?limit=200'),
        apiRequest<BackendSubscription[]>('/subscriptions?limit=500'),
      ]);
      setCustomers(custData);
      setSubscriptions(subData);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to load customers from backend.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const customerMetrics = useMemo(() => {
    const map = new Map<string, { activeSubs: number; mrr: number }>();
    for (const sub of subscriptions) {
      const current = map.get(sub.customer_id) || { activeSubs: 0, mrr: 0 };
      if (sub.status === 'ACTIVE') {
        current.activeSubs += 1;
        current.mrr += toNumber(sub.grand_total);
      }
      map.set(sub.customer_id, current);
    }
    return map;
  }, [subscriptions]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers.filter((c) => {
      const matchesSearch =
        !q ||
        c.company_name.toLowerCase().includes(q) ||
        c.contact_name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        (c.tax_identifier || '').toLowerCase().includes(q);
      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' && c.is_active) ||
        (statusFilter === 'INACTIVE' && !c.is_active);
      return matchesSearch && matchesStatus;
    });
  }, [customers, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredCustomers.length / pageSize));
  const paginatedCustomers = filteredCustomers.slice(
    (page - 1) * pageSize,
    page * pageSize
  );

  useEffect(() => {
    if (page > totalPages) setPage(1);
  }, [page, totalPages]);

  const openCreateModal = () => {
    setEditingCustomer(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (customer: BackendCustomer) => {
    setEditingCustomer(customer);
    setForm({
      company_name: customer.company_name,
      contact_name: customer.contact_name,
      email: customer.email,
      phone: customer.phone || '',
      billing_address: customer.billing_address,
      tax_identifier: customer.tax_identifier || '',
      is_active: customer.is_active,
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.company_name.trim() || !form.contact_name.trim() || !form.email.trim() || !form.billing_address.trim()) {
      setFormError('Company name, contact name, email, and billing address are required.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingCustomer) {
        await apiRequest<BackendCustomer>(`/customers/${editingCustomer.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            company_name: form.company_name.trim(),
            contact_name: form.contact_name.trim(),
            email: form.email.trim(),
            phone: form.phone.trim() || null,
            billing_address: form.billing_address.trim(),
            tax_identifier: form.tax_identifier.trim() || null,
            is_active: form.is_active,
          }),
        });
        setSuccessMessage(`Updated customer account "${form.company_name.trim()}".`);
      } else {
        await apiRequest<BackendCustomer>('/customers', {
          method: 'POST',
          body: JSON.stringify({
            company_name: form.company_name.trim(),
            contact_name: form.contact_name.trim(),
            email: form.email.trim(),
            phone: form.phone.trim() || null,
            billing_address: form.billing_address.trim(),
            tax_identifier: form.tax_identifier.trim() || null,
          }),
        });
        setSuccessMessage(`Created customer account "${form.company_name.trim()}".`);
      }
      setIsModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save customer.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteCustomer = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setErrorMessage(null);
    try {
      await apiRequest(`/customers/${deleteTarget.id}`, { method: 'DELETE' });
      setSuccessMessage(`Removed customer "${deleteTarget.company_name}".`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to delete customer.'
      );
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
              B2B Customer Directory
            </h1>
            <p className="text-xs text-stone-grey mt-1">
              Manage enterprise accounts, billing entities, tax identifiers, and contract volume.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={loadData} className="gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </Button>
            <Button variant="primary" size="sm" onClick={openCreateModal} className="gap-1.5">
              <Plus className="w-4 h-4" /> New Customer
            </Button>
          </div>
        </div>

        {errorMessage && (
          <FeedbackBanner
            variant="error"
            title="Customer Operation Error"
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

        {/* Filter Bar */}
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
              placeholder="Search company, contact, email, or Tax ID..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-ivory rounded-lg border border-blush text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
            />
          </div>

          <div className="flex items-center gap-1 bg-ivory p-1 rounded-lg border border-blush text-xs">
            {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((status) => (
              <button
                key={status}
                onClick={() => {
                  setStatusFilter(status);
                  setPage(1);
                }}
                className={`px-3 py-1 rounded font-semibold cursor-pointer transition-colors ${
                  statusFilter === status
                    ? 'bg-crimson text-white'
                    : 'text-stone-grey hover:text-espresso'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {/* Table */}
        <div className="editorial-card rounded-xl overflow-hidden">
          {isLoading ? (
            <div className="p-8 space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 rounded-lg bg-ivory-dark animate-pulse" />
              ))}
            </div>
          ) : paginatedCustomers.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Users className="w-8 h-8 text-stone-grey mx-auto opacity-60" />
              <p className="text-sm font-bold text-espresso">No customers found</p>
              <p className="text-xs text-stone-grey">
                Adjust filters or register a new B2B customer account.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-ivory/70 border-b border-blush text-stone-grey font-bold text-[10.5px] uppercase tracking-wider">
                    <th className="py-3.5 px-4">Company &amp; Tax ID</th>
                    <th className="py-3.5 px-4">Primary Contact</th>
                    <th className="py-3.5 px-4">Billing Address</th>
                    <th className="py-3.5 px-4 text-center">Active Contracts</th>
                    <th className="py-3.5 px-4 text-right">Active MRR</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-blush/50">
                  {paginatedCustomers.map((customer) => {
                    const stats = customerMetrics.get(customer.id) || { activeSubs: 0, mrr: 0 };
                    return (
                      <tr key={customer.id} className="hover:bg-ivory/50 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-burgundy/10 text-burgundy flex items-center justify-center shrink-0">
                              <Building2 className="w-4 h-4" />
                            </div>
                            <div>
                              <p className="font-bold text-espresso">{customer.company_name}</p>
                              <p className="text-[10.5px] font-mono text-stone-grey">
                                {customer.tax_identifier || 'No Tax ID'} · Added {formatDate(customer.created_at)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-espresso">{customer.contact_name}</p>
                          <p className="text-[10.5px] text-stone-grey flex items-center gap-1 mt-0.5">
                            <Mail className="w-3 h-3" /> {customer.email}
                          </p>
                          {customer.phone && (
                            <p className="text-[10.5px] text-stone-grey flex items-center gap-1">
                              <Phone className="w-3 h-3" /> {customer.phone}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-stone-grey-dark max-w-xs">
                          <span className="flex items-start gap-1">
                            <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-stone-grey" />
                            <span className="line-clamp-2">{customer.billing_address}</span>
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center font-mono font-bold text-espresso">
                          {stats.activeSubs}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-espresso">
                          {formatCurrency(stats.mrr)}
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusBadge status={customer.is_active ? 'ACTIVE' : 'INACTIVE'} size="sm" />
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditModal(customer)}
                              className="p-1.5 text-espresso hover:bg-blush/40"
                              title="Edit Customer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </Button>
                            {isAdmin && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setDeleteTarget(customer)}
                                className="p-1.5 text-crimson hover:bg-crimson/10"
                                title="Delete Customer (Admin Only)"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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
              totalItems={filteredCustomers.length}
              pageSize={pageSize}
              onPageChange={setPage}
            />
          </div>
        </div>

        {/* Create / Edit Modal */}
        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title={editingCustomer ? 'Edit Customer Account' : 'Create B2B Customer'}
          subtitle={editingCustomer ? `Updating ${editingCustomer.company_name}` : 'Register a new billing customer in SUBSENSE'}
        >
          <form onSubmit={handleSaveCustomer} className="space-y-4">
            {formError && (
              <FeedbackBanner variant="error" message={formError} />
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">
                  Company Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.company_name}
                  onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">
                  Contact Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.contact_name}
                  onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">
                  Billing Email *
                </label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">
                  Phone Number
                </label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-espresso mb-1">
                Billing Address *
              </label>
              <input
                type="text"
                required
                value={form.billing_address}
                onChange={(e) => setForm({ ...form, billing_address: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-center">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">
                  Tax Identifier / GSTIN / VAT
                </label>
                <input
                  type="text"
                  value={form.tax_identifier}
                  onChange={(e) => setForm({ ...form, tax_identifier: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono bg-ivory border border-blush rounded-lg text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
                />
              </div>
              {editingCustomer && (
                <label className="flex items-center gap-2 text-xs font-semibold text-espresso pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                    className="rounded border-blush text-crimson focus:ring-crimson"
                  />
                  Account Active
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-blush">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={isSaving}>
                {isSaving ? 'Saving...' : editingCustomer ? 'Save Changes' : 'Create Customer'}
              </Button>
            </div>
          </form>
        </Modal>

        <ConfirmDialog
          isOpen={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleDeleteCustomer}
          title="Delete Customer Account"
          message={`Remove "${deleteTarget?.company_name}"? Accounts linked to historical subscriptions or invoices cannot be deleted to preserve audit integrity.`}
          confirmLabel="Delete Account"
          isConfirming={isDeleting}
        />
      </div>
    </DashboardShell>
  );
}
