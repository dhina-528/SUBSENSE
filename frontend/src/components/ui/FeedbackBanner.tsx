'use client';

import React from 'react';
import { AlertCircle, CheckCircle2, Info, RefreshCw, X } from 'lucide-react';

export interface FeedbackBannerProps {
  type?: 'error' | 'success' | 'info' | 'warning';
  variant?: 'error' | 'success' | 'info' | 'warning';
  title?: string;
  message: string | null;
  onDismiss?: () => void;
  onRetry?: () => void;
}

export function FeedbackBanner({
  type,
  variant,
  title,
  message,
  onDismiss,
  onRetry,
}: FeedbackBannerProps) {
  if (!message) return null;

  const tone = variant ?? type ?? 'info';
  const styleMap: Record<
    'error' | 'success' | 'info' | 'warning',
    string
  > = {
    error: 'bg-red-50 border-crimson/30 text-crimson',
    success: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    info: 'bg-ivory border-blush text-espresso',
    warning: 'bg-amber-50 border-amber-200 text-amber-900',
  };

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${styleMap[tone]}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        {tone === 'error' ? (
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        ) : tone === 'success' ? (
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
        ) : (
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-crimson" />
        )}
        <div className="min-w-0">
          {title && <p className="font-bold">{title}</p>}
          <span className="font-medium break-words">{message}</span>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/80 hover:bg-white border border-current/20 text-[11px] font-semibold cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" /> Retry
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss message"
            className="p-1 rounded hover:bg-black/5 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
