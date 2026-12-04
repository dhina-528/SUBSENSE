export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

const ACCESS_TOKEN_KEY = 'subsense_access_token';
const REFRESH_TOKEN_KEY = 'subsense_refresh_token';

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

export function getStoredAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getStoredRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function setStoredTokens(accessToken: string, refreshToken?: string | null): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  if (refreshToken) {
    window.localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  }
}

export function clearStoredTokens(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(ACCESS_TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_TOKEN_KEY);
}

let refreshPromise: Promise<string | null> | null = null;

async function attemptTokenRefresh(): Promise<string | null> {
  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) return null;

  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!res.ok) {
        clearStoredTokens();
        return null;
      }
      const json = await res.json();
      const newAccess = json.access_token || json.token;
      const newRefresh = json.refresh_token;
      if (!newAccess) {
        clearStoredTokens();
        return null;
      }
      setStoredTokens(newAccess, newRefresh);
      return newAccess;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    if (typeof obj.detail === 'string') return obj.detail;
    if (Array.isArray(obj.detail) && obj.detail.length > 0) {
      const first = obj.detail[0] as Record<string, unknown>;
      if (first && typeof first.msg === 'string') return first.msg;
    }
    if (typeof obj.message === 'string') return obj.message;
  }
  return fallback;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean; retryOn401?: boolean } = {}
): Promise<T> {
  const { skipAuth = false, retryOn401 = true, headers, ...rest } = options;
  const reqHeaders = new Headers(headers);

  if (!(rest.body instanceof FormData) && !reqHeaders.has('Content-Type')) {
    reqHeaders.set('Content-Type', 'application/json');
  }

  if (!skipAuth) {
    const token = getStoredAccessToken();
    if (token) {
      reqHeaders.set('Authorization', `Bearer ${token}`);
    }
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: reqHeaders,
  });

  if (response.status === 401 && !skipAuth && retryOn401) {
    const newAccess = await attemptTokenRefresh();
    if (newAccess) {
      return apiRequest<T>(path, { ...options, retryOn401: false });
    }
    clearStoredTokens();
  }

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      extractErrorMessage(parsed, `Request failed with status ${response.status}`)
    );
  }

  return parsed as T;
}

/* ─── Backend DTO Types ─────────────────────────────────────────────── */

export interface BackendUser {
  id: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'STAFF' | 'CUSTOMER';
  is_active: boolean;
  created_at: string;
  updated_at?: string | null;
}

export interface BackendCustomer {
  id: string;
  user_id?: string | null;
  company_name: string;
  contact_name: string;
  email: string;
  phone?: string | null;
  billing_address: string;
  tax_identifier?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at?: string | null;
}

export interface BackendProductVariant {
  id: string;
  product_id: string;
  name: string;
  additional_price: string | number;
  sku: string;
  is_active: boolean;
  created_at: string;
}

export interface BackendProduct {
  id: string;
  name: string;
  type: 'SERVICE' | 'SOFTWARE' | 'CONSUMABLE';
  sales_price: string | number;
  cost_price: string | number;
  notes?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at?: string | null;
  variants: BackendProductVariant[];
}

export interface BackendPlan {
  id: string;
  name: string;
  description?: string | null;
  billing_frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  price: string | number;
  min_quantity: number;
  available_from: string;
  available_to?: string | null;
  can_auto_close: boolean;
  can_pause: boolean;
  can_renew_early: boolean;
  is_active: boolean;
  created_at: string;
  updated_at?: string | null;
}

