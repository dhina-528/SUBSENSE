'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { DatePeriod } from '@/components/dashboard/PageHeader';
import { RevenueChart } from '@/components/dashboard/RevenueChart';
import { SubscriptionChart } from '@/components/dashboard/SubscriptionChart';
import { RevenueBreakdown } from '@/components/dashboard/RevenueBreakdown';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { Button } from '@/components/ui/Button';
import { formatCurrency } from '@/lib/formatters';
import { apiRequest, BackendAnalyticsResponse } from '@/lib/api';
import { toNumber } from '@/lib/mappers';

const PERIODS: Array<{ value: DatePeriod; label: string }> = [
  { value: '30d', label: '30 Days' },
  { value: 'quarter', label: 'Quarter' },
  { value: 'year', label: 'Year' },
  { value: 'all', label: 'All Time' },
];

export default function AnalyticsPage() {
  const [period, setPeriod] = useState<DatePeriod>('year');
  const [analytics, setAnalytics] = useState<BackendAnalyticsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiRequest<BackendAnalyticsResponse>(
        `/dashboard/analytics?period=${period}`
      );
      setAnalytics(data);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to load revenue analytics.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [period]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  return (
    <DashboardShell allowedRoles={['ADMIN', 'STAFF']}>
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-blush">
          <div>
            <h1 className="text-2xl font-extrabold text-espresso tracking-tight">
              Revenue &amp; Portfolio Analytics
            </h1>
            <p className="text-xs text-stone-grey mt-1">
              Annual Recurring Revenue (ARR), Monthly Recurring Revenue (MRR), ARPA, LTV, and cash collection efficiency.
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-blush text-xs">
              {PERIODS.map((p) => (
                <button
                  key={p.value}
                  onClick={() => setPeriod(p.value)}
                  className={`px-2.5 py-1 rounded font-semibold cursor-pointer transition-colors ${
                    period === p.value
                      ? 'bg-crimson text-white'
                      : 'text-stone-grey hover:text-espresso'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="text-right">
              <span className="text-xs font-bold text-stone-grey block">Run Rate</span>
              <span className="text-base font-black text-crimson font-mono">
                {formatCurrency(toNumber(analytics?.arr))} ARR
              </span>
            </div>
          </div>
        </div>

        {errorMessage && (
          <FeedbackBanner
            variant="error"
            title="Analytics API Error"
            message={errorMessage}
            onRetry={loadAnalytics}
          />
        )}

        {isLoading && !analytics ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-28 rounded-xl bg-ivory-dark animate-pulse border border-blush" />
            ))}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
              <div className="editorial-card rounded-xl p-4">
                <p className="text-xs font-semibold text-stone-grey uppercase">
                  Average Revenue Per Account (ARPA)
                </p>
                <p className="text-2xl font-black text-espresso mt-1 font-mono">
                  {formatCurrency(toNumber(analytics?.arpa))}
                </p>
                <span className="text-[11px] text-emerald-800 font-bold mt-2 inline-block">
                  {analytics?.active_customers ?? 0} active customers · {formatCurrency(toNumber(analytics?.mrr))} MRR
                </span>
              </div>

              <div className="editorial-card rounded-xl p-4">
                <p className="text-xs font-semibold text-stone-grey uppercase">
                  Customer Lifetime Value (LTV)
                </p>
                <p className="text-2xl font-black text-espresso mt-1 font-mono">
                  {formatCurrency(toNumber(analytics?.ltv_estimate))}
                </p>
                <span className="text-[11px] text-stone-grey-dark font-semibold mt-2 inline-block">
                  Across {analytics?.active_subscriptions ?? 0} active subscriptions
                </span>
              </div>

              <div className="editorial-card rounded-xl p-4">
                <p className="text-xs font-semibold text-stone-grey uppercase">
                  Collection Efficiency Rate
                </p>
                <p className="text-2xl font-black text-espresso mt-1 font-mono">
                  {(analytics?.collection_rate_percent ?? 0).toFixed(1)}%
                </p>
                <span className="text-[11px] text-emerald-800 font-bold mt-2 inline-block">
                  Collected vs invoiced ratio ({period})
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <RevenueChart
                period={period}
                data={(analytics?.revenue_series ?? []).map((pt) => ({
                  label: pt.label,
                  mrr: toNumber(pt.mrr),
                  collected: toNumber(pt.collected),
                }))}
              />
              <SubscriptionChart
                period={period}
                data={(analytics?.subscription_series ?? []).map((pt) => ({
                  label: pt.label,
                  active: pt.active,
                  newSubs: pt.new_subs,
                  churned: pt.churned,
                }))}
              />
            </div>

            <RevenueBreakdown
              period={period}
              data={(analytics?.product_breakdown ?? []).map((pb) => ({
                id: pb.product_id,
                name: pb.name,
                productType: pb.product_type,
                amount: toNumber(pb.amount),
                sharePercent: pb.share_percent,
              }))}
            />
          </>
        )}

        <div className="flex justify-end">
          <Button variant="ghost" size="sm" onClick={loadAnalytics} className="gap-1.5 text-stone-grey">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh Analytics
          </Button>
        </div>
      </div>
    </DashboardShell>
  );
}
