'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ShieldAlert, BellRing, RefreshCw, Check } from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { formatCurrency, formatDate } from '@/lib/formatters';
import {
  apiRequest,
  BackendRenewalRiskItem,
  BackendRenewalRiskResponse,
} from '@/lib/api';
import { toNumber } from '@/lib/mappers';

export default function RenewalRiskPage() {
  const [data, setData] = useState<BackendRenewalRiskResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<string[]>([]);

  const loadRisks = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiRequest<BackendRenewalRiskResponse>('/intelligence/renewal-risk');
      setData(res);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to load renewal risk model.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRisks();
  }, [loadRisks]);

  const handleDispatchNotice = async (item: BackendRenewalRiskItem) => {
    setBusyId(item.subscription_id);
    try {
      await apiRequest(`/renewals/${item.subscription_id}/generate-reminders`, {
        method: 'POST',
      });
      setSentIds((prev) => [...prev, item.subscription_id]);
      setSuccessMessage(`Queued renewal reminders for ${item.customer_name}.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to queue reminders.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRenewNow = async (item: BackendRenewalRiskItem) => {
    setBusyId(item.subscription_id);
    try {
      await apiRequest(`/renewals/${item.subscription_id}/renew`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setSuccessMessage(`Executed renewal for ${item.subscription_number}.`);
      await loadRisks();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to renew subscription.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <DashboardShell allowedRoles={['ADMIN', 'STAFF']}>
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-blush">
          <div>
            <h1 className="text-2xl font-extrabold text-espresso tracking-tight">
              Renewal Risk &amp; Churn Mitigation
            </h1>
            <p className="text-xs text-stone-grey mt-1">
              Deterministic scoring engine tracking days-to-expiry, pause states, and unpaid invoice friction.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={loadRisks} className="gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" /> Recompute Risks
          </Button>
        </div>

        {errorMessage && (
          <FeedbackBanner
            variant="error"
            title="Renewal Risk Error"
            message={errorMessage}
            onDismiss={() => setErrorMessage(null)}
            onRetry={loadRisks}
          />
        )}
        {successMessage && (
          <FeedbackBanner
            variant="success"
            message={successMessage}
            onDismiss={() => setSuccessMessage(null)}
          />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="editorial-card rounded-xl p-4">
            <span className="text-[10.5px] font-bold uppercase text-stone-grey">High-Risk Contracts</span>
            <p className="text-2xl font-black text-crimson font-mono mt-1">
              {data?.high_risk_count ?? 0}
            </p>
          </div>
          <div className="editorial-card rounded-xl p-4">
            <span className="text-[10.5px] font-bold uppercase text-stone-grey">Revenue At Risk</span>
            <p className="text-2xl font-black text-espresso font-mono mt-1">
              {formatCurrency(toNumber(data?.total_at_risk_revenue))}
            </p>
          </div>
          <div className="editorial-card rounded-xl p-4">
            <span className="text-[10.5px] font-bold uppercase text-stone-grey">Scoring Engine</span>
            <p className="text-sm font-mono font-bold text-espresso mt-2">
              {data?.scoring_method || 'deterministic_heuristic'}
            </p>
          </div>
        </div>

        {isLoading ? (
          <div className="py-12 text-center text-xs text-stone-grey">Evaluating subscription portfolio...</div>
        ) : (data?.items ?? []).length === 0 ? (
          <div className="editorial-card rounded-xl py-12 text-center space-y-2">
            <ShieldAlert className="w-8 h-8 text-stone-grey mx-auto opacity-60" />
            <p className="text-sm font-bold text-espresso">No active renewal risk alerts</p>
          </div>
        ) : (
          <div className="space-y-4">
            {(data?.items ?? []).map((item) => {
              const isSent = sentIds.includes(item.subscription_id);
              const busy = busyId === item.subscription_id;
              return (
                <div key={item.subscription_id} className="editorial-card rounded-xl p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-sm text-espresso">{item.customer_name}</h3>
                        <span className="text-xs font-mono text-stone-grey">
                          {item.subscription_number}
                        </span>
                      </div>
                      <p className="text-xs text-stone-grey mt-0.5">
                        Expires {formatDate(item.expiry_date)} ({item.days_to_expiry} days left) · Value{' '}
                        <strong className="font-mono text-espresso">
                          {formatCurrency(toNumber(item.estimated_revenue_at_risk))}
                        </strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-black text-sm text-crimson">
                        Risk {item.risk_score}/100
                      </span>
                      <StatusBadge status={item.renewal_risk} />
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-ivory border border-blush text-xs space-y-1">
                    {item.contributing_factors.length > 0 && (
                      <p className="text-stone-grey-dark">
                        <strong className="text-espresso">Signals:</strong>{' '}
                        {item.contributing_factors.join(' · ')}
                      </p>
                    )}
                    <p className="text-crimson font-semibold">
                      Recommended Action: {item.recommended_action}
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy || isSent}
                      onClick={() => handleDispatchNotice(item)}
                      className="gap-1.5"
                    >
                      {isSent ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <BellRing className="w-3.5 h-3.5" />}
                      {isSent ? 'Reminders Queued' : 'Generate Reminders'}
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={busy}
                      onClick={() => handleRenewNow(item)}
                    >
                      Execute Renewal
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
