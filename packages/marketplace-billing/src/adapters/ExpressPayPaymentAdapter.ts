export interface ExpressPayCheckoutParams {
  amountInCentimos: number; // Smallest unit in AOA (cêntimos)
  currency: 'AOA';
  tenantId: string;
  customerPhoneOrEmail: string;
  invoiceId: string;
  successUrl: string;
  cancelUrl: string;
  idempotencyKey: string;
}

export interface ExpressPayCheckoutResult {
  sessionId: string;
  checkoutUrl?: string;
  status: 'FAILED' | 'PENDING';
  error?: string;
}

export class ExpressPayPaymentAdapter {
  private apiKey: string | null = null;

  constructor(apiKey?: string) {
    this.apiKey = apiKey || process.env.EXPRESSPAY_AOA_API_KEY || null;
  }

  public async createSession(params: ExpressPayCheckoutParams): Promise<ExpressPayCheckoutResult> {
    if (!this.apiKey) {
      return {
        sessionId: 'UNCONFIGURED',
        status: 'FAILED',
        error: 'PROVIDER_NOT_CONFIGURED: ExpressPay Multicaixa API key unconfigured (EXPRESSPAY_CONNECTOR = NOT_CONFIGURED: AOA_REAL_PAYMENT = BLOCKED_BY_EXTERNAL_DEPENDENCY)'
      };
    }

    const apiUrl = process.env.EXPRESSPAY_API_URL;
    if (!apiUrl) {
      return {
        sessionId: 'UNCONFIGURED',
        status: 'FAILED',
        error: 'PROVIDER_NOT_CONFIGURED: EXPRESSPAY_API_URL not configured in environment'
      };
    }

    try {
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': params.idempotencyKey
        },
        body: JSON.stringify({
          amount: params.amountInCentimos,
          currency: params.currency,
          reference: params.invoiceId,
          tenantId: params.tenantId,
          customer: params.customerPhoneOrEmail,
          successUrl: params.successUrl,
          cancelUrl: params.cancelUrl
        })
      });

      const data: any = await res.json();
      if (!res.ok || !data?.sessionId) {
        return {
          sessionId: 'EXPRESSPAY_API_ERROR',
          status: 'FAILED',
          error: `EXPRESSPAY_API_ERROR: ${data?.message || `HTTP ${res.status}`}`
        };
      }

      return {
        sessionId: data.sessionId,
        checkoutUrl: data.checkoutUrl,
        status: 'PENDING'
      };
    } catch (err: any) {
      return {
        sessionId: 'EXPRESSPAY_NETWORK_ERROR',
        status: 'FAILED',
        error: `EXPRESSPAY_NETWORK_ERROR: ${err.message}`
      };
    }
  }
}
