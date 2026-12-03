'use client';

import React, { useState } from 'react';
import { ShieldAlert, Check } from 'lucide-react';
import { mockRenewalRisks } from '@/data';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';

export function RenewalRiskOverview() {
  const [triggeredIds, setTriggeredIds] = useState<string[]>([]);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const highRiskCount = mockRenewalRisks.filter((r) => r.riskLevel === 'HIGH').length;

  const handleTriggerAction = (id: string, customerName: string) => {
    if (triggeredIds.includes(id)) return;
    setTriggeredIds((prev) => [...prev, id]);
    setActionNotice(`Mitigation playbook queued for ${customerName}.`);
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
              AI predictive model flagging early churn signals &amp; billing friction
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

      {mockRenewalRisks.length === 0 ? (
        <div className="py-10 text-center text-xs text-stone-grey">
          No renewal risk alerts detected across active subscriptions.
        </div>
      ) : (
        <div className="space-y-3">
          {mockRenewalRisks.map((risk) => {
            const isTriggered = triggeredIds.includes(risk.id);

            return (
              <div
                key={risk.id}
                className="p-3.5 rounded-lg bg-ivory/60 border border-blush hover:bg-white transition-all space-y-2.5"
              >
                {/* Top row */}
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-xs text-espresso">{risk.customerName}</p>
                    <p className="text-[10px] text-stone-grey font-mono">
                      {risk.subscriptionNumber} · Contract: {formatCurrency(risk.contractValue)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-right">
                      <span className="text-[10px] text-stone-grey uppercase font-bold">Score</span>
                      <p className="font-mono font-black text-xs text-crimson">
                        {risk.riskScore}/100
                      </p>
                    </div>
                    <StatusBadge status={risk.riskLevel} size="sm" />
                  </div>
                </div>

                {/* Risk factor and action */}
                <div className="p-2.5 rounded bg-white border border-blush/80 text-[11px] space-y-1">
                  <p className="text-stone-grey">
                    <strong className="text-espresso">Primary Signal:</strong> {risk.primaryRiskFactor}
                  </p>
                  <p className="text-crimson font-medium">
                    <strong>Recommended Action:</strong> {risk.recommendedAction}
                  </p>
                </div>

                {/* Action footer */}
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-[10.5px] text-stone-grey">
                    Due in {risk.daysUntilExpiry} days ({formatDate(risk.expiryDate)})
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isTriggered}
                    onClick={() => handleTriggerAction(risk.id, risk.customerName)}
                    className="text-xs px-2.5 py-0.5 text-crimson hover:bg-crimson/10 border-crimson/30"
                  >
                    {isTriggered ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600 mr-1" />
                        <span>Action Queued</span>
                      </>
                    ) : (
                      <span>Trigger Action</span>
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
