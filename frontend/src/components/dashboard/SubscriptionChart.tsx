'use client';

import React, { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { DatePeriod } from './PageHeader';

export interface SubscriptionSeriesPoint {
  label: string;
  active: number;
  newSubs: number;
  churned: number;
}

interface SubscriptionChartProps {
  period: DatePeriod;
  data?: SubscriptionSeriesPoint[];
}

export function SubscriptionChart({ period, data }: SubscriptionChartProps) {
  void period;
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const chartData = data ?? [];
  const firstActive = chartData[0]?.active ?? 0;
  const lastActive = chartData[chartData.length - 1]?.active ?? 0;
  const netGrowthPercent =
    firstActive > 0 ? (((lastActive - firstActive) / firstActive) * 100).toFixed(1) : '0.0';
  const netGrowthPositive = lastActive >= firstActive;

  interface CustomTooltipProps {
    active?: boolean;
    payload?: Array<{
      name: string;
      value: number;
      color: string;
    }>;
    label?: string;
  }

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
                {entry.value}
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
      <div className="flex items-center justify-between mb-5 pb-3 border-b border-blush/60">
        <div>
          <h3 className="text-sm font-bold text-espresso uppercase tracking-wider">
            Subscription Growth Dynamics
          </h3>
          <p className="text-[11px] text-stone-grey mt-0.5">
            Active portfolio progression vs. new activations and churn
          </p>
        </div>
        <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 shrink-0">
          {netGrowthPositive ? '+' : ''}
          {netGrowthPercent}% Net Growth
        </span>
      </div>

      <div className="w-full h-72">
        {chartData.length === 0 ? (
          <div className="w-full h-full rounded-lg bg-ivory/60 border border-blush flex items-center justify-center text-xs text-stone-grey">
            No subscription growth data available for this period.
          </div>
        ) : isMounted ? (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
            >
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
              />
              <Tooltip content={<CustomTooltip />} />
              <Legend
                verticalAlign="top"
                align="right"
                iconType="circle"
                wrapperStyle={{ paddingBottom: '12px', fontSize: '11px' }}
              />
              <Bar
                dataKey="active"
                name="Active Subscriptions"
                fill="#541415"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                dataKey="newSubs"
                name="New Activations"
                fill="#D93645"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                dataKey="churned"
                name="Paused / Churned"
                fill="#9D9695"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="w-full h-full rounded-lg bg-ivory/60 animate-pulse" />
        )}
      </div>
    </div>
  );
}
