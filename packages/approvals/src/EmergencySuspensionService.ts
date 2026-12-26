import type { EmergencySuspensionScope, PgClientLike, PgPoolLike } from '@ai-employee/shared';
import { safeUUID } from '@ai-employee/shared';

export const EMERGENCY_NOTIFY_CHANNEL = 'ae_emergency_suspension';

export interface SuspensionRecord {
  id: string;
  scope: EmergencySuspensionScope;
  tenantId: string | null;
  targetId: string;
  status: 'ACTIVE' | 'REACTIVATION_REQUESTED' | 'REACTIVATED';
  reason: string;
  incidentRef: string | null;
  notes: string | null;
  suspendedBy: string;
  suspendedAt: string;
  reactivationRequestedBy: string | null;
  reactivationRequestedAt: string | null;
  reactivationReason: string | null;
  reactivatedBy: string | null;
  reactivatedAt: string | null;
  version: number;
}

export interface SuspensionCheckContext {
  tenantId?: string | null;
  roleKey?: string | null;
  department?: string | null;
  toolKey?: string | null;
  integrationId?: string | null;
  operationType?: string | null;
  automationId?: string | null;
}

export class EmergencySuspensionService {
  private pool: PgPoolLike;
  private listenerClient: PgClientLike | null = null;
  private cachedActive: SuspensionRecord[] | null = null;
  private lastCacheAt = 0;
  private lastNotifyReceivedAt: number | null = null;
  private cacheTtlMs = 250; // Short TTL fallback if LISTEN/NOTIFY drops

  constructor(pool: PgPoolLike) {
    if (!pool) {
      throw new Error('POSTGRES_REQUIRED: EmergencySuspensionService strictly requires PostgreSQL.');
    }
    this.pool = pool;
  }

  private mapRow(row: Record<string, any>): SuspensionRecord {
    return {
      id: String(row.id),
      scope: row.scope as EmergencySuspensionScope,
      tenantId: row.tenant_id ?? null,
      targetId: String(row.target_id),
      status: row.status,
      reason: String(row.reason),
      incidentRef: row.incident_ref ?? null,
      notes: row.notes ?? null,
      suspendedBy: String(row.suspended_by),
      suspendedAt: new Date(row.suspended_at).toISOString(),
      reactivationRequestedBy: row.reactivation_requested_by ?? null,
      reactivationRequestedAt: row.reactivation_requested_at ? new Date(row.reactivation_requested_at).toISOString() : null,
      reactivationReason: row.reactivation_reason ?? null,
      reactivatedBy: row.reactivated_by ?? null,
      reactivatedAt: row.reactivated_at ? new Date(row.reactivated_at).toISOString() : null,
      version: Number(row.version || 1)
    };
  }

  public async startListening(): Promise<void> {
    if (this.listenerClient || typeof this.pool.connect !== 'function') return;
    try {
      const client = await this.pool.connect();
      const anyClient = client as any;
      if (typeof anyClient.on === 'function') {
        anyClient.on('notification', (msg: { channel?: string }) => {
          if (msg?.channel === EMERGENCY_NOTIFY_CHANNEL) {
            this.lastNotifyReceivedAt = Date.now();
            this.cachedActive = null;
          }
        });
      }
      await client.query(`LISTEN ${EMERGENCY_NOTIFY_CHANNEL}`);
      this.listenerClient = client;
    } catch {
      // Cache TTL fallback stays active
    }
  }

  public async stopListening(): Promise<void> {
    if (this.listenerClient) {
      try {
        await this.listenerClient.query(`UNLISTEN ${EMERGENCY_NOTIFY_CHANNEL}`).catch(() => {});
        this.listenerClient.release();
      } catch {
        // ignore cleanup errors
      }
      this.listenerClient = null;
    }
  }

  public getLastNotifyTimestamp(): number | null {
    return this.lastNotifyReceivedAt;
  }

  public invalidateCache(): void {
    this.cachedActive = null;
    this.lastCacheAt = 0;
  }

