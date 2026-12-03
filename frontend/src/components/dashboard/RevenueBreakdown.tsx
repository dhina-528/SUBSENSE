'use client';

import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { formatCurrency } from '@/lib/formatters';
import { DatePeriod } from './PageHeader';

export interface ProductBreakdownPoint {
  id: string;
  name: string;
  productType: string;
  amount: number;
  sharePercent: number;
}

interface RevenueBreakdownProps {
  period?: DatePeriod;
  data?: ProductBreakdownPoint[];
}

const DOT_COLORS = ['bg-crimson', 'bg-burgundy', 'bg-espresso', 'bg-stone-grey'];
const BAR_GRADIENTS = [
  'from-crimson to-burgundy',
  'from-burgundy to-espresso',
  'from-espresso to-stone-grey-dark',
  'from-stone-grey to-espresso',
];

export function RevenueBreakdown({ period = 'year', data }: RevenueBreakdownProps) {
  void period;
  const breakdownItems = data ?? [];
  const totalRecognized = breakdownItems.reduce((acc, curr) => acc + curr.amount, 0);

  return (
    <div className="editorial-card rounded-xl p-5">
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-blush/60 mb-5">
        <div>
          <h3 className="text-sm font-bold text-espresso uppercase tracking-wider">
            Revenue by Product &amp; Variant
          </h3>
          <p className="text-[11px] text-stone-grey mt-0.5">
            Contribution across software editions, connectors, and service tiers
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-xs font-bold text-stone-grey uppercase tracking-wider">Total Recognized</p>
          <p className="text-sm font-extrabold text-espresso font-mono">
            {formatCurrency(totalRecognized)}
          </p>
        </div>
      </div>

      {breakdownItems.length === 0 ? (
        <div className="py-10 text-center text-xs text-stone-grey">
          No product revenue breakdown available for this period.
        </div>
      ) : (
        <>
          {/* Progress Multi-Bar */}
          <div className="h-3 rounded-full bg-ivory overflow-hidden flex gap-0.5 border border-blush mb-5">
            {breakdownItems.map((item, idx) => (
              <div
                key={item.id}
                className={`h-full bg-gradient-to-r ${BAR_GRADIENTS[idx % BAR_GRADIENTS.length]}`}
                style={{ width: `${Math.max(4, item.sharePercent)}%` }}
                title={`${item.name}: ${item.sharePercent}%`}
              />
            ))}
          </div>

          {/* Itemized List */}
          <div className="space-y-3.5">
            {breakdownItems.map((item, idx) => (
              <div
                key={item.id}
                className="flex items-center justify-between p-3 rounded-lg bg-ivory/60 border border-blush/60 hover:bg-white hover:border-blush transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${DOT_COLORS[idx % DOT_COLORS.length]}`} />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-espresso truncate">
                      {item.name}
                    </p>
                    <p className="text-[10px] text-stone-grey font-mono mt-0.5">
                      {item.productType} · {item.sharePercent.toFixed(1)}% portfolio share
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0 pl-3">
                  <p className="text-xs font-extrabold text-espresso font-mono">
                    {formatCurrency(item.amount)}
                  </p>
                  <span className="inline-flex items-center text-[10px] font-bold text-emerald-800">
                    <ArrowUpRight className="w-2.5 h-2.5 mr-0.5" />
                    Active Line
                  </span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
