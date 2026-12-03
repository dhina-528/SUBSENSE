'use client';

import React, { useEffect, useState } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { formatCurrency } from '@/lib/formatters';
import { DatePeriod } from './PageHeader';

export interface RevenueSeriesPoint {
  label: string;
  mrr: number;
  collected: number;
}

interface RevenueChartProps {
  period: DatePeriod;
  data?: RevenueSeriesPoint[];
}

export function RevenueChart({ period, data }: RevenueChartProps) {
  const [metricView, setMetricView] = useState<'both' | 'mrr' | 'collected'>('both');
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const chartData = data ?? [];
  void period;
  const totalMrr = chartData.reduce((sum, point) => sum + point.mrr, 0);
  const totalCollected = chartData.reduce((sum, point) => sum + point.collected, 0);

  interface CustomTooltipProps {
    active?: boolean;
    payload?: Array<{
      name: string;
      value: number;
      color: string;
    }>;
    label?: string;
  }

  // Custom Dark Espresso tooltip
  const CustomTooltip = ({ active, payload, label }: CustomTooltipProps) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-espresso text-ivory p-3 rounded-lg shadow-xl border border-blush/20 text-xs font-sans">
          <p className="font-bold text-white mb-1.5 border-b border-white/10 pb-1">
            {label}
          </p>
          {payload.map((entry, index: number) => (
            <div key={`item-${index}`} className="flex items-center justify-between gap-4 py-0.5">
              <span className="flex items-center gap-1.5 text-stone-grey">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: entry.color }}
                />
                {entry.name}:
              </span>
              <span className="font-bold text-white font-mono">
                {formatCurrency(entry.value)}
              </span>
            </div>
          ))}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="editorial-card rounded-xl p-5">
      {/* Header and Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 pb-3 border-b border-blush/60">
        <div>
          <h3 className="text-sm font-bold text-espresso uppercase tracking-wider">
            Monthly Revenue &amp; Collections
          </h3>
          <p className="text-[11px] text-stone-grey mt-0.5">
            Recognized MRR: <strong className="text-espresso font-mono">{formatCurrency(totalMrr)}</strong> · Collected:{' '}
            <strong className="text-espresso font-mono">{formatCurrency(totalCollected)}</strong>
          </p>
        </div>

        {/* View Toggle */}
        <div className="flex items-center flex-wrap gap-1 p-0.5 rounded-lg bg-ivory border border-blush text-[11px] font-semibold">
          <button
            onClick={() => setMetricView('both')}
            className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${metricView === 'both'
                ? 'bg-white text-espresso shadow-xs font-bold'
                : 'text-stone-grey hover:text-espresso'
              }`}
          >
            Combined
          </button>
          <button
            onClick={() => setMetricView('mrr')}
            className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${metricView === 'mrr'
                ? 'bg-crimson text-white shadow-xs font-bold'
                : 'text-stone-grey hover:text-espresso'
              }`}
          >
            MRR Only
          </button>
          <button
            onClick={() => setMetricView('collected')}
            className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${metricView === 'collected'
                ? 'bg-burgundy text-white shadow-xs font-bold'
                : 'text-stone-grey hover:text-espresso'
              }`}
          >
            Collections
          </button>
        </div>
      </div>

      {/* Chart Canvas */}
      <div className="w-full h-72">
        {chartData.length === 0 ? (
          <div className="w-full h-full rounded-lg bg-ivory/60 border border-blush flex items-center justify-center text-xs text-stone-grey">
            No revenue series data available for this period.
          </div>
        ) : isMounted ? (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={chartData}
              margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
            >
              <defs>
                {/* Crimson Gradient */}
                <linearGradient id="crimsonGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#D93645" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#D93645" stopOpacity={0.0} />
                </linearGradient>

                {/* Burgundy Gradient */}
                <linearGradient id="burgundyGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#541415" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#541415" stopOpacity={0.0} />
                </linearGradient>
              </defs>

              <CartesianGrid strokeDasharray="3 3" stroke="#E8DAD5" vertical={false} />

              <XAxis
                dataKey="label"
                stroke="#9D9695"
                fontSize={11}
                tickLine={false}
                axisLine={{ stroke: '#E8DAD5' }}
              />
              <YAxis
                stroke="#9D9695"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => `$${v}`}
              />

              <Tooltip content={<CustomTooltip />} />

              <Legend
                verticalAlign="top"
                align="right"
                iconType="circle"
                wrapperStyle={{ paddingBottom: '12px', fontSize: '11px' }}
              />

              {(metricView === 'both' || metricView === 'mrr') && (
                <Area
                  type="monotone"
                  dataKey="mrr"
                  name="Monthly Recurring Revenue"
                  stroke="#D93645"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#crimsonGradient)"
                />
              )}

              {(metricView === 'both' || metricView === 'collected') && (
                <Area
                  type="monotone"
                  dataKey="collected"
                  name="Cash Collected"
                  stroke="#541415"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#burgundyGradient)"
                />
              )}
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="w-full h-full rounded-lg bg-ivory/60 animate-pulse" />
        )}
      </div>
    </div>
  );
}
