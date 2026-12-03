'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  DollarSign,
  Repeat,
  Clock,
  AlertTriangle,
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
import { exportRevenueReportCsv } from '@/lib/exportCsv';
import {
  mockDashboardKpis,
  mockSubscriptions,
  mockInvoices,
  mockPayments,
} from '@/data';

export default function DashboardPage() {
  const [period, setPeriod] = useState<DatePeriod>('year');
  const [transactionFilter, setTransactionFilter] =
    useState<TransactionStatusFilter>('ALL');
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const exportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (exportTimerRef.current) {
        clearTimeout(exportTimerRef.current);
      }
      if (statusClearTimerRef.current) {
        clearTimeout(statusClearTimerRef.current);
      }
    };
  }, []);

  const currentKpi = mockDashboardKpis[period] ?? mockDashboardKpis.year;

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
    if (exportTimerRef.current) {
      clearTimeout(exportTimerRef.current);
    }
    if (statusClearTimerRef.current) {
      clearTimeout(statusClearTimerRef.current);
    }
    exportTimerRef.current = setTimeout(() => {
      const count = exportRevenueReportCsv({
        subscriptions: mockSubscriptions,
        invoices: mockInvoices,
        payments: mockPayments,
        period,
      });
      setIsExporting(false);
      setExportStatus(`Exported ${count} rows (${period})`);
      statusClearTimerRef.current = setTimeout(() => {
        setExportStatus(null);
      }, 4000);
    }, 350);
  };

  return (
    <DashboardShell>
      <div className="space-y-6 md:space-y-8 animate-in fade-in duration-300">
        {/* Page Header */}
        <PageHeader
          title="Business Overview"
          description="Monitor your subscription portfolio, recurring cash flow, and automated billing engine."
          currentPeriod={period}
          onPeriodChange={setPeriod}
          onExportReport={handleExportReport}
          isExporting={isExporting}
          exportStatus={exportStatus}
        />

        {/* 4 Core KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5">
          <MetricCard
            title="Total Revenue"
            value={currentKpi.revenue}
            change={currentKpi.revenueChange}
            isPositive={true}
            comparisonText={currentKpi.revenueComparison}
            icon={DollarSign}
            accentColor="crimson"
            onClick={() => focusTransactionsWithFilter('PAID')}
          />
          <MetricCard
            title="Active Subscriptions"
            value={currentKpi.activeSubs}
            change={currentKpi.subsChange}
            isPositive={true}
            comparisonText={currentKpi.subsComparison}
            icon={Repeat}
            accentColor="burgundy"
            onClick={() => focusTransactionsWithFilter('ALL')}
          />
          <MetricCard
            title="Outstanding Amount"
            value={currentKpi.outstanding}
            change={currentKpi.outstandingChange}
            isPositive={false}
            comparisonText={currentKpi.outstandingComparison}
            icon={Clock}
            accentColor="espresso"
            onClick={() => focusTransactionsWithFilter('CONFIRMED')}
          />
          <MetricCard
            title="Overdue Invoices"
            value={currentKpi.overdue}
            badgeLabel={currentKpi.overdueBadge}
            isPositive={false}
            comparisonText={currentKpi.overdueComparison}
            icon={AlertTriangle}
            accentColor="stone"
            onClick={() => focusTransactionsWithFilter('DRAFT')}
          />
        </div>

        {/* Primary Visualizations Row: Revenue & Growth Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <RevenueChart period={period} />
          <SubscriptionChart period={period} />
        </div>

        {/* Secondary Row: Revenue Breakdown & Upcoming Renewals */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <RevenueBreakdown period={period} />
          <UpcomingRenewals />
        </div>

        {/* Transactions Ledger Row */}
        <RecentTransactions
          statusFilter={transactionFilter}
          onStatusFilterChange={setTransactionFilter}
        />

        {/* Intelligence & Health Row */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <RenewalRiskOverview />
          <SubscriptionHealthSummary />
        </div>

        {/* Operational Activity Stream */}
        <ActivityFeed />
      </div>
    </DashboardShell>
  );
}
