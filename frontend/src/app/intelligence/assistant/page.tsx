'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Bot, Send, Sparkles, Tag } from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { Button } from '@/components/ui/Button';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { formatCurrency } from '@/lib/formatters';
import {
  apiRequest,
  BackendAssistantQueryResponse,
  BackendDiscountRecommendationItem,
  BackendDiscountRecommendationResponse,
} from '@/lib/api';
import { toNumber } from '@/lib/mappers';

interface AssistantEntry {
  id: string;
  query: string;
  intent: string;
  answer: string;
  metrics: Array<{ label: string; value: string }>;
  timestamp: string;
}

const SAMPLE_PROMPTS = [
  'What is our current Monthly Recurring Revenue (MRR)?',
  'Which accounts have renewal risk?',
  'Show overdue or unpaid invoice exposure',
  'How many active subscriptions and customers do we have?',
];

export default function AssistantPage() {
  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState<AssistantEntry[]>([]);
  const [recommendations, setRecommendations] = useState<BackendDiscountRecommendationItem[]>([]);
  const [isQuerying, setIsQuerying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadRecommendations = useCallback(async () => {
    try {
      const data = await apiRequest<BackendDiscountRecommendationResponse>(
        '/intelligence/discount-recommendations'
      );
      setRecommendations(data.recommendations || []);
    } catch {
      // Optional sidebar context
    }
  }, []);

  useEffect(() => {
    loadRecommendations();
  }, [loadRecommendations]);

  const submitQuery = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || isQuerying) return;
    setIsQuerying(true);
    setErrorMessage(null);
    try {
      const res = await apiRequest<BackendAssistantQueryResponse>('/intelligence/assistant', {
        method: 'POST',
        body: JSON.stringify({ query: trimmed }),
      });
      setMessages((prev) => [
        {
          id: `qa-${Date.now()}`,
          query: res.query,
          intent: res.intent,
          answer: res.answer,
          metrics: res.metrics || [],
          timestamp: new Date().toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
        ...prev,
      ]);
      setQuery('');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to query Revenue Assistant.'
      );
    } finally {
      setIsQuerying(false);
    }
  };

  return (
    <DashboardShell allowedRoles={['ADMIN', 'STAFF']}>
      <div className="space-y-6 animate-in fade-in duration-200 max-w-5xl mx-auto">
        <div className="pb-6 border-b border-blush flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-crimson/10 text-crimson">
            <Bot className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-espresso tracking-tight">
              AI Finance &amp; Revenue Assistant
            </h1>
            <p className="text-xs text-stone-grey mt-0.5">
              Grounded natural-language queries computed directly from your live SUBSENSE PostgreSQL/SQLite ledger.
            </p>
          </div>
        </div>

        {errorMessage && (
          <FeedbackBanner
            variant="error"
            title="Assistant Error"
            message={errorMessage}
            onDismiss={() => setErrorMessage(null)}
          />
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitQuery(query);
          }}
          className="editorial-card rounded-2xl p-4 space-y-3"
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask about MRR, ARR, overdue invoices, renewal risk, or customer counts..."
              className="flex-1 px-4 py-2.5 text-xs bg-ivory border border-blush rounded-xl text-espresso placeholder:text-stone-grey focus:outline-none focus:ring-1 focus:ring-crimson"
            />
            <Button type="submit" variant="primary" size="md" disabled={isQuerying} className="gap-1.5">
              <Send className="w-3.5 h-3.5" />
              {isQuerying ? 'Analyzing...' : 'Ask Ledger'}
            </Button>
          </div>

          <div className="flex flex-wrap gap-1.5 pt-1">
            {SAMPLE_PROMPTS.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => submitQuery(sample)}
                className="text-[11px] px-2.5 py-1 rounded-full bg-ivory border border-blush text-espresso hover:border-crimson hover:text-crimson transition-colors cursor-pointer"
              >
                <Sparkles className="w-3 h-3 inline mr-1 text-crimson" />
                {sample}
              </button>
            ))}
          </div>
        </form>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            {messages.length === 0 ? (
              <div className="editorial-card rounded-xl p-8 text-center space-y-2">
                <Bot className="w-8 h-8 text-stone-grey mx-auto opacity-60" />
                <p className="text-sm font-bold text-espresso">Ask a revenue question to begin</p>
                <p className="text-xs text-stone-grey">
                  Responses cite exact live MRR, ARR, active accounts, and risk metrics from your backend.
                </p>
              </div>
            ) : (
              messages.map((msg) => (
                <div key={msg.id} className="editorial-card rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-blush/60">
                    <p className="text-xs font-bold text-espresso">{msg.query}</p>
                    <span className="text-[10px] font-mono text-stone-grey shrink-0">
                      {msg.intent} · {msg.timestamp}
                    </span>
                  </div>
                  <p className="text-xs text-espresso leading-relaxed">{msg.answer}</p>
                  {msg.metrics.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                      {msg.metrics.map((m) => (
                        <div key={m.label} className="p-2.5 rounded-lg bg-ivory border border-blush">
                          <span className="text-[10px] text-stone-grey uppercase font-bold block">
                            {m.label}
                          </span>
                          <span className="font-mono font-extrabold text-sm text-crimson">
                            {m.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="editorial-card rounded-xl p-4 space-y-3 h-fit">
            <div className="flex items-center gap-2 pb-2 border-b border-blush/60">
              <Tag className="w-4 h-4 text-crimson" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-espresso">
                Smart Discount Retention
              </h2>
            </div>
            {recommendations.length === 0 ? (
              <p className="text-xs text-stone-grey py-4 text-center">
                No retention discount recommendations needed currently.
              </p>
            ) : (
              <div className="space-y-2.5">
                {recommendations.map((rec) => (
                  <div key={rec.customer_id} className="p-3 rounded-lg bg-ivory border border-blush text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-espresso">{rec.customer_name}</span>
                      <span className="font-mono font-bold text-crimson">
                        {rec.suggested_discount_code}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-grey-dark">{rec.reason}</p>
                    <p className="text-[10.5px] font-mono text-stone-grey">
                      MRR {formatCurrency(toNumber(rec.current_mrr))} · Suggested {toNumber(rec.discount_percentage)}% off
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
