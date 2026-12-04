'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Package,
  Plus,
  Search,
  Edit2,
  Trash2,
  Layers,
  RefreshCw,
} from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Modal, ConfirmDialog } from '@/components/ui/Modal';
import { PaginationControls } from '@/components/ui/PaginationControls';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { formatCurrency } from '@/lib/formatters';
import { useAuth } from '@/contexts/AuthContext';
import {
  apiRequest,
  BackendProduct,
  BackendProductVariant,
} from '@/lib/api';
import { toNumber } from '@/lib/mappers';

type ProductType = 'SOFTWARE' | 'SERVICE' | 'CONSUMABLE';

interface ProductFormState {
  name: string;
  type: ProductType;
  sales_price: string;
  cost_price: string;
  notes: string;
  is_active: boolean;
}

const EMPTY_PRODUCT_FORM: ProductFormState = {
  name: '',
  type: 'SOFTWARE',
  sales_price: '0.00',
  cost_price: '0.00',
  notes: '',
  is_active: true,
};

export default function ProductsPage() {
  const { isAdmin } = useAuth();
  const [products, setProducts] = useState<BackendProduct[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | ProductType>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 6;

  // Product modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<BackendProduct | null>(null);
  const [form, setForm] = useState<ProductFormState>(EMPTY_PRODUCT_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Variant modal
  const [variantProduct, setVariantProduct] = useState<BackendProduct | null>(null);
  const [variantName, setVariantName] = useState('');
  const [variantSku, setVariantSku] = useState('');
  const [variantPrice, setVariantPrice] = useState('0.00');
  const [variantError, setVariantError] = useState<string | null>(null);
  const [isSavingVariant, setIsSavingVariant] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<BackendProduct | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadProducts = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiRequest<BackendProduct[]>('/products?limit=200');
      setProducts(data);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to load product catalog.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchesType = typeFilter === 'ALL' || p.type === typeFilter;
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.notes || '').toLowerCase().includes(q) ||
        p.variants.some(
          (v) =>
            v.name.toLowerCase().includes(q) ||
            v.sku.toLowerCase().includes(q)
        );
      return matchesType && matchesSearch;
    });
  }, [products, searchQuery, typeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  const paginatedProducts = filteredProducts.slice(
    (page - 1) * pageSize,
    page * pageSize
  );

  useEffect(() => {
    if (page > totalPages) setPage(1);
  }, [page, totalPages]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setForm(EMPTY_PRODUCT_FORM);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (product: BackendProduct) => {
    setEditingProduct(product);
    setForm({
      name: product.name,
      type: product.type,
      sales_price: String(toNumber(product.sales_price)),
      cost_price: String(toNumber(product.cost_price)),
      notes: product.notes || '',
      is_active: product.is_active,
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const sales = Number(form.sales_price);
    const cost = Number(form.cost_price);
    if (!form.name.trim() || Number.isNaN(sales) || sales < 0 || Number.isNaN(cost) || cost < 0) {
      setFormError('Valid product name and non-negative sales/cost prices are required.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingProduct) {
        await apiRequest<BackendProduct>(`/products/${editingProduct.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: form.name.trim(),
            type: form.type,
            sales_price: sales.toFixed(2),
            cost_price: cost.toFixed(2),
            notes: form.notes.trim() || null,
            is_active: form.is_active,
          }),
        });
        setSuccessMessage(`Updated product "${form.name.trim()}".`);
      } else {
        await apiRequest<BackendProduct>('/products', {
          method: 'POST',
          body: JSON.stringify({
            name: form.name.trim(),
            type: form.type,
            sales_price: sales.toFixed(2),
            cost_price: cost.toFixed(2),
            notes: form.notes.trim() || null,
          }),
        });
        setSuccessMessage(`Added product "${form.name.trim()}" to catalog.`);
      }
      setIsModalOpen(false);
      await loadProducts();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddVariant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!variantProduct) return;
    setVariantError(null);

    const addPrice = Number(variantPrice);
    if (!variantName.trim() || !variantSku.trim() || Number.isNaN(addPrice) || addPrice < 0) {
      setVariantError('Variant name, SKU, and non-negative additional price are required.');
      return;
    }

    setIsSavingVariant(true);
    try {
      await apiRequest<BackendProductVariant>(`/products/${variantProduct.id}/variants`, {
        method: 'POST',
        body: JSON.stringify({
          name: variantName.trim(),
          sku: variantSku.trim(),
          additional_price: addPrice.toFixed(2),
        }),
      });
      setVariantName('');
      setVariantSku('');
      setVariantPrice('0.00');
      setVariantProduct(null);
      setSuccessMessage(`Added variant "${variantName.trim()}".`);
      await loadProducts();
    } catch (err) {
      setVariantError(err instanceof Error ? err.message : 'Unable to add variant.');
    } finally {
      setIsSavingVariant(false);
    }
  };

  const handleDeleteVariant = async (variantId: string, sku: string) => {
    try {
      await apiRequest(`/products/variants/${variantId}`, { method: 'DELETE' });
      setSuccessMessage(`Removed variant SKU ${sku}.`);
      await loadProducts();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to delete variant.'
      );
    }
  };

  const handleDeleteProduct = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await apiRequest(`/products/${deleteTarget.id}`, { method: 'DELETE' });
      setSuccessMessage(`Deleted product "${deleteTarget.name}".`);
      setDeleteTarget(null);
      await loadProducts();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to delete product.'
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
              Product &amp; Variant Catalog
            </h1>
            <p className="text-xs text-stone-grey mt-1">
              Configure core SaaS modules, implementation services, and SKU add-on variants.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={loadProducts} className="gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </Button>
            {isAdmin && (
              <Button variant="primary" size="sm" onClick={openCreateModal} className="gap-1.5">
                <Plus className="w-4 h-4" /> New Product
              </Button>
            )}
          </div>
        </div>

        {errorMessage && (
          <FeedbackBanner
            variant="error"
            title="Catalog API Error"
            message={errorMessage}
            onDismiss={() => setErrorMessage(null)}
            onRetry={loadProducts}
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
              placeholder="Search products or variant SKUs..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-ivory rounded-lg border border-blush text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
            />
          </div>

          <div className="flex items-center gap-1 bg-ivory p-1 rounded-lg border border-blush text-xs flex-wrap">
            {(['ALL', 'SOFTWARE', 'SERVICE', 'CONSUMABLE'] as const).map((type) => (
              <button
                key={type}
                onClick={() => {
                  setTypeFilter(type);
                  setPage(1);
                }}
                className={`px-3 py-1 rounded font-semibold cursor-pointer transition-colors ${typeFilter === type
                    ? 'bg-crimson text-white'
                    : 'text-stone-grey hover:text-espresso'
                  }`}
              >
                {type}
              </button>
            ))}
          </div>
        </div>

        {/* Product Cards */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-44 rounded-xl bg-ivory-dark animate-pulse border border-blush" />
            ))}
          </div>
        ) : paginatedProducts.length === 0 ? (
          <div className="editorial-card rounded-xl py-12 text-center space-y-2">
            <Package className="w-8 h-8 text-stone-grey mx-auto opacity-60" />
            <p className="text-sm font-bold text-espresso">No catalog items matched</p>
            <p className="text-xs text-stone-grey">Add a product or clear filters.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {paginatedProducts.map((product) => {
              const sales = toNumber(product.sales_price);
              const cost = toNumber(product.cost_price);
              const margin = sales > 0 ? (((sales - cost) / sales) * 100).toFixed(0) : '0';

              return (
                <div key={product.id} className="editorial-card rounded-xl p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-bold text-sm text-espresso">{product.name}</h3>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-ivory border border-blush text-stone-grey-dark">
                            {product.type}
                          </span>
                          <StatusBadge status={product.is_active ? 'ACTIVE' : 'INACTIVE'} size="sm" />
                        </div>
                        {product.notes && (
                          <p className="text-xs text-stone-grey mt-1.5">{product.notes}</p>
                        )}
                      </div>

                      {isAdmin && (
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditModal(product)}
                            className="p-1.5 text-espresso hover:bg-blush/40"
                            title="Edit Product"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteTarget(product)}
                            className="p-1.5 text-crimson hover:bg-crimson/10"
                            title="Delete Product"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 mt-4 p-3 rounded-lg bg-ivory/70 border border-blush text-xs">
                      <div>
                        <span className="text-[10px] text-stone-grey uppercase font-semibold block">
                          Sales Price
                        </span>
                        <span className="font-mono font-bold text-espresso">
                          {formatCurrency(sales)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-stone-grey uppercase font-semibold block">
                          Cost Basis
                        </span>
                        <span className="font-mono font-semibold text-stone-grey-dark">
                          {formatCurrency(cost)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-stone-grey uppercase font-semibold block">
                          Gross Margin
                        </span>
                        <span className="font-mono font-bold text-emerald-700">{margin}%</span>
                      </div>
                    </div>
                  </div>

                  {/* Variants Section */}
                  <div className="pt-3 border-t border-blush/60 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] font-bold uppercase tracking-wider text-stone-grey flex items-center gap-1">
                        <Layers className="w-3 h-3" /> Variants ({product.variants.length})
                      </span>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            setVariantProduct(product);
                            setVariantError(null);
                          }}
                          className="text-[11px] font-semibold text-crimson hover:underline cursor-pointer"
                        >
                          + Add Variant
                        </button>
                      )}
                    </div>

                    {product.variants.length > 0 ? (
                      <div className="space-y-1.5">
                        {product.variants.map((variant) => (
                          <div
                            key={variant.id}
                            className="flex items-center justify-between px-2.5 py-1.5 rounded bg-ivory border border-blush/70 text-[11px]"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-espresso">{variant.name}</span>{' '}
                              <span className="font-mono text-stone-grey">({variant.sku})</span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono font-bold text-espresso">
                                +{formatCurrency(toNumber(variant.additional_price))}
                              </span>
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteVariant(variant.id, variant.sku)}
                                  className="text-crimson hover:underline text-[10px] cursor-pointer"
                                  title="Delete variant"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-stone-grey italic">No SKU variants configured.</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="editorial-card rounded-xl px-4 py-3">
          <PaginationControls
            currentPage={page}
            totalPages={totalPages}
            totalItems={filteredProducts.length}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </div>

        {/* Create/Edit Product Modal */}
        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title={editingProduct ? 'Edit Product' : 'Create Product'}
          subtitle="Define pricing, cost basis, and product category"
        >
          <form onSubmit={handleSaveProduct} className="space-y-4">
            {formError && <FeedbackBanner variant="error" message={formError} />}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Product Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Type *</label>
                <select
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value as ProductType })}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
                >
                  <option value="SOFTWARE">SOFTWARE</option>
                  <option value="SERVICE">SERVICE</option>
                  <option value="CONSUMABLE">CONSUMABLE</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Sales Price ($) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.sales_price}
                  onChange={(e) => setForm({ ...form, sales_price: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono bg-ivory border border-blush rounded-lg text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Cost Price ($) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.cost_price}
                  onChange={(e) => setForm({ ...form, cost_price: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono bg-ivory border border-blush rounded-lg text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-espresso mb-1">Description / Notes</label>
              <textarea
                rows={3}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
              />
            </div>

            {editingProduct && (
              <label className="flex items-center gap-2 text-xs font-semibold text-espresso cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  className="rounded border-blush text-crimson"
                />
                Active in Catalog
              </label>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-blush">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={isSaving}>
                {isSaving ? 'Saving...' : editingProduct ? 'Save Product' : 'Create Product'}
              </Button>
            </div>
          </form>
        </Modal>

        {/* Add Variant Modal */}
        <Modal
          isOpen={Boolean(variantProduct)}
          onClose={() => setVariantProduct(null)}
          title={`Add Variant to ${variantProduct?.name || ''}`}
          subtitle="Create a billable SKU tier or add-on"
        >
          <form onSubmit={handleAddVariant} className="space-y-4">
            {variantError && <FeedbackBanner variant="error" message={variantError} />}
            <div>
              <label className="block text-xs font-semibold text-espresso mb-1">Variant Name *</label>
              <input
                type="text"
                required
                value={variantName}
                onChange={(e) => setVariantName(e.target.value)}
                placeholder="Enterprise AI Pack"
                className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">SKU *</label>
                <input
                  type="text"
                  required
                  value={variantSku}
                  onChange={(e) => setVariantSku(e.target.value)}
                  placeholder="SUB-ENT-AI"
                  className="w-full px-3 py-2 text-xs font-mono bg-ivory border border-blush rounded-lg text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Additional Price ($) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={variantPrice}
                  onChange={(e) => setVariantPrice(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-ivory border border-blush rounded-lg text-espresso focus:outline-none focus:ring-1 focus:ring-crimson"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-blush">
              <Button type="button" variant="outline" size="sm" onClick={() => setVariantProduct(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={isSavingVariant}>
                {isSavingVariant ? 'Adding...' : 'Add Variant'}
              </Button>
            </div>
          </form>
        </Modal>

        <ConfirmDialog
          isOpen={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleDeleteProduct}
          title="Delete Product"
          message={`Delete "${deleteTarget?.name}" from the catalog? Products referenced on active subscriptions or invoices cannot be deleted.`}
          confirmLabel="Delete Product"
          isConfirming={isDeleting}
        />
      </div>
    </DashboardShell>
  );
}