  private async getActiveSuspensions(forceFresh = false): Promise<SuspensionRecord[]> {
    const now = Date.now();
    if (!forceFresh && this.cachedActive && now - this.lastCacheAt < this.cacheTtlMs) {
      return this.cachedActive;
    }
    const res = await this.pool.query(
      `SELECT * FROM emergency_suspensions WHERE status IN ('ACTIVE','REACTIVATION_REQUESTED') ORDER BY suspended_at DESC`
    );
    const list = res.rows.map(r => this.mapRow(r));
    this.cachedActive = list;
    this.lastCacheAt = now;
    return list;
  }

  public async suspend(params: {
    scope: EmergencySuspensionScope;
    tenantId?: string | null;
    targetId: string;
    reason: string;
    incidentRef?: string;
    notes?: string;
    actorId: string;
    actorRoles: string[];
  }): Promise<SuspensionRecord> {
    const isPlatformAdmin = params.actorRoles.includes('SUPER_ADMIN') || params.actorRoles.includes('PLATFORM_ADMIN');
    if (params.scope === 'PLATFORM' && !isPlatformAdmin) {
      throw new Error('PLATFORM_ADMIN_REQUIRED: Apenas administradores globais da plataforma podem suspender toda a plataforma.');
    }
    if (params.scope !== 'PLATFORM' && !params.tenantId) {
      throw new Error('INSUFFICIENT_CONTEXT: tenantId é obrigatório para suspensões não globais.');
    }

    const id = `susp_${safeUUID()}`;
    const res = await this.pool.query(
      `INSERT INTO emergency_suspensions (
        id, scope, tenant_id, target_id, status, reason, incident_ref, notes, suspended_by, version
      ) VALUES ($1,$2,$3,$4,'ACTIVE',$5,$6,$7,$8,1)
      RETURNING *`,
      [
        id, params.scope, params.scope === 'PLATFORM' ? null : params.tenantId,
        params.targetId, params.reason, params.incidentRef ?? null, params.notes ?? null, params.actorId
      ]
    );
    this.invalidateCache();
    await this.pool.query(`SELECT pg_notify($1, $2)`, [
      EMERGENCY_NOTIFY_CHANNEL,
      JSON.stringify({ id, scope: params.scope, tenantId: params.tenantId ?? null, targetId: params.targetId, status: 'ACTIVE', at: Date.now() })
    ]).catch(() => {});
    return this.mapRow(res.rows[0]);
  }

  public async requestReactivation(params: {
    suspensionId: string;
    tenantId?: string | null;
    actorId: string;
    actorRoles: string[];
    reason: string;
  }): Promise<SuspensionRecord> {
    const isPlatformAdmin = params.actorRoles.includes('SUPER_ADMIN') || params.actorRoles.includes('PLATFORM_ADMIN');
    const cur = await this.pool.query(`SELECT * FROM emergency_suspensions WHERE id = $1`, [params.suspensionId]);
    if (!cur.rows.length) throw new Error('SUSPENSION_NOT_FOUND');
    const row = cur.rows[0];
    if (row.scope === 'PLATFORM' && !isPlatformAdmin) {
      throw new Error('PLATFORM_ADMIN_REQUIRED: Apenas administrador global pode solicitar reactivação da plataforma.');
    }
    if (row.tenant_id && params.tenantId && row.tenant_id !== params.tenantId && !isPlatformAdmin) {
      throw new Error('CROSS_TENANT_FORBIDDEN');
    }

    const upd = await this.pool.query(
      `UPDATE emergency_suspensions
       SET status = 'REACTIVATION_REQUESTED', reactivation_requested_by = $1,
           reactivation_requested_at = NOW(), reactivation_reason = $2,
           version = version + 1, updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [params.actorId, params.reason, params.suspensionId]
    );
    this.invalidateCache();
    await this.pool.query(`SELECT pg_notify($1, $2)`, [
      EMERGENCY_NOTIFY_CHANNEL,
      JSON.stringify({ id: params.suspensionId, status: 'REACTIVATION_REQUESTED', at: Date.now() })
    ]).catch(() => {});
    return this.mapRow(upd.rows[0]);
  }

  public async authorizeReactivation(params: {
    suspensionId: string;
    tenantId?: string | null;
    actorId: string;
    actorRoles: string[];
    reason?: string;
  }): Promise<SuspensionRecord> {
    const isPlatformAdmin = params.actorRoles.includes('SUPER_ADMIN') || params.actorRoles.includes('PLATFORM_ADMIN');
    const isTenantAdmin = params.actorRoles.includes('ADMIN');
    if (!isPlatformAdmin && !isTenantAdmin) {
      throw new Error('INSUFFICIENT_PERMISSIONS: Permissão administrativa obrigatória para reactivar.');
    }

    const cur = await this.pool.query(`SELECT * FROM emergency_suspensions WHERE id = $1`, [params.suspensionId]);
    if (!cur.rows.length) throw new Error('SUSPENSION_NOT_FOUND');
    const row = cur.rows[0];
    if (row.scope === 'PLATFORM' && !isPlatformAdmin) {
      throw new Error('PLATFORM_ADMIN_REQUIRED: Reactivação global exige competência de plataforma.');
    }
    if (row.tenant_id && params.tenantId && row.tenant_id !== params.tenantId && !isPlatformAdmin) {
      throw new Error('CROSS_TENANT_FORBIDDEN');
    }

    const upd = await this.pool.query(
      `UPDATE emergency_suspensions
       SET status = 'REACTIVATED', reactivated_by = $1, reactivated_at = NOW(),
           reactivation_reason = COALESCE($2, reactivation_reason),
           version = version + 1, updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [params.actorId, params.reason ?? null, params.suspensionId]
    );
    this.invalidateCache();
    await this.pool.query(`SELECT pg_notify($1, $2)`, [
      EMERGENCY_NOTIFY_CHANNEL,
      JSON.stringify({ id: params.suspensionId, status: 'REACTIVATED', at: Date.now() })
    ]).catch(() => {});
    return this.mapRow(upd.rows[0]);
  }

