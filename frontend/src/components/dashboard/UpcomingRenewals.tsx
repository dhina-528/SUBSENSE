'use client';

import React, { useState } from 'react';
import { BellRing, Check } from 'lucide-react';
import { formatDate } from '@/lib/formatters';
import { Button } from '@/components/ui/Button';
import { BackendRenewalSummary } from '@/lib/api';

interface UpcomingRenewalsProps {
  renewals?: BackendRenewalSummary[];
  onSendReminder?: (subscriptionId: string, customerName: string) => Promise<void> | void;
}

function computeDaysLeft(dateStr: string): number {
  const target = new Date(dateStr).getTime();
  if (Number.isNaN(target)) return 0;
  return Math.max(0, Math.ceil((target - Date.now()) / (1000 * 60 * 60 * 24)));
}

export function UpcomingRenewals({
  renewals = [],
  onSendReminder,
}: UpcomingRenewalsProps) {
  const [remindedIds, setRemindedIds] = useState<string[]>([]);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const handleSendReminder = async (id: string, customer: string) => {
    if (remindedIds.includes(id) || sendingId === id) return;
    setSendingId(id);
    try {
      await onSendReminder?.(id, customer);
      setRemindedIds((prev) => [...prev, id]);
      setStatusNotice(`Renewal reminder generated and dispatched for ${customer}.`);
    } catch (err) {
      setStatusNotice(
        err instanceof Error ? err.message : `Failed to queue reminder for ${customer}.`
      );
    } finally {
      setSendingId(null);
    }
  };

  return (
    <div className="editorial-card rounded-xl p-5">
      <div className="flex items-center justify-between pb-3 border-b border-blush/60 mb-4">
        <div>
          <h3 className="text-sm font-bold text-espresso uppercase tracking-wider">
            Upcoming Contract Renewals
          </h3>
          <p className="text-[11px] text-stone-grey mt-0.5">
            Active and confirmed subscriptions tracked for renewal cycles
          </p>
        </div>
        <span className="text-xs font-bold text-stone-grey font-mono">
          {renewals.length} Accounts Due
        </span>
      </div>

      {statusNotice && (
        <div className="mb-3 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800 flex items-center justify-between gap-2">
          <span>{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer text-[10px] underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {renewals.length === 0 ? (
        <div className="py-10 text-center text-xs text-stone-grey">
          No upcoming subscription renewals in the current window.
        </div>
      ) : (
        <div className="space-y-3">
          {renewals.map((item) => {
            const isReminded = remindedIds.includes(item.subscription_id);
            const daysLeft =
              item.next_reminder_in_days ?? computeDaysLeft(item.current_expiry_date);

            return (
              <div
                key={item.subscription_id}
                className="p-3.5 rounded-lg bg-ivory/60 border border-blush hover:bg-white transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="font-bold text-xs text-espresso">
                      {item.customer_name}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-blush/60 text-stone-grey-dark">
                      {item.subscription_number}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-grey truncate">
                    Status: {item.status} · Expires{' '}
                    <strong className="text-espresso">{formatDate(item.current_expiry_date)}</strong>
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <p className="text-[10px] font-mono text-stone-grey">
                      {item.reminder_count} reminder{item.reminder_count === 1 ? '' : 's'}
                    </p>
                    <span
                      className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        daysLeft <= 30
                          ? 'bg-red-50 text-crimson border border-crimson/20'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      In {daysLeft} days
                    </span>
                  </div>

                  <Button
                    variant={isReminded ? 'outline' : 'primary'}
                    size="sm"
                    disabled={isReminded || sendingId === item.subscription_id}
                    onClick={() => handleSendReminder(item.subscription_id, item.customer_name)}
                    className="text-xs px-2.5 py-1"
                  >
                    {isReminded ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600 mr-1" />
                        <span>Sent</span>
                      </>
                    ) : (
                      <>
                        <BellRing className="w-3 h-3 mr-1" />
                        <span>{sendingId === item.subscription_id ? 'Sending...' : 'Notice'}</span>
                      </>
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
