'use client';

import React from 'react';
import {
  Receipt,
  CreditCard,
  Tag,
  AlertTriangle,
  Repeat,
} from 'lucide-react';

export interface LiveActivityItem {
  id: string;
  type: string;
  title: string;
  description: string;
  timestamp: string;
}

interface ActivityFeedProps {
  activities?: LiveActivityItem[];
}

export function ActivityFeed({ activities = [] }: ActivityFeedProps) {
  const getActivityAppearance = (type: string) => {
    const t = type.toLowerCase();
    if (t.includes('payment')) {
      return { Icon: CreditCard, color: 'text-emerald-700 border-emerald-200' };
    }
    if (t.includes('invoice')) {
      return { Icon: Receipt, color: 'text-burgundy border-burgundy/30' };
    }
    if (t.includes('risk') || t.includes('overdue') || t.includes('cancel')) {
      return { Icon: AlertTriangle, color: 'text-crimson border-crimson/30' };
    }
    if (t.includes('sub') || t.includes('renew')) {
      return { Icon: Repeat, color: 'text-espresso border-blush' };
    }
    return { Icon: Tag, color: 'text-stone-grey-dark border-blush' };
  };

  return (
    <div className="editorial-card rounded-xl p-5">
      <div className="flex items-center justify-between pb-3 border-b border-blush/60 mb-4">
        <div>
          <h3 className="text-sm font-bold text-espresso uppercase tracking-wider">
            Operational Activity Feed
          </h3>
          <p className="text-[11px] text-stone-grey mt-0.5">
            Real-time audit log of quotes, invoices, payments, and system events
          </p>
        </div>
        <span className="text-[10px] font-bold uppercase tracking-wider text-stone-grey bg-ivory px-2 py-0.5 rounded border border-blush">
          Live Stream
        </span>
      </div>

      {activities.length === 0 ? (
        <div className="py-10 text-center text-xs text-stone-grey">
          No recent operational events recorded.
        </div>
      ) : (
        <div className="relative pl-6 space-y-4">
          <div className="absolute left-2.5 top-2 bottom-2 w-0.5 bg-blush" />

          {activities.map((item) => {
            const { Icon, color } = getActivityAppearance(item.type);
            return (
              <div key={item.id} className="relative flex items-start gap-3 text-xs group">
                <div
                  className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 -ml-[25px] bg-white ${color}`}
                >
                  <Icon className="w-2.5 h-2.5" />
                </div>

                <div className="flex-1 min-w-0 p-2.5 rounded-lg bg-ivory/50 border border-blush/60 hover:bg-white transition-colors">
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <h5 className="font-bold text-espresso text-xs">{item.title}</h5>
                    <span className="text-[10px] text-stone-grey shrink-0 font-mono">
                      {item.timestamp}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-grey-dark leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
