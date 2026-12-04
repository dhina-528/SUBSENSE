import {
  apiRequest,
  BackendRazorpayOrderResponse,
  BackendRazorpayVerifyResponse,
} from '@/lib/api';

export interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayFailureResponse {
  error?: {
    code?: string;
    description?: string;
    source?: string;
    step?: string;
    reason?: string;
  };
}

export interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
  };
  notes?: Record<string, string>;
  theme?: {
    color?: string;
  };
  handler: (response: RazorpaySuccessResponse) => void | Promise<void>;
  modal?: {
    ondismiss?: () => void;
  };
}

export interface RazorpayInstance {
  open: () => void;
  on: (event: string, callback: (resp: RazorpayFailureResponse) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => RazorpayInstance;
  }
}

const RAZORPAY_CHECKOUT_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';
let razorpayLoadPromise: Promise<boolean> | null = null;

export function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === 'undefined') {
    return Promise.resolve(false);
  }
  if (window.Razorpay) {
    return Promise.resolve(true);
  }
  if (razorpayLoadPromise) {
    return razorpayLoadPromise;
  }

  razorpayLoadPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_CHECKOUT_SCRIPT_URL}"]`
    );
    if (existing) {
      if (window.Razorpay) {
        resolve(true);
        return;
      }
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener(
        'error',
        () => {
          razorpayLoadPromise = null;
          resolve(false);
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_CHECKOUT_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => {
      razorpayLoadPromise = null;
      resolve(false);
    };
    document.body.appendChild(script);
  });

  return razorpayLoadPromise;
}

export function formatPaiseToInr(amountPaise: number): string {
  const rupees = amountPaise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export interface LaunchRazorpayParams {
  invoiceId: string;
  onOrderCreated?: (order: BackendRazorpayOrderResponse) => void;
  onVerifying?: () => void;
  onSuccess: (
    verified: BackendRazorpayVerifyResponse,
    order: BackendRazorpayOrderResponse
  ) => void | Promise<void>;
  onError: (message: string) => void;
  onDismiss?: () => void;
}

export async function launchRazorpayCheckoutForInvoice({
  invoiceId,
  onOrderCreated,
  onVerifying,
  onSuccess,
  onError,
  onDismiss,
}: LaunchRazorpayParams): Promise<void> {
  const order = await apiRequest<BackendRazorpayOrderResponse>('/payments/razorpay/order', {
    method: 'POST',
    body: JSON.stringify({ invoice_id: invoiceId }),
  });
  onOrderCreated?.(order);

  const scriptLoaded = await loadRazorpayCheckoutScript();
  if (!scriptLoaded || typeof window === 'undefined' || !window.Razorpay) {
    throw new Error(
      'Razorpay Checkout script failed to load from checkout.razorpay.com. Please check browser network access.'
    );
  }

  let handled = false;
  const rzp = new window.Razorpay({
    key: order.key_id,
    amount: order.amount_paise,
    currency: order.currency || 'INR',
    name: 'SUBSENSE',
    description: `Invoice ${order.invoice_number}`,
    order_id: order.order_id,
    prefill: {
      name: order.customer_name || undefined,
      email: order.customer_email || undefined,
    },
    theme: {
      color: '#9B1B30',
    },
    handler: async (rzpResponse: RazorpaySuccessResponse) => {
      handled = true;
      onVerifying?.();
      try {
        const verified = await apiRequest<BackendRazorpayVerifyResponse>('/payments/razorpay/verify', {
          method: 'POST',
          body: JSON.stringify({
            invoice_id: invoiceId,
            razorpay_order_id: rzpResponse.razorpay_order_id,
            razorpay_payment_id: rzpResponse.razorpay_payment_id,
            razorpay_signature: rzpResponse.razorpay_signature,
          }),
        });
        await onSuccess(verified, order);
      } catch (err) {
        onError(
          err instanceof Error ? err.message : 'Razorpay signature verification failed on the server.'
        );
      }
    },
    modal: {
      ondismiss: () => {
        if (!handled) {
          onDismiss?.();
        }
      },
    },
  });

  rzp.on('payment.failed', (failure: RazorpayFailureResponse) => {
    handled = true;
    const reason =
      failure?.error?.description ||
      failure?.error?.reason ||
      'Razorpay reported a failed payment attempt. The invoice remains unpaid.';
    onError(reason);
  });

  rzp.open();
}
