export const ALLOWED_OFFLINE_ACTIONS = ['DRAFT_NOTE', 'DOCUMENT_CAPTURE', 'TASK_DRAFT', 'CACHE_REFRESH'] as const;
export const FORBIDDEN_OFFLINE_ACTIONS = ['PAYMENT', 'APPROVAL_DECISION', 'BANK_TRANSFER', 'TAX_SUBMISSION', 'DELETE_DATA', 'PERMISSION_CHANGE'] as const;

export interface OfflineQueueItem {
  idempotencyKey: string;
  deviceId: string;
  actionType: string;
  payload: Record<string, unknown>;
  createdAtIso: string;
  syncStatus: 'QUEUED' | 'SYNCED' | 'CONFLICT';
}

export class OfflineSyncQueue {
  private readonly items: Map<string, OfflineQueueItem> = new Map();

  public enqueue(input: {
    idempotencyKey: string;
    deviceId: string;
    actionType: string;
    payload: Record<string, unknown>;
    createdAtIso: string;
  }): { item: OfflineQueueItem; duplicatePrevented: boolean } {
    const upperType = input.actionType.toUpperCase();
    if ((FORBIDDEN_OFFLINE_ACTIONS as readonly string[]).includes(upperType)) {
      throw new Error(`OFFLINE_SENSITIVE_ACTION_FORBIDDEN: '${upperType}' não pode ser colocado em fila offline.`);
    }
    if (!(ALLOWED_OFFLINE_ACTIONS as readonly string[]).includes(upperType)) {
      throw new Error(`OFFLINE_ACTION_UNSUPPORTED: '${upperType}' não é permitido em modo offline.`);
    }
    const existing = this.items.get(input.idempotencyKey);
    if (existing) {
      return { item: existing, duplicatePrevented: true };
    }
    const item: OfflineQueueItem = {
      idempotencyKey: input.idempotencyKey,
      deviceId: input.deviceId,
      actionType: upperType,
      payload: input.payload,
      createdAtIso: input.createdAtIso,
      syncStatus: 'QUEUED'
    };
    this.items.set(input.idempotencyKey, item);
    return { item, duplicatePrevented: false };
  }

  public getPending(): OfflineQueueItem[] {
    return Array.from(this.items.values()).filter(i => i.syncStatus === 'QUEUED');
  }

  public async flush(
    sendFn: (item: OfflineQueueItem) => Promise<{ ok: boolean; conflict?: boolean }>
  ): Promise<{ synced: number; conflicts: number; remaining: number }> {
    let synced = 0;
    let conflicts = 0;
    for (const item of this.getPending()) {
      const res = await sendFn(item);
      if (res.ok) {
        item.syncStatus = 'SYNCED';
        synced++;
      } else if (res.conflict) {
        item.syncStatus = 'CONFLICT';
        conflicts++;
      }
    }
    return { synced, conflicts, remaining: this.getPending().length };
  }
}
