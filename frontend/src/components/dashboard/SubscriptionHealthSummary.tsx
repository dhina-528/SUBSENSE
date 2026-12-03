'use client';

import React from 'react';
import { Activity, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { formatCurrency } from '@/lib/formatters';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { BackendHealthScoreItem } from '@/lib/api';

interface SubscriptionHealthSummaryProps {
  items?: BackendHealthScoreItem[];
  averageScore?: number;
}

export function SubscriptionHealthSummary({
  items = [],
  averageScore,
}: SubscriptionHealthSummaryProps) {
  const averageHealth =
    typeof averageScore === 'number'
      ? Math.round(averageScore)
      : items.length > 0
      ? Math.round(
          items.reduce((sum, item) => sum + item.health_score, 0) / items.length
        )
      : 0;

  const getTrendIcon = (trend: string) => {
    switch (trend) {
      case 'INCREASING':
        return <TrendingUp className="w-3 h-3 text-emerald-600 mr-1" />;
      case 'DECREASING':
        return <TrendingDown className="w-3 h-3 text-crimson mr-1" />;
      default:
        return <Minus className="w-3 h-3 text-stone-grey mr-1" />;
    }
  };

  return (
    <div className="editorial-card rounded-xl p-5">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-blush/60 mb-4">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-burgundy/10 text-burgundy">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-espresso uppercase tracking-wider">
              Subscription Health Scoreboard
            </h3>
            <p className="text-[11px] text-stone-grey">
              Multivariable account health, payment reliability &amp; contract status
            </p>
          </div>
        </div>
        <span className="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full shrink-0">
          {averageHealth}% Avg Health
        </span>
      </div>

      {items.length === 0 ? (
        <div className="py-10 text-center text-xs text-stone-grey">
          No subscription health telemetry available.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {items.map((item) => (
            <div
              key={item.subscription_id}
              className="p-3.5 rounded-lg bg-ivory/60 border border-blush hover:bg-white transition-all space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <p className="font-bold text-xs text-espresso truncate">{item.customer_name}</p>
                  <p className="text-[10.5px] text-stone-grey font-mono">
                    {item.subscription_number} · {formatCurrency(Number(item.mrr))} MRR
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-[10px] text-stone-grey uppercase font-bold">Health</span>
                  <p className="text-base font-black text-espresso font-mono">
                    {item.health_score}
                    <span className="text-[10px] text-stone-grey font-normal">/100</span>
                  </p>
                </div>
              </div>

              <div className="h-2 rounded-full bg-ivory-dark overflow-hidden border border-blush">
                <div
                  className={`h-full rounded-full ${
                    item.health_score >= 80
                      ? 'bg-emerald-600'
                      : item.health_score >= 60
                      ? 'bg-amber-500'
                      : 'bg-crimson'
                  }`}
                  style={{ width: `${item.health_score}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-xs pt-1 border-t border-blush/60">
                <div className="flex items-center text-[10.5px] font-semibold text-stone-grey">
                  {getTrendIcon(item.trend)}
                  <span>{item.trend}</span>
                </div>
                <StatusBadge status={item.health_category} size="sm" />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
