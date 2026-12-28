import type { OfflineQueueItem } from '../offline/offlineSyncQueue';

export class MobileApiClient {
  constructor(private readonly baseUrl: string, private readonly token: string) {}

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.token}`,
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

  public syncOfflineItem(item: OfflineQueueItem) {
    return this.request<{ item: Record<string, unknown>; duplicatePrevented: boolean }>('/api/v1/mobile/sync', {
      method: 'POST',
      body: JSON.stringify(item)
    });
  }
}
