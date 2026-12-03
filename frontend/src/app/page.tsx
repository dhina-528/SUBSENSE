'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  DollarSign,
  Repeat,
  Clock,
  AlertTriangle,
  Receipt,
  CreditCard,
  RefreshCw,
} from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { PageHeader, DatePeriod } from '@/components/dashboard/PageHeader';
import { MetricCard } from '@/components/dashboard/MetricCard';
import { RevenueChart } from '@/components/dashboard/RevenueChart';
import { SubscriptionChart } from '@/components/dashboard/SubscriptionChart';
import { RevenueBreakdown } from '@/components/dashboard/RevenueBreakdown';
import {
  RecentTransactions,
  TransactionStatusFilter,
} from '@/components/dashboard/RecentTransactions';
import { UpcomingRenewals } from '@/components/dashboard/UpcomingRenewals';
import { RenewalRiskOverview } from '@/components/dashboard/RenewalRiskOverview';
import { SubscriptionHealthSummary } from '@/components/dashboard/SubscriptionHealthSummary';
import { ActivityFeed } from '@/components/dashboard/ActivityFeed';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { Button } from '@/components/ui/Button';
import { exportRevenueReportCsv } from '@/lib/exportCsv';
import { formatCurrency } from '@/lib/formatters';
import { useAuth } from '@/contexts/AuthContext';
import {
  apiRequest,
  BackendCustomer,
  BackendDashboardOverview,
  BackendDashboardPortal,
  BackendHealthScoreResponse,
  BackendInvoice,
  BackendPayment,
  BackendPlan,
  BackendProduct,
  BackendRenewalRiskResponse,
  BackendRenewalSummary,
  BackendSubscription,
} from '@/lib/api';
import {
  mapBackendInvoiceToInvoice,
  mapBackendPaymentToPayment,
  mapBackendSubscriptionToSubscription,
  toNumber,
} from '@/lib/mappers';