  public async checkBlocked(ctx: SuspensionCheckContext, forceFresh = false): Promise<{
    blocked: boolean;
    suspension?: SuspensionRecord;
  }> {
    const active = await this.getActiveSuspensions(forceFresh);
    for (const s of active) {
      if (s.scope === 'PLATFORM') {
        return { blocked: true, suspension: s };
      }
      if (!ctx.tenantId || s.tenantId !== ctx.tenantId) continue;
      if (s.scope === 'TENANT') return { blocked: true, suspension: s };
      if (s.scope === 'EMPLOYEE' && ctx.roleKey && (s.targetId === ctx.roleKey || s.targetId === '*')) return { blocked: true, suspension: s };
      if (s.scope === 'DEPARTMENT' && ctx.department && (s.targetId === ctx.department || s.targetId === '*')) return { blocked: true, suspension: s };
      if (s.scope === 'TOOL' && ctx.toolKey && (s.targetId === ctx.toolKey || s.targetId === '*')) return { blocked: true, suspension: s };
      if (s.scope === 'INTEGRATION' && ctx.integrationId && (s.targetId === ctx.integrationId || s.targetId === '*')) return { blocked: true, suspension: s };
      if (s.scope === 'OPERATION_TYPE' && ctx.operationType && (s.targetId === ctx.operationType || s.targetId === '*')) return { blocked: true, suspension: s };
      if (s.scope === 'AUTOMATION' && ctx.automationId && (s.targetId === ctx.automationId || s.targetId === '*')) return { blocked: true, suspension: s };
    }
    return { blocked: false };
  }

  public async listSuspensions(params: { tenantId?: string | null; isPlatformAdmin?: boolean; includeHistory?: boolean }): Promise<SuspensionRecord[]> {
    const statusClause = params.includeHistory ? '1=1' : `status IN ('ACTIVE','REACTIVATION_REQUESTED')`;
    if (params.isPlatformAdmin && !params.tenantId) {
      const res = await this.pool.query(`SELECT * FROM emergency_suspensions WHERE ${statusClause} ORDER BY suspended_at DESC`);
      return res.rows.map(r => this.mapRow(r));
    }
    const res = await this.pool.query(
      `SELECT * FROM emergency_suspensions WHERE ${statusClause} AND (scope = 'PLATFORM' OR tenant_id = $1) ORDER BY suspended_at DESC`,
      [params.tenantId || '']
    );
    return res.rows.map(r => this.mapRow(r));
  }
}
