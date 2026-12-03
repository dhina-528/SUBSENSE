'use client';

import React, { useState } from 'react';
import { ShieldAlert, Check } from 'lucide-react';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { BackendRenewalRiskItem } from '@/lib/api';

interface RenewalRiskOverviewProps {
  items?: BackendRenewalRiskItem[];
  onTriggerAction?: (subscriptionId: string, customerName: string) => Promise<void> | void;
}

export function RenewalRiskOverview({
  items = [],
  onTriggerAction,
}: RenewalRiskOverviewProps) {
  const [triggeredIds, setTriggeredIds] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const highRiskCount = items.filter((r) => r.renewal_risk === 'HIGH').length;

  const handleTriggerAction = async (id: string, customerName: string) => {
    if (triggeredIds.includes(id) || busyId === id) return;
    setBusyId(id);
    try {
      await onTriggerAction?.(id, customerName);
      setTriggeredIds((prev) => [...prev, id]);
      setActionNotice(`Renewal intervention reminder logged for ${customerName}.`);
    } catch (err) {
      setActionNotice(
        err instanceof Error ? err.message : `Failed to trigger action for ${customerName}.`
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="editorial-card rounded-xl p-5">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-blush/60 mb-4">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-crimson/10 text-crimson">
            <ShieldAlert className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-espresso uppercase tracking-wider">
              Renewal Risk Detection
            </h3>
            <p className="text-[11px] text-stone-grey">
              Deterministic churn &amp; payment friction heuristics across active contracts
            </p>
          </div>
        </div>
        <span className="text-xs font-bold text-crimson bg-red-50 border border-crimson/20 px-2 py-0.5 rounded-full shrink-0">
          {highRiskCount} High Risk Flag{highRiskCount === 1 ? '' : 's'}
        </span>
      </div>

      {actionNotice && (
        <div className="mb-3 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800 flex items-center justify-between gap-2">
          <span>{actionNotice}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer text-[10px] underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {items.length === 0 ? (
        <div className="py-10 text-center text-xs text-stone-grey">
          No renewal risk alerts detected across active subscriptions.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((risk) => {
            const isTriggered = triggeredIds.includes(risk.subscription_id);

            return (
              <div
                key={risk.subscription_id}
                className="p-3.5 rounded-lg bg-ivory/60 border border-blush hover:bg-white transition-all space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-xs text-espresso">{risk.customer_name}</p>
                    <p className="text-[10px] text-stone-grey font-mono">
                      {risk.subscription_number} · At Risk: {formatCurrency(Number(risk.estimated_revenue_at_risk))}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-right">
                      <span className="text-[10px] text-stone-grey uppercase font-bold">Score</span>
                      <p className="font-mono font-black text-xs text-crimson">
                        {risk.risk_score}/100
                      </p>
                    </div>
                    <StatusBadge status={risk.renewal_risk} size="sm" />
                  </div>
                </div>

                <div className="p-2.5 rounded bg-white border border-blush/80 text-[11px] space-y-1">
                  <p className="text-stone-grey">
                    <strong className="text-espresso">Primary Signal:</strong>{' '}
                    {risk.contributing_factors[0] || 'Contract review recommended'}
                  </p>
                  <p className="text-crimson font-medium">
                    <strong>Recommended Action:</strong> {risk.recommended_action}
                  </p>
                </div>

                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-[10.5px] text-stone-grey">
                    Due in {risk.days_to_expiry} days ({formatDate(risk.expiry_date)})
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isTriggered || busyId === risk.subscription_id}
                    onClick={() => handleTriggerAction(risk.subscription_id, risk.customer_name)}
                    className="text-xs px-2.5 py-0.5 text-crimson hover:bg-crimson/10 border-crimson/30"
                  >
                    {isTriggered ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600 mr-1" />
                        <span>Action Queued</span>
                      </>
                    ) : (
                      <span>{busyId === risk.subscription_id ? 'Queueing...' : 'Trigger Action'}</span>
                    )}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