export default function DashboardPage() {
  const { currentRole, isAuthenticated, customerProfile } = useAuth();
  const [period, setPeriod] = useState<DatePeriod>('year');
  const [transactionFilter, setTransactionFilter] =
    useState<TransactionStatusFilter>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const statusClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [overview, setOverview] = useState<BackendDashboardOverview | null>(null);
  const [portal, setPortal] = useState<BackendDashboardPortal | null>(null);
  const [customers, setCustomers] = useState<BackendCustomer[]>([]);
  const [products, setProducts] = useState<BackendProduct[]>([]);
  const [plans, setPlans] = useState<BackendPlan[]>([]);
  const [rawSubscriptions, setRawSubscriptions] = useState<BackendSubscription[]>([]);
  const [rawInvoices, setRawInvoices] = useState<BackendInvoice[]>([]);
  const [rawPayments, setRawPayments] = useState<BackendPayment[]>([]);
  const [renewals, setRenewals] = useState<BackendRenewalSummary[]>([]);
  const [renewalRisk, setRenewalRisk] = useState<BackendRenewalRiskResponse | null>(null);
  const [healthScores, setHealthScores] = useState<BackendHealthScoreResponse | null>(null);

  useEffect(() => {
    return () => {
      if (statusClearTimerRef.current) clearTimeout(statusClearTimerRef.current);
    };
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!isAuthenticated) return;
    setIsLoading(true);
    setErrorMessage(null);

    try {
      if (currentRole === 'CUSTOMER') {
        const [portalData, subsData, invData, payData, planData, prodData] =
          await Promise.all([
            apiRequest<BackendDashboardPortal>('/dashboard/portal'),
            apiRequest<BackendSubscription[]>('/subscriptions'),
            apiRequest<BackendInvoice[]>('/invoices'),
            apiRequest<BackendPayment[]>('/payments'),
            apiRequest<BackendPlan[]>('/plans'),
            apiRequest<BackendProduct[]>('/products'),
          ]);
        setPortal(portalData);
        setRawSubscriptions(subsData);
        setRawInvoices(invData);
        setRawPayments(payData);
        setPlans(planData);
        setProducts(prodData);
        if (portalData.customer) {
          setCustomers([
            {
              id: portalData.customer.id,
              company_name: portalData.customer.company_name,
              contact_name: portalData.customer.contact_name,
              email: portalData.customer.email,
              billing_address: 'Self-Service Account',
              is_active: true,
              created_at: new Date().toISOString(),
            },
          ]);
        }
      } else {
        const [
          overviewData,
          custData,
          prodData,
          planData,
          subsData,
          invData,
          payData,
          renewData,
          riskData,
          healthData,
        ] = await Promise.all([
          apiRequest<BackendDashboardOverview>(`/dashboard/overview?period=${period}`),
          apiRequest<BackendCustomer[]>('/customers'),
          apiRequest<BackendProduct[]>('/products'),
          apiRequest<BackendPlan[]>('/plans'),
          apiRequest<BackendSubscription[]>('/subscriptions'),
          apiRequest<BackendInvoice[]>('/invoices'),
          apiRequest<BackendPayment[]>('/payments'),
          apiRequest<BackendRenewalSummary[]>('/renewals/upcoming?horizon_days=90'),
          apiRequest<BackendRenewalRiskResponse>('/intelligence/renewal-risk'),
          apiRequest<BackendHealthScoreResponse>('/intelligence/health-score'),
        ]);
        setOverview(overviewData);
        setCustomers(custData);
        setProducts(prodData);
        setPlans(planData);
        setRawSubscriptions(subsData);
        setRawInvoices(invData);
        setRawPayments(payData);
        setRenewals(renewData);
        setRenewalRisk(riskData);
        setHealthScores(healthData);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to load dashboard telemetry from backend API.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, currentRole, period]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers]
  );
  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );
  const planMap = useMemo(() => new Map(plans.map((p) => [p.id, p])), [plans]);
  const subMap = useMemo(
    () => new Map(rawSubscriptions.map((s) => [s.id, s])),
    [rawSubscriptions]
  );

  const mappedSubscriptions = useMemo(
    () =>
      rawSubscriptions.map((sub) =>
        mapBackendSubscriptionToSubscription(sub, customerMap, planMap, productMap)
      ),
    [rawSubscriptions, customerMap, planMap, productMap]
  );

  const mappedInvoices = useMemo(
    () =>
      rawInvoices.map((inv) =>
        mapBackendInvoiceToInvoice(inv, customerMap, productMap, subMap)
      ),
    [rawInvoices, customerMap, productMap, subMap]
  );

  const invoiceMap = useMemo(
    () => new Map(mappedInvoices.map((i) => [i.id, i])),
    [mappedInvoices]
  );

  const mappedPayments = useMemo(
    () => rawPayments.map((pay) => mapBackendPaymentToPayment(pay, invoiceMap)),
    [rawPayments, invoiceMap]
  );

  const focusTransactionsWithFilter = (filter: TransactionStatusFilter) => {
    setTransactionFilter(filter);
    if (typeof document !== 'undefined') {
      const target = document.getElementById('recent-transactions');
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleExportReport = () => {
    setIsExporting(true);
    setExportStatus(null);
    if (statusClearTimerRef.current) clearTimeout(statusClearTimerRef.current);

    const count = exportRevenueReportCsv({
      subscriptions: mappedSubscriptions,
      invoices: mappedInvoices,
      payments: mappedPayments,
      period,
    });
    setIsExporting(false);
    setExportStatus(`Exported ${count} rows (${period})`);
    statusClearTimerRef.current = setTimeout(() => {
      setExportStatus(null);
    }, 4000);
  };

  const handleQueueReminder = async (subscriptionId: string) => {
    await apiRequest(`/renewals/${subscriptionId}/generate-reminders`, {
      method: 'POST',
    });
    await loadDashboard();
  };

  if (currentRole === 'CUSTOMER') {
    return (
      <DashboardShell>
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-blush">
            <div>
              <h1 className="text-2xl font-extrabold text-espresso tracking-tight">
                {portal?.customer?.company_name || customerProfile?.company_name || 'Customer Portal'}
              </h1>
              <p className="text-xs text-stone-grey mt-1">
                Self-service view of your active subscriptions, invoices, and payment history.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link href="/subscriptions">
                <Button variant="outline" size="sm" className="gap-1.5">
                  <Repeat className="w-3.5 h-3.5" /> Subscriptions
                </Button>
              </Link>
              <Link href="/payments">
                <Button variant="primary" size="sm" className="gap-1.5">
                  <CreditCard className="w-3.5 h-3.5" /> Pay Open Invoice
                </Button>
              </Link>
            </div>
          </div>

          {errorMessage && (
            <FeedbackBanner
              variant="error"
              title="Unable to load customer portal"
              message={errorMessage}
              onRetry={loadDashboard}
            />
          )}

          {isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-28 rounded-xl bg-ivory-dark animate-pulse border border-blush" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard
                title="Active Subscriptions"
                value={String(portal?.active_subscriptions ?? 0)}
                change="Live"
                isPositive={true}
                comparisonText="Currently active contracts"
                icon={Repeat}
                accentColor="burgundy"
              />
              <MetricCard
                title="Open Invoices"
                value={String(portal?.open_invoices ?? 0)}
                badgeLabel={portal?.open_invoices ? 'DUE' : 'CLEAR'}
                isPositive={(portal?.open_invoices ?? 0) === 0}
                comparisonText="Awaiting settlement"
                icon={Receipt}
                accentColor="crimson"
              />
              <MetricCard
                title="Outstanding Balance"
                value={formatCurrency(portal?.outstanding_balance ?? 0)}
                isPositive={(portal?.outstanding_balance ?? 0) === 0}
                comparisonText="Remaining amount due"
                icon={Clock}
                accentColor="espresso"
              />
              <MetricCard
                title="Total Paid"
                value={formatCurrency(portal?.total_paid ?? 0)}
                isPositive={true}
                comparisonText="Settled to date"
                icon={DollarSign}
                accentColor="stone"
              />
            </div>
          )}

          <RecentTransactions
            invoices={mappedInvoices}
            statusFilter={transactionFilter}
            onStatusFilterChange={setTransactionFilter}
          />
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell>
      <div className="space-y-6 md:space-y-8 animate-in fade-in duration-300">
        <PageHeader
          title="Business Overview"
          description="Monitor your subscription portfolio, recurring cash flow, and automated billing engine."
          currentPeriod={period}
          onPeriodChange={setPeriod}
          onExportReport={handleExportReport}
          isExporting={isExporting}
          exportStatus={exportStatus}
        />

        {errorMessage && (
          <FeedbackBanner
            variant="error"
            title="Dashboard API Error"
            message={errorMessage}
            onRetry={loadDashboard}
          />
        )}

        {isLoading && !overview ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-32 rounded-xl bg-ivory-dark animate-pulse border border-blush" />
              ))}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="h-80 rounded-xl bg-ivory-dark animate-pulse border border-blush" />
              <div className="h-80 rounded-xl bg-ivory-dark animate-pulse border border-blush" />
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5">
              <MetricCard
                title="Total Revenue"
                value={formatCurrency(toNumber(overview?.total_revenue))}
                change={`MRR ${formatCurrency(toNumber(overview?.mrr))}`}
                isPositive={true}
                comparisonText={`Invoiced ${formatCurrency(toNumber(overview?.invoiced_revenue))}`}
                icon={DollarSign}
                accentColor="crimson"
                onClick={() => focusTransactionsWithFilter('PAID')}
              />
              <MetricCard
                title="Active Subscriptions"
                value={String(overview?.active_subscriptions ?? 0)}
                change={`${overview?.total_subscriptions ?? 0} total`}
                isPositive={true}
                comparisonText={`${overview?.paused_subscriptions ?? 0} paused · ${overview?.total_customers ?? 0} accounts`}
                icon={Repeat}
                accentColor="burgundy"
                onClick={() => focusTransactionsWithFilter('ALL')}
              />
              <MetricCard
                title="Outstanding Amount"
                value={formatCurrency(toNumber(overview?.outstanding_amount))}
                change={`${overview?.confirmed_invoices_count ?? 0} open`}
                isPositive={toNumber(overview?.outstanding_amount) === 0}
                comparisonText={`${overview?.paid_invoices_count ?? 0} settled invoices`}
                icon={Clock}
                accentColor="espresso"
                onClick={() => focusTransactionsWithFilter('CONFIRMED')}
              />
              <MetricCard
                title="Overdue Invoices"
                value={String(overview?.overdue_invoices_count ?? 0)}
                badgeLabel={(overview?.overdue_invoices_count ?? 0) > 0 ? 'ALERT' : 'CLEAR'}
                isPositive={(overview?.overdue_invoices_count ?? 0) === 0}
                comparisonText={`${formatCurrency(toNumber(overview?.overdue_invoices_amount))} past due`}
                icon={AlertTriangle}
                accentColor="stone"
                onClick={() => focusTransactionsWithFilter('CONFIRMED')}
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <RevenueChart
                period={period}
                data={(overview?.revenue_series ?? []).map((pt) => ({
                  label: pt.label,
                  mrr: toNumber(pt.mrr),
                  collected: toNumber(pt.collected),
                }))}
              />
              <SubscriptionChart
                period={period}
                data={(overview?.subscription_series ?? []).map((pt) => ({
                  label: pt.label,
                  active: pt.active,
                  newSubs: pt.new_subs,
                  churned: pt.churned,
                }))}
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <RevenueBreakdown
                period={period}
                data={(overview?.product_breakdown ?? []).map((pb) => ({
                  id: pb.product_id,
                  name: pb.name,
                  productType: pb.product_type,
                  amount: toNumber(pb.amount),
                  sharePercent: pb.share_percent,
                }))}
              />
              <UpcomingRenewals
                renewals={renewals}
                onSendReminder={(subId) => handleQueueReminder(subId)}
              />
            </div>

            <RecentTransactions
              invoices={mappedInvoices}
              statusFilter={transactionFilter}
              onStatusFilterChange={setTransactionFilter}
            />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <RenewalRiskOverview
                items={renewalRisk?.items ?? []}
                onTriggerAction={(subId) => handleQueueReminder(subId)}
              />
              <SubscriptionHealthSummary
                items={healthScores?.items ?? []}
                averageScore={healthScores?.average_score}
              />
            </div>

            <ActivityFeed activities={overview?.recent_activity ?? []} />
          </>
        )}

        <div className="flex justify-end">
          <Button variant="ghost" size="sm" onClick={loadDashboard} className="gap-1.5 text-stone-grey">
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Telemetry
          </Button>
        </div>
      </div>
    </DashboardShell>
  );
}