export interface BackendTax {
  id: string;
  name: string;
  rate_percent: string | number;
  is_compound: boolean;
  region_code?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface BackendDiscount {
  id: string;
  code: string;
  description?: string | null;
  type: 'FIXED' | 'PERCENTAGE';
  value: string | number;
  min_amount: string | number;
  min_quantity: number;
  valid_from: string;
  valid_to?: string | null;
  max_uses?: number | null;
  current_uses: number;
  applies_to: 'SUBSCRIPTION' | 'PRODUCT';
  product_id?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface BackendLineItem {
  id: string;
  product_id: string;
  variant_id?: string | null;
  description?: string | null;
  quantity: number;
  unit_price: string | number;
  tax_rate: string | number;
  discount_amount: string | number;
  total?: string | number;
  amount?: string | number;
}

export interface BackendQuotation {
  id: string;
  quotation_number: string;
  customer_id: string;
  plan_id: string;
  status: 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED';
  valid_until: string;
  payment_terms: string;
  subtotal: string | number;
  tax_total: string | number;
  discount_total: string | number;
  grand_total: string | number;
  notes?: string | null;
  created_at: string;
  updated_at?: string | null;
  lines: BackendLineItem[];
}

export interface BackendSubscription {
  id: string;
  subscription_number: string;
  customer_id: string;
  plan_id: string;
  quotation_id?: string | null;
  status: 'DRAFT' | 'QUOTATION' | 'CONFIRMED' | 'ACTIVE' | 'PAUSED' | 'CLOSED';
  start_date: string;
  expiry_date: string;
  next_billing_date?: string | null;
  payment_terms: string;
  subtotal: string | number;
  tax_total: string | number;
  discount_total: string | number;
  grand_total: string | number;
  pause_reason?: string | null;
  auto_close: boolean;
  created_at: string;
  updated_at?: string | null;
  lines: BackendLineItem[];
}

export interface BackendInvoice {
  id: string;
  invoice_number: string;
  subscription_id?: string | null;
  customer_id: string;
  status: 'DRAFT' | 'CONFIRMED' | 'PAID' | 'CANCELLED';
  issue_date: string;
  due_date: string;
  period_start: string;
  period_end: string;
  subtotal: string | number;
  tax_amount: string | number;
  discount_amount: string | number;
  total_amount: string | number;
  paid_amount: string | number;
  outstanding_amount?: string | number | null;
  notes?: string | null;
  created_at: string;
  updated_at?: string | null;
  lines: BackendLineItem[];
}

export interface BackendPayment {
  id: string;
  payment_number: string;
  invoice_id: string;
  customer_id?: string | null;
  amount: string | number;
  currency?: string;
  payment_method: 'CREDIT_CARD' | 'BANK_TRANSFER' | 'ACH' | 'CHECK' | 'CASH' | 'RAZORPAY' | 'STRIPE';
  payment_date: string;
  status?: string;
  provider?: string;
  provider_order_id?: string | null;
  provider_transaction_id?: string | null;
  webhook_event_id?: string | null;
  failure_reason?: string | null;
  note?: string | null;
  created_at: string;
}

export interface BackendPaymentProviderStatus {
  active_provider: string;
  is_demo_mode: boolean;
  is_simulated_mode: boolean;
  razorpay_configured: boolean;
  razorpay_key_id?: string | null;
  razorpay_currency: string;
  stripe_configured: boolean;
  simulated_allowed: boolean;
}

export interface BackendRazorpayOrderResponse {
  payment_id: string;
  payment_number: string;
  invoice_id: string;
  invoice_number: string;
  order_id: string;
  amount: string | number;
  amount_paise: number;
  currency: string;
  key_id: string;
  status: string;
  customer_name?: string | null;
  customer_email?: string | null;
  reused_existing_order?: boolean;
}

export interface BackendRazorpayVerifyResponse {
  verified: boolean;
  idempotent_replay: boolean;
  invoice_id: string;
  invoice_status: string;
  payment: BackendPayment;
}

export interface BackendCheckoutSessionResponse {
  provider: string;
  is_simulated: boolean;
  session_id: string;
  checkout_url?: string | null;
  status: string;
  amount: string | number;
  currency: string;
  invoice_id: string;
}

export interface BackendNotification {
  id: string;
  user_id?: string | null;
  title: string;
  message: string;
  type: 'alert' | 'success' | 'warning' | 'info';
  entity_type?: string | null;
  entity_id?: string | null;
  is_read: boolean;
  created_at: string;
}

export interface BackendRenewalSummary {
  subscription_id: string;
  subscription_number: string;
  customer_name: string;
  status: string;
  current_expiry_date: string;
  next_renewal_date: string;
  reminder_schedule: number[];
  next_reminder_in_days?: number | null;
  reminder_count: number;
  last_renewal_at?: string | null;
  renewal_ready: boolean;
}

export interface BackendDashboardOverview {
  period: string;
  active_subscriptions: number;
  paused_subscriptions: number;
  total_subscriptions: number;
  total_revenue: string | number;
  invoiced_revenue: string | number;
  outstanding_amount: string | number;
  overdue_invoices_count: number;
  overdue_invoices_amount: string | number;
  mrr: string | number;
  arr: string | number;
  paid_invoices_count: number;
  confirmed_invoices_count: number;
  draft_invoices_count: number;
  total_customers: number;
  revenue_series: Array<{ label: string; mrr: string | number; collected: string | number }>;
  subscription_series: Array<{ label: string; active: number; new_subs: number; churned: number }>;
  product_breakdown: Array<{
    product_id: string;
    name: string;
    product_type: string;
    amount: string | number;
    share_percent: number;
  }>;
  recent_activity: Array<{
    id: string;
    type: string;
    title: string;
    description: string;
    timestamp: string;
    amount?: string | number | null;
    status?: string | null;
  }>;
}

export interface BackendAnalyticsResponse {
  period: string;
  mrr: string | number;
  arr: string | number;
  arpa: string | number;
  ltv_estimate: string | number;
  collection_rate_percent: number;
  active_customers: number;
  active_subscriptions: number;
  revenue_series: Array<{ label: string; mrr: string | number; collected: string | number }>;
  subscription_series: Array<{ label: string; active: number; new_subs: number; churned: number }>;
  product_breakdown: Array<{
    product_id: string;
    name: string;
    product_type: string;
    amount: string | number;
    share_percent: number;
  }>;
}

export interface BackendDashboardPortal {
  customer: {
    id: string;
    company_name: string;
    contact_name: string;
    email: string;
  } | null;
  active_subscriptions: number;
  open_invoices: number;
  outstanding_balance: number;
  total_paid: number;
}

export interface BackendHealthScoreItem {
  subscription_id: string;
  subscription_number: string;
  customer_name: string;
  health_score: number;
  health_category: string;
  status: string;
  risk_level: string;
  trend: string;
  mrr: string | number;
  score_components: Record<string, number>;
  factors: string[];
  explanation: string;
}

export interface BackendHealthScoreResponse {
  items: BackendHealthScoreItem[];
  average_score: number;
  scoring_method: string;
}

export interface BackendRenewalRiskItem {
  subscription_id: string;
  subscription_number: string;
  customer_name: string;
  expiry_date: string;
  days_to_expiry: number;
  risk_score: number;
  renewal_risk: string;
  estimated_revenue_at_risk: string | number;
  contributing_factors: string[];
  recommended_action: string;
}

export interface BackendRenewalRiskResponse {
  high_risk_count: number;
  total_at_risk_revenue: string | number;
  scoring_method: string;
  items: BackendRenewalRiskItem[];
}

export interface BackendInvoiceAnomalyItem {
  invoice_id: string;
  invoice_number: string;
  customer_name: string;
  anomaly_type: string;
  severity: string;
  total_amount: string | number;
  historical_average: string | number;
  deviation_percent: number;
  evidence: string;
  reason: string;
}

export interface BackendInvoiceAnomalyResponse {
  anomalies_detected: number;
  items: BackendInvoiceAnomalyItem[];
}

export interface BackendDiscountRecommendationItem {
  customer_id: string;
  customer_name: string;
  current_mrr: string | number;
  suggested_discount_code: string;
  discount_percentage: string | number;
  reason: string;
}

export interface BackendDiscountRecommendationResponse {
  recommendations: BackendDiscountRecommendationItem[];
}

export interface BackendAssistantQueryResponse {
  query: string;
  intent: string;
  answer: string;
  metrics: Array<{ label: string; value: string }>;
  data?: Record<string, unknown> | null;
}

export interface BackendRenewalReminder {
  id: string;
  subscription_id: string;
  days_before_expiry: number;
  scheduled_date: string;
  status: string;
  sent_at?: string | null;
  channel: string;
  note?: string | null;
}

export interface BackendAuditLog {
  id: string;
  actor_user_id?: string | null;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  details?: string | null;
  created_at: string;
}

export interface BackendSubscriptionLifecycleEntry {
  id: string;
  subscription_id: string;
  from_status?: string | null;
  to_status: string;
  reason?: string | null;
  changed_at: string;
}

export interface BackendRenewalHistory {
  id: string;
  subscription_id: string;
  previous_expiry_date: string;
  renewed_to_date: string;
  renewal_amount: string | number;
  reminder_count: number;
  status: string;
  notes?: string | null;
  renewed_at: string;
}
