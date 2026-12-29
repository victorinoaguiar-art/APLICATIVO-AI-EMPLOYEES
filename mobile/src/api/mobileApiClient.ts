import type { OfflineQueueItem } from '../offline/offlineSyncQueue';

export class MobileApiClient {
  constructor(private readonly baseUrl: string, private readonly token: string) {}

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        ...(init?.headers || {})
      }
    });
    if (!res.ok) {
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

  public triggerEmergencySuspend(reason: string) {
    return this.request<Record<string, unknown>>('/api/v1/security/emergency-suspension', {
      method: 'POST',
      body: JSON.stringify({ scope: 'TENANT', reason })
    });
  }
}
