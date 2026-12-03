'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Activity, RefreshCw } from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { formatCurrency } from '@/lib/formatters';
import { apiRequest, BackendHealthScoreResponse } from '@/lib/api';
import { toNumber } from '@/lib/mappers';

export default function HealthScorePage() {
  const [data, setData] = useState<BackendHealthScoreResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiRequest<BackendHealthScoreResponse>('/intelligence/health-score');
      setData(res);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to load subscription health scores.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  const items = data?.items ?? [];

  return (
    <DashboardShell allowedRoles={['ADMIN', 'STAFF']}>
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-blush">
          <div>
            <h1 className="text-2xl font-extrabold text-espresso tracking-tight">
              Subscription Health Scoreboard
            </h1>
            <p className="text-xs text-stone-grey mt-1">
              Transparent deterministic scoring combining lifecycle status, invoice collection ratio, and remaining term.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={loadHealth} className="gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh Scores
          </Button>
        </div>

        {errorMessage && (
          <FeedbackBanner
            variant="error"
            title="Health Telemetry Error"
            message={errorMessage}
            onDismiss={() => setErrorMessage(null)}
            onRetry={loadHealth}
          />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="editorial-card rounded-xl p-4">
            <span className="text-[10.5px] font-bold uppercase text-stone-grey">Portfolio Avg Score</span>
            <p className="text-2xl font-black text-espresso font-mono mt-1">
              {Math.round(data?.average_score ?? 0)} / 100
            </p>
          </div>
          <div className="editorial-card rounded-xl p-4">
            <span className="text-[10.5px] font-bold uppercase text-stone-grey">Evaluated Contracts</span>
            <p className="text-2xl font-black text-espresso font-mono mt-1">{items.length}</p>
          </div>
          <div className="editorial-card rounded-xl p-4">
            <span className="text-[10.5px] font-bold uppercase text-stone-grey">At-Risk Accounts</span>
            <p className="text-2xl font-black text-crimson font-mono mt-1">
              {items.filter((i) => i.health_category === 'AT_RISK').length}
            </p>
          </div>
        </div>

        {isLoading ? (
          <div className="py-12 text-center text-xs text-stone-grey">Calculating health telemetry...</div>
        ) : items.length === 0 ? (
          <div className="editorial-card rounded-xl py-12 text-center space-y-2">
            <Activity className="w-8 h-8 text-stone-grey mx-auto opacity-60" />
            <p className="text-sm font-bold text-espresso">No active contracts to score</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {items.map((item) => (
              <div key={item.subscription_id} className="editorial-card rounded-xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-sm text-espresso">{item.customer_name}</h3>
                    <p className="text-[11px] font-mono text-stone-grey">
                      {item.subscription_number} · {formatCurrency(toNumber(item.mrr))} MRR · {item.status}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-lg font-black font-mono text-espresso">
                      {item.health_score}
                    </span>
                    <StatusBadge status={item.health_category} size="sm" />
                  </div>
                </div>

                <div className="h-2.5 rounded-full bg-ivory-dark overflow-hidden border border-blush">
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

                <p className="text-xs text-stone-grey-dark">{item.explanation}</p>

                {Object.keys(item.score_components || {}).length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-blush/60 text-[10.5px] font-mono">
                    {Object.entries(item.score_components).map(([key, val]) => (
                      <span key={key} className="px-2 py-0.5 rounded bg-ivory border border-blush">
                        {key}: <strong>{val}</strong>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
