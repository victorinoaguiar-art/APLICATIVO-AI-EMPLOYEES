export interface StripeCheckoutParams {
  amountInCents: number;
  currency: 'usd' | 'eur';
  tenantId: string;
  customerEmail: string;
  invoiceId: string;
  successUrl: string;
  cancelUrl: string;
  idempotencyKey: string;
}

export interface StripeCheckoutResult {
  sessionId: string;
  checkoutUrl?: string;
  status: 'OPEN' | 'FAILED';
  error?: string;
}

export class StripePaymentAdapter {
  private apiKey: string | null = null;
  private readonly allowedHosts: Set<string> = new Set(['localhost', '127.0.0.1', 'app.aiemployees.ao', 'billing.aiemployees.ao']);

  constructor(apiKey?: string) {
    this.apiKey = apiKey || process.env.STRIPE_SECRET_KEY || null;
    const extraHosts = process.env.ALLOWED_RETURN_URL_HOSTS;
    if (extraHosts) {
      extraHosts.split(',').forEach(h => this.allowedHosts.add(h.trim().toLowerCase()));
    }
  }

  public validateUrl(urlStr: string): boolean {
    try {
      const parsed = new URL(urlStr);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
      return this.allowedHosts.has(parsed.hostname.toLowerCase());
    } catch {
      return false;
    }
  }

  public async createSession(params: StripeCheckoutParams): Promise<StripeCheckoutResult> {
    if (!this.apiKey) {
      return {
        sessionId: 'UNCONFIGURED',
        checkoutUrl: undefined,
        status: 'FAILED',
        error: 'PROVIDER_NOT_CONFIGURED: Stripe API key missing or unconfigured (STRIPE_CONNECTOR = NOT_CONFIGURED: BLOCKED_BY_EXTERNAL_DEPENDENCY)'
      };
    }

    if (!this.validateUrl(params.successUrl) || !this.validateUrl(params.cancelUrl)) {
      return {
        sessionId: 'INVALID_URL',
        checkoutUrl: '',
        status: 'FAILED',
        error: 'INVALID_RETURN_URL: Return URLs must be HTTPS/HTTP and belong to authorized allowlisted hosts'
      };
    }

    if (!Number.isInteger(params.amountInCents) || params.amountInCents <= 0) {
      return {
        sessionId: 'INVALID_AMOUNT',
        checkoutUrl: '',
        status: 'FAILED',
        error: 'INVALID_AMOUNT: Amount must be a positive integer in smallest currency unit (cents)'
      };
    }

    try {
      const form = new URLSearchParams({
        mode: 'payment',
        success_url: params.successUrl,
        cancel_url: params.cancelUrl,
        customer_email: params.customerEmail,
        'line_items[0][price_data][currency]': params.currency,
        'line_items[0][price_data][product_data][name]': `AI Employee Invoice ${params.invoiceId}`,
        'line_items[0][price_data][unit_amount]': String(params.amountInCents),
        'line_items[0][quantity]': '1',
        'metadata[tenantId]': params.tenantId,
        'metadata[invoiceId]': params.invoiceId
      });

      const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          'Idempotency-Key': params.idempotencyKey
        },
        body: form.toString()
      });

      const data: any = await res.json();
      if (!res.ok || !data?.id || !data?.url) {
        return {
          sessionId: data?.id || 'STRIPE_API_ERROR',
          status: 'FAILED',
          error: `STRIPE_API_ERROR: ${data?.error?.message || `HTTP ${res.status}`}`
        };
      }

      return {
        sessionId: data.id,
        checkoutUrl: data.url,
        status: 'OPEN'
      };
    } catch (err: any) {
      return {
        sessionId: 'STRIPE_NETWORK_ERROR',
        status: 'FAILED',
        error: `STRIPE_NETWORK_ERROR: ${err.message}`
      };
    }
  }
}
