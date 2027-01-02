import type { OfflineQueueItem } from '../offline/offlineSyncQueue';
import {
  clearSecureSession,
  isSessionExpired,
  type MobileSession,
  type SecureStorageAdapter
} from '../storage/secureSession';

export interface MobileApiClientOptions {
  storageAdapter?: SecureStorageAdapter;
  session?: MobileSession | null;
  onSessionRevoked?: (info: { status: number; code: string; reason?: string }) => void;
}

const REVOCATION_CODES = new Set([
  'TOKEN_REVOKED',
  'MEMBERSHIP_REVOKED',
  'ACCOUNT_DISABLED',
  'TOKEN_EXPIRED',
  'SESSION_EXPIRED'
]);

export class MobileApiClient {
  private readonly storageAdapter?: SecureStorageAdapter;
  private readonly session?: MobileSession | null;
  private readonly onSessionRevoked?: (info: { status: number; code: string; reason?: string }) => void;

  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    options?: MobileApiClientOptions
  ) {
    this.storageAdapter = options?.storageAdapter;
    this.session = options?.session;
    this.onSessionRevoked = options?.onSessionRevoked;
  }

  private async handleRevocation(status: number, code: string, reason?: string): Promise<never> {
    if (this.storageAdapter) {
      await clearSecureSession(this.storageAdapter);
    }
    this.onSessionRevoked?.({ status, code, reason });
    throw new Error(`SESSION_REVOKED:${status}:${code}`);
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    if (this.session && isSessionExpired(this.session)) {
      await this.handleRevocation(401, 'SESSION_EXPIRED', 'Sessão local expirada antes do envio.');
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        ...(init?.headers || {})
      }
    });

    if (!res.ok) {
      let body: Record<string, unknown> | null = null;
      try {
        body = (await res.json()) as Record<string, unknown>;
      } catch {
        body = null;
      }
      const errCode = typeof body?.code === 'string' ? body.code.toUpperCase() : '';
      const errMsg = typeof body?.error === 'string' ? body.error : undefined;
      if ((res.status === 401 || res.status === 403) && REVOCATION_CODES.has(errCode)) {
        await this.handleRevocation(res.status, errCode, errMsg);
      }
      throw new Error(`HTTP_${res.status}`);
    }
    return (await res.json()) as T;
  }

  public bootstrap() {
    return this.request<Record<string, unknown>>('/api/v1/mobile/bootstrap');
  }

  public listCompanies() {
    return this.request<{ count: number; companies: Array<Record<string, unknown>> }>('/api/v1/companies');
  }

  public listEmployees() {
    return this.request<{ count: number; employees: Array<Record<string, unknown>> }>('/api/v1/employees');
  }

  public listTasks() {
    return this.request<{ count: number; tasks: Array<Record<string, unknown>> }>('/api/v1/tasks');
  }

  public listApprovals() {
    return this.request<{ count: number; approvals: Array<Record<string, unknown>> }>('/api/v1/approvals');
  }

  public listUniversalIntegrations() {
    return this.request<{ totalCatalog: number; items: Array<Record<string, unknown>> }>('/api/v1/universal-integrations/catalog');
  }

  public syncOfflineItem(item: OfflineQueueItem) {
    return this.request<{ item: Record<string, unknown>; duplicatePrevented: boolean }>('/api/v1/mobile/sync', {
      method: 'POST',
      body: JSON.stringify(item)
    });
  }

  public triggerEmergencySuspend(reason: string, targetId = '*') {
    return this.request<Record<string, unknown>>('/api/v1/security-control/suspensions', {
      method: 'POST',
      body: JSON.stringify({ scope: 'TENANT', targetId, reason })
    });
  }
}
