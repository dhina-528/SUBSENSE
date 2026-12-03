'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw, ShieldCheck } from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { formatCurrency } from '@/lib/formatters';
import { apiRequest, BackendInvoiceAnomalyResponse } from '@/lib/api';
import { toNumber } from '@/lib/mappers';

export default function InvoiceAnomaliesPage() {
  const [data, setData] = useState<BackendInvoiceAnomalyResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);

  const runScan = useCallback(async (showBanner = false) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiRequest<BackendInvoiceAnomalyResponse>(
        '/intelligence/invoice-anomalies'
      );
      setData(res);
      if (showBanner) {
        setScanNotice(
          `Integrity scan completed: ${res.anomalies_detected} anomaly alert(s) detected across live invoices.`
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to scan invoice ledger.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    runScan(false);
  }, [runScan]);

  const items = data?.items ?? [];

  return (
    <DashboardShell allowedRoles={['ADMIN', 'STAFF']}>
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-blush">
          <div>
            <h1 className="text-2xl font-extrabold text-espresso tracking-tight">
              Invoice Anomaly &amp; Revenue Leakage Detection
            </h1>
            <p className="text-xs text-stone-grey mt-1">
              Automated heuristics scanning invoice lines for price spikes, zero-value anomalies, past-due exposure, and duplicates.
            </p>
          </div>

          <Button
            variant="outline"
            size="md"
            onClick={() => runScan(true)}
            disabled={isLoading}
            className="gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {isLoading ? 'Scanning Ledger...' : 'Run Integrity Scan'}
          </Button>
        </div>

        {errorMessage && (
          <FeedbackBanner
            variant="error"
            title="Anomaly Scan Error"
            message={errorMessage}
            onDismiss={() => setErrorMessage(null)}
            onRetry={() => runScan(false)}
          />
        )}
        {scanNotice && (
          <FeedbackBanner
            variant="info"
            message={scanNotice}
            onDismiss={() => setScanNotice(null)}
          />
        )}

        {isLoading ? (
          <div className="py-12 text-center text-xs text-stone-grey">Running billing heuristics...</div>
        ) : items.length === 0 ? (
          <div className="editorial-card rounded-xl py-12 text-center space-y-2">
            <ShieldCheck className="w-8 h-8 text-emerald-700 mx-auto" />
            <p className="text-sm font-bold text-espresso">Zero Billing Anomalies Detected</p>
            <p className="text-xs text-stone-grey">
              All active invoices match historical baselines and billing cycle integrity checks.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {items.map((anom) => (
              <div
                key={`${anom.invoice_id}-${anom.anomaly_type}`}
                className="editorial-card rounded-xl p-5 border-l-4 border-l-crimson space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-crimson" />
                    <span className="font-bold text-xs text-espresso">
                      {anom.customer_name} · {anom.invoice_number}
                    </span>
                  </div>
                  <StatusBadge status={anom.severity} size="sm" />
                </div>

                <div className="p-3 rounded-lg bg-ivory border border-blush text-xs space-y-1">
                  <p className="font-semibold text-espresso">
                    Anomaly Type: {anom.anomaly_type.replace(/_/g, ' ')}
                  </p>
                  <p className="text-stone-grey-dark">{anom.reason}</p>
                  {anom.evidence && (
                    <p className="text-[11px] font-mono text-stone-grey">{anom.evidence}</p>
                  )}
                  <p className="text-crimson font-mono font-bold text-[11px]">
                    Invoice {formatCurrency(toNumber(anom.total_amount))} vs Avg{' '}
                    {formatCurrency(toNumber(anom.historical_average))} ({anom.deviation_percent > 0 ? '+' : ''}
                    {anom.deviation_percent.toFixed(1)}%)
                  </p>
                </div>

                <div className="flex items-center justify-end">
                  <Link href={`/invoices?search=${encodeURIComponent(anom.invoice_number)}`}>
                    <Button variant="outline" size="sm">
                      Inspect Invoice in Ledger
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
