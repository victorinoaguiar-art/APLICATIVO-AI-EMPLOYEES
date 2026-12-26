import type {
  ApprovalStatus,
  PgPoolLike,
  PgClientLike,
  RiskLevel,
  AutonomyLevel
} from '@ai-employee/shared';
import { safeUUID } from '@ai-employee/shared';
import { SnapshotHasher, type OperationBindingPayload } from '@ai-employee/policies';

export type ApprovalMode = 'SIMPLE' | 'DUAL' | 'SEQUENTIAL' | 'SINGLE_OWNER_CONFIRMED';

export type ApprovalDecisionAction =
  | 'APPROVED'
  | 'REJECTED'
  | 'CLARIFICATION_REQUESTED'
  | 'RETURNED_FOR_CORRECTION'
  | 'FORWARDED'
  | 'CANCELLED'
  | 'REVOKED'
  | 'SELF_CONFIRMED_NOT_INDEPENDENT';

const VALID_TRANSITIONS: Record<ApprovalStatus, Set<ApprovalStatus>> = {
  DRAFT: new Set(['PENDING', 'CANCELLED']),
  PENDING: new Set(['PARTIALLY_APPROVED', 'APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'REVOKED', 'MODIFIED', 'SUSPENDED', 'PENDING']),
  PARTIALLY_APPROVED: new Set(['PARTIALLY_APPROVED', 'APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'REVOKED', 'SUSPENDED']),
  APPROVED: new Set(['EXECUTING', 'REVOKED', 'EXPIRED', 'CANCELLED', 'SUSPENDED']),
  MODIFIED: new Set(['PENDING', 'CANCELLED']),
  REJECTED: new Set([]),
  EXPIRED: new Set([]),
  CANCELLED: new Set([]),
  REVOKED: new Set([]),
  EXECUTING: new Set(['EXECUTED', 'FAILED', 'SUSPENDED', 'RECONCILIATION_REQUIRED']),
  EXECUTED: new Set([]),
  FAILED: new Set(['PENDING', 'RECONCILIATION_REQUIRED', 'CANCELLED']),
  SUSPENDED: new Set(['PENDING', 'APPROVED', 'CANCELLED', 'REVOKED', 'RECONCILIATION_REQUIRED']),
  RECONCILIATION_REQUIRED: new Set(['EXECUTED', 'FAILED', 'CANCELLED'])
};

export interface CreateApprovalRequestInput {
  tenantId: string;
  taskId?: string;
  employeeId?: string;
  roleKey: string;
  department?: string;
  requestedBy: string;
  operationType: string;
  toolKey?: string;
  requestedAction: string;
  resourceRef?: string;
  beneficiary?: string;
  recipient?: string;
  sourceAccount?: string;
  destinationAccount?: string;
  documentId?: string;
  documentVersion?: string;
  purpose?: string;
  conditions?: Record<string, unknown>;
  amountCentimos?: bigint | number | string | null;
  currency?: string;
  riskLevel: RiskLevel;
  autonomyLevel?: AutonomyLevel;
  policyKey: string;
  policyVersion?: string;
  approvalMode?: ApprovalMode;
  requiredApprovals?: number;
  payload?: Record<string, unknown>;
  evidence?: Record<string, unknown>;
  reason: string;
  consequences?: string;
  idempotencyKey?: string;
  reservationId?: string;
  expiresAt?: string;
  correlationId?: string;
  initialStatus?: 'DRAFT' | 'PENDING';
}

export interface PersistentApprovalRecord {
  id: string;
  tenantId: string;
  taskId: string | null;
  employeeId: string | null;
  roleKey: string;
  department: string | null;
  requestedBy: string;
  operationType: string;
  toolKey: string | null;
  requestedAction: string;
  resourceRef: string | null;
  beneficiary: string | null;
  recipient: string | null;
  sourceAccount: string | null;
  destinationAccount: string | null;
  documentId: string | null;
  documentVersion: string | null;
  purpose: string | null;
  conditions: Record<string, unknown>;
  amountCentimos: string | null;
  currency: string;
  riskLevel: string;
  autonomyLevel: string | null;
  policyKey: string;
  policyVersion: string;
  approvalMode: ApprovalMode;
  requiredApprovals: number;
  currentApprovals: number;
  snapshotHash: string;
  payload: Record<string, unknown>;
  evidence: Record<string, unknown>;
  reason: string;
  consequences: string | null;
  status: ApprovalStatus;
  idempotencyKey: string | null;
  reservationId: string | null;
  expiresAt: string | null;
  decidedAt: string | null;
  executedAt: string | null;
  forwardedTo: string | null;
  clarificationNote: string | null;
  correlationId: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface DecideApprovalInput {
  approvalId: string;
  tenantId: string;
  actorId: string;
  actorRole?: string;
  action: ApprovalDecisionAction;
  note?: string;
  forwardedTo?: string;
  delegationId?: string;
  allowSingleOwnerSelfConfirm?: boolean;
}

export class PersistentApprovalService {
  private pool: PgPoolLike;

  constructor(pool: PgPoolLike) {
    if (!pool) {
      throw new Error('POSTGRES_REQUIRED: PersistentApprovalService strictly requires a real PostgreSQL pool.');
    }
    this.pool = pool;
  }

  private async withTx<T>(fn: (client: PgClientLike) => Promise<T>): Promise<T> {
    if (typeof this.pool.connect !== 'function') {
      throw new Error('POSTGRES_TX_REQUIRED: Pool does not support transactional clients (connect()).');
    }
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  private mapRow(row: Record<string, any>): PersistentApprovalRecord {
    return {
      id: String(row.id),
      tenantId: String(row.tenant_id),
      taskId: row.task_id ?? null,
      employeeId: row.employee_id ?? null,
      roleKey: String(row.role_key),
      department: row.department ?? null,
      requestedBy: String(row.requested_by),
      operationType: String(row.operation_type),
      toolKey: row.tool_key ?? null,
      requestedAction: String(row.requested_action),
      resourceRef: row.resource_ref ?? null,
      beneficiary: row.beneficiary ?? null,
      recipient: row.recipient ?? null,
      sourceAccount: row.source_account ?? null,
      destinationAccount: row.destination_account ?? null,
      documentId: row.document_id ?? null,
      documentVersion: row.document_version ?? null,
      purpose: row.purpose ?? null,
      conditions: row.conditions_json || {},
      amountCentimos: row.amount_centimos !== null && row.amount_centimos !== undefined ? String(row.amount_centimos) : null,
      currency: String(row.currency || 'AOA').trim(),
      riskLevel: String(row.risk_level),
      autonomyLevel: row.autonomy_level ?? null,
      policyKey: String(row.policy_key),
      policyVersion: String(row.policy_version || '1.0.0'),
      approvalMode: row.approval_mode as ApprovalMode,
      requiredApprovals: Number(row.required_approvals || 1),
      currentApprovals: Number(row.current_approvals || 0),
      snapshotHash: String(row.snapshot_hash),
      payload: row.payload_json || {},
      evidence: row.evidence_json || {},
      reason: String(row.reason),
      consequences: row.consequences ?? null,
      status: row.status as ApprovalStatus,
      idempotencyKey: row.idempotency_key ?? null,
      reservationId: row.reservation_id ?? null,
      expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
      decidedAt: row.decided_at ? new Date(row.decided_at).toISOString() : null,
      executedAt: row.executed_at ? new Date(row.executed_at).toISOString() : null,
      forwardedTo: row.forwarded_to ?? null,
      clarificationNote: row.clarification_note ?? null,
      correlationId: row.correlation_id ?? null,
      version: Number(row.version || 1),
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString()
    };
  }

  public computeBindingHash(input: OperationBindingPayload): string {
    return SnapshotHasher.hashOperationBinding(input);
  }

  public async createRequest(input: CreateApprovalRequestInput): Promise<{ record: PersistentApprovalRecord; replayed: boolean }> {
    if (!input.tenantId || !input.requestedBy || !input.roleKey || !input.operationType) {
      throw new Error('INSUFFICIENT_CONTEXT: tenantId, requestedBy, roleKey and operationType are mandatory.');
    }

    const amountCentimos =
      input.amountCentimos === undefined || input.amountCentimos === null
        ? null
        : BigInt(String(input.amountCentimos));
    if (amountCentimos !== null && amountCentimos < 0n) {
      throw new Error('INVALID_AMOUNT: amountCentimos cannot be negative.');
    }

    const currency = (input.currency || 'AOA').toUpperCase();
    const policyVersion = input.policyVersion || '2.0.0-ae01.1';
    const approvalMode: ApprovalMode = input.approvalMode || (input.requiredApprovals && input.requiredApprovals >= 2 ? 'DUAL' : 'SIMPLE');
    const requiredApprovals =
      approvalMode === 'DUAL' || approvalMode === 'SEQUENTIAL'
        ? Math.max(2, input.requiredApprovals || 2)
        : Math.max(1, input.requiredApprovals || 1);

    const snapshotHash = this.computeBindingHash({
      organizationId: input.tenantId,
      employeeId: input.employeeId,
      roleKey: input.roleKey,
      requestedBy: input.requestedBy,
      beneficiary: input.beneficiary ?? null,
      recipient: input.recipient ?? null,
      amountCentimos: amountCentimos !== null ? amountCentimos.toString() : null,
      currency,
      sourceAccount: input.sourceAccount ?? null,
      destinationAccount: input.destinationAccount ?? null,
      documentId: input.documentId ?? null,
      documentVersion: input.documentVersion ?? null,
      purpose: input.purpose ?? null,
      conditions: input.conditions ?? {},
      policyVersion,
      toolKey: input.toolKey ?? null,
      operation: input.operationType,
      arguments: input.payload ?? {}
    });

    return this.withTx(async client => {
      if (input.idempotencyKey) {
        const existing = await client.query(
          `SELECT * FROM approval_requests WHERE tenant_id = $1 AND idempotency_key = $2`,
          [input.tenantId, input.idempotencyKey]
        );
        if (existing.rows.length > 0) {
          const rec = this.mapRow(existing.rows[0]);
          if (rec.snapshotHash !== snapshotHash) {
            throw new Error('IDEMPOTENCY_KEY_PAYLOAD_CONFLICT: Reused idempotency key with different operation payload.');
          }
          return { record: rec, replayed: true };
        }
      }

      const id = `appr_${safeUUID()}`;
      const status: ApprovalStatus = input.initialStatus === 'DRAFT' ? 'DRAFT' : 'PENDING';
      const ins = await client.query(
        `INSERT INTO approval_requests (
          id, tenant_id, task_id, employee_id, role_key, department, requested_by,
          operation_type, tool_key, requested_action, resource_ref, beneficiary, recipient,
          source_account, destination_account, document_id, document_version, purpose,
          conditions_json, amount_centimos, currency, risk_level, autonomy_level,
          policy_key, policy_version, approval_mode, required_approvals, current_approvals,
          snapshot_hash, payload_json, evidence_json, reason, consequences, status,
          idempotency_key, reservation_id, expires_at, correlation_id, version
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,
          $8,$9,$10,$11,$12,$13,
          $14,$15,$16,$17,$18,
          $19::jsonb,$20,$21,$22,$23,
          $24,$25,$26,$27,0,
          $28,$29::jsonb,$30::jsonb,$31,$32,$33,
          $34,$35,$36,$37,1
        ) RETURNING *`,
        [
          id, input.tenantId, input.taskId ?? null, input.employeeId ?? null, input.roleKey,
          input.department ?? null, input.requestedBy, input.operationType, input.toolKey ?? null,
          input.requestedAction, input.resourceRef ?? null, input.beneficiary ?? null, input.recipient ?? null,
          input.sourceAccount ?? null, input.destinationAccount ?? null, input.documentId ?? null,
          input.documentVersion ?? null, input.purpose ?? null, JSON.stringify(input.conditions ?? {}),
          amountCentimos !== null ? amountCentimos.toString() : null, currency, input.riskLevel,
          input.autonomyLevel ?? null, input.policyKey, policyVersion, approvalMode, requiredApprovals,
          snapshotHash, JSON.stringify(input.payload ?? {}), JSON.stringify(input.evidence ?? {}),
          input.reason, input.consequences ?? null, status, input.idempotencyKey ?? null,
          input.reservationId ?? null, input.expiresAt ?? null, input.correlationId ?? null
        ]
      );

      await client.query(
        `INSERT INTO approval_events (id, approval_id, tenant_id, event_type, from_status, to_status, actor_id, reason, metadata_json)
         VALUES ($1,$2,$3,$4,NULL,$5,$6,$7,$8::jsonb)`,
        [
          `apev_${safeUUID()}`, id, input.tenantId, 'CREATED', status, input.requestedBy,
          input.reason, JSON.stringify({ snapshotHash, amountCentimos: amountCentimos?.toString() ?? null, currency })
        ]
      );

      return { record: this.mapRow(ins.rows[0]), replayed: false };
    });
  }

  public async getRequestWithHistory(approvalId: string, tenantId: string): Promise<{
    request: PersistentApprovalRecord;
    decisions: Array<Record<string, any>>;
    events: Array<Record<string, any>>;
  } | null> {
    const res = await this.pool.query(
      `SELECT * FROM approval_requests WHERE id = $1 AND tenant_id = $2`,
      [approvalId, tenantId]
    );
    if (!res.rows.length) return null;
    const decisions = await this.pool.query(
      `SELECT * FROM approval_decisions WHERE approval_id = $1 AND tenant_id = $2 ORDER BY created_at ASC`,
      [approvalId, tenantId]
    );
    const events = await this.pool.query(
      `SELECT * FROM approval_events WHERE approval_id = $1 AND tenant_id = $2 ORDER BY created_at ASC`,
      [approvalId, tenantId]
    );
    return {
      request: this.mapRow(res.rows[0]),
      decisions: decisions.rows,
      events: events.rows
    };
  }

  public async listRequests(params: {
    tenantId: string;
    status?: string;
    department?: string;
    roleKey?: string;
    riskLevel?: string;
    operationType?: string;
    approverId?: string;
    minAmountCentimos?: string;
    maxAmountCentimos?: string;
    fromDate?: string;
    toDate?: string;
    q?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ total: number; page: number; pageSize: number; items: PersistentApprovalRecord[] }> {
    const clauses: string[] = ['ar.tenant_id = $1'];
    const values: unknown[] = [params.tenantId];
    let idx = 2;

    if (params.status) {
      const statuses = params.status.split(',').map(s => s.trim()).filter(Boolean);
      if (statuses.length > 0) {
        clauses.push(`ar.status = ANY($${idx++}::text[])`);
        values.push(statuses);
      }
    }
    if (params.department) {
      clauses.push(`ar.department = $${idx++}`);
      values.push(params.department);
    }
    if (params.roleKey) {
      clauses.push(`ar.role_key = $${idx++}`);
      values.push(params.roleKey);
    }
    if (params.riskLevel) {
      clauses.push(`ar.risk_level = $${idx++}`);
      values.push(params.riskLevel);
    }
    if (params.operationType) {
      clauses.push(`ar.operation_type = $${idx++}`);
      values.push(params.operationType);
    }
    if (params.minAmountCentimos) {
      clauses.push(`ar.amount_centimos >= $${idx++}::bigint`);
      values.push(params.minAmountCentimos);
    }
    if (params.maxAmountCentimos) {
      clauses.push(`ar.amount_centimos <= $${idx++}::bigint`);
      values.push(params.maxAmountCentimos);
    }
    if (params.fromDate) {
      clauses.push(`ar.created_at >= $${idx++}::timestamptz`);
      values.push(params.fromDate);
    }
    if (params.toDate) {
      clauses.push(`ar.created_at <= $${idx++}::timestamptz`);
      values.push(params.toDate);
    }
    if (params.approverId) {
      clauses.push(`EXISTS (SELECT 1 FROM approval_decisions ad WHERE ad.approval_id = ar.id AND ad.approver_id = $${idx++})`);
      values.push(params.approverId);
    }
    if (params.q && params.q.trim()) {
      clauses.push(`(ar.requested_action ILIKE $${idx} OR ar.beneficiary ILIKE $${idx} OR ar.reason ILIKE $${idx} OR ar.role_key ILIKE $${idx})`);
      values.push(`%${params.q.trim()}%`);
      idx++;
    }

    const where = clauses.join(' AND ');
    const page = Math.max(1, Number(params.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(params.pageSize || 25)));
    const offset = (page - 1) * pageSize;

    const countRes = await this.pool.query(`SELECT COUNT(*)::int AS total FROM approval_requests ar WHERE ${where}`, values);
    const rowsRes = await this.pool.query(
      `SELECT ar.* FROM approval_requests ar WHERE ${where} ORDER BY ar.created_at DESC LIMIT $${idx++} OFFSET $${idx++}`,
      [...values, pageSize, offset]
    );
    return {
      total: Number(countRes.rows[0]?.total || 0),
      page,
      pageSize,
      items: rowsRes.rows.map(r => this.mapRow(r))
    };
  }

  public async decide(input: DecideApprovalInput): Promise<PersistentApprovalRecord> {
    return this.withTx(async client => {
      const res = await client.query(
        `SELECT * FROM approval_requests WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
        [input.approvalId, input.tenantId]
      );
      if (!res.rows.length) {
        throw new Error('APPROVAL_NOT_FOUND: Approval request does not exist in this organization.');
      }
      const req = this.mapRow(res.rows[0]);

      // Check expiration before deciding
      if (req.expiresAt && new Date(req.expiresAt).getTime() < Date.now() && (req.status === 'PENDING' || req.status === 'PARTIALLY_APPROVED')) {
        await client.query(
          `UPDATE approval_requests SET status = 'EXPIRED', version = version + 1, updated_at = NOW() WHERE id = $1`,
          [req.id]
        );
        await client.query(
          `INSERT INTO approval_events (id, approval_id, tenant_id, event_type, from_status, to_status, actor_id, reason)
           VALUES ($1,$2,$3,'EXPIRED',$4,'EXPIRED','system','Prazo de aprovação expirado.')`,
          [`apev_${safeUUID()}`, req.id, req.tenantId, req.status]
        );
        throw new Error('APPROVAL_EXPIRED: Prazo de validade da aprovação expirou.');
      }

      // Segregation of duties & delegation validation
      const isApprovalVote = input.action === 'APPROVED' || input.action === 'SELF_CONFIRMED_NOT_INDEPENDENT';
      let isIndependent = true;
      if (isApprovalVote && input.actorId === req.requestedBy) {
        if (input.action === 'SELF_CONFIRMED_NOT_INDEPENDENT' && input.allowSingleOwnerSelfConfirm && req.approvalMode === 'SINGLE_OWNER_CONFIRMED') {
          isIndependent = false;
        } else {
          throw new Error('SELF_APPROVAL_FORBIDDEN: O solicitante não pode aprovar a própria operação.');
        }
      }

      if (input.delegationId) {
        const delRes = await client.query(
          `SELECT * FROM approval_delegations
           WHERE id = $1 AND tenant_id = $2 AND delegate_id = $3 AND status = 'ACTIVE'
             AND starts_at <= NOW() AND ends_at >= NOW()`,
          [input.delegationId, input.tenantId, input.actorId]
        );
        if (!delRes.rows.length) {
          throw new Error('DELEGATION_INVALID: Delegação inexistente, revogada ou expirada.');
        }
        const del = delRes.rows[0];
        const maxAmt = BigInt(String(del.max_amount_centimos || 0));
        const opAmt = req.amountCentimos ? BigInt(req.amountCentimos) : 0n;
        if (opAmt > maxAmt) {
          throw new Error('DELEGATION_AMOUNT_EXCEEDED: Valor da operação excede o limite da delegação.');
        }
        const scopes: string[] = Array.isArray(del.scopes_json) ? del.scopes_json : [];
        if (scopes.length > 0 && !scopes.includes('*') && !scopes.includes(req.operationType)) {
          throw new Error('DELEGATION_SCOPE_EXCEEDED: Delegação não abrange este tipo de operação.');
        }
      }

      let nextStatus: ApprovalStatus = req.status;
      let currentApprovals = req.currentApprovals;
      let decidedAt = req.decidedAt;
      let forwardedTo = req.forwardedTo;
      let clarificationNote = req.clarificationNote;

      if (isApprovalVote) {
        if (req.status !== 'PENDING' && req.status !== 'PARTIALLY_APPROVED') {
          throw new Error(`INVALID_STATE_TRANSITION: Cannot approve request in status '${req.status}'.`);
        }
        // Duplicate vote guard (also enforced by DB unique index)
        const dup = await client.query(
          `SELECT 1 FROM approval_decisions
           WHERE approval_id = $1 AND approver_id = $2 AND decision IN ('APPROVED', 'SELF_CONFIRMED_NOT_INDEPENDENT')`,
          [req.id, input.actorId]
        );
        if (dup.rows.length > 0) {
          throw new Error('DUPLICATE_APPROVAL_BLOCKED: Este aprovador já registou aprovação neste pedido.');
        }
        currentApprovals += 1;
        nextStatus = currentApprovals >= req.requiredApprovals ? 'APPROVED' : 'PARTIALLY_APPROVED';
        decidedAt = new Date().toISOString();
      } else if (input.action === 'REJECTED') {
        nextStatus = 'REJECTED';
        decidedAt = new Date().toISOString();
      } else if (input.action === 'CANCELLED') {
        nextStatus = 'CANCELLED';
        decidedAt = new Date().toISOString();
      } else if (input.action === 'REVOKED') {
        nextStatus = 'REVOKED';
        decidedAt = new Date().toISOString();
      } else if (input.action === 'CLARIFICATION_REQUESTED' || input.action === 'RETURNED_FOR_CORRECTION') {
        nextStatus = 'PENDING';
        clarificationNote = input.note || 'Esclarecimento solicitado.';
      } else if (input.action === 'FORWARDED') {
        nextStatus = 'PENDING';
        forwardedTo = input.forwardedTo || null;
      }

      if (!VALID_TRANSITIONS[req.status]?.has(nextStatus)) {
        throw new Error(`INVALID_STATE_TRANSITION: Transition '${req.status}' -> '${nextStatus}' is forbidden.`);
      }

      await client.query(
        `INSERT INTO approval_decisions (
          id, approval_id, tenant_id, approver_id, approver_role, delegation_id, step_order, decision, note, is_independent
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          `apdec_${safeUUID()}`, req.id, req.tenantId, input.actorId, input.actorRole ?? null,
          input.delegationId ?? null, currentApprovals || 1, input.action, input.note ?? null, isIndependent
        ]
      );

      const upd = await client.query(
        `UPDATE approval_requests
         SET status = $1, current_approvals = $2, decided_at = $3, forwarded_to = $4,
             clarification_note = $5, version = version + 1, updated_at = NOW()
         WHERE id = $6 AND version = $7
         RETURNING *`,
        [nextStatus, currentApprovals, decidedAt, forwardedTo, clarificationNote, req.id, req.version]
      );
      if (!upd.rows.length) {
        throw new Error('CONCURRENCY_CONFLICT: Approval request was modified concurrently.');
      }

      await client.query(
        `INSERT INTO approval_events (id, approval_id, tenant_id, event_type, from_status, to_status, actor_id, reason, metadata_json)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
        [
          `apev_${safeUUID()}`, req.id, req.tenantId, input.action, req.status, nextStatus,
          input.actorId, input.note ?? input.action, JSON.stringify({ isIndependent, currentApprovals, requiredApprovals: req.requiredApprovals })
        ]
      );

      return this.mapRow(upd.rows[0]);
    });
  }

  public async verifyBindingMatches(
    approvalId: string,
    tenantId: string,
    binding: OperationBindingPayload
  ): Promise<{ valid: boolean; reason?: string; record?: PersistentApprovalRecord }> {
    const res = await this.pool.query(
      `SELECT * FROM approval_requests WHERE id = $1 AND tenant_id = $2`,
      [approvalId, tenantId]
    );
    if (!res.rows.length) {
      return { valid: false, reason: 'APPROVAL_NOT_FOUND' };
    }
    const rec = this.mapRow(res.rows[0]);
    if (rec.status !== 'APPROVED') {
      return { valid: false, reason: `APPROVAL_NOT_APPROVED: current status is ${rec.status}`, record: rec };
    }
    if (rec.expiresAt && new Date(rec.expiresAt).getTime() < Date.now()) {
      return { valid: false, reason: 'APPROVAL_EXPIRED', record: rec };
    }
    const ok = SnapshotHasher.verifyOperationBinding(binding, rec.snapshotHash);
    if (!ok) {
      return {
        valid: false,
        reason: 'APPROVED_SNAPSHOT_MISMATCH: Conteúdo, valor, beneficiário ou documento foi alterado após aprovação.',
        record: rec
      };
    }
    return { valid: true, record: rec };
  }

  public async claimIdempotentExecution(params: {
    tenantId: string;
    idempotencyKey: string;
    payloadHash: string;
    approvalId?: string;
    taskId?: string;
    roleKey?: string;
    operationType: string;
    startedBy: string;
  }): Promise<{ claimed: boolean; replayed: boolean; execution: Record<string, any> }> {
    return this.withTx(async client => {
      const existing = await client.query(
        `SELECT * FROM operation_executions WHERE tenant_id = $1 AND idempotency_key = $2 FOR UPDATE`,
        [params.tenantId, params.idempotencyKey]
      );
      if (existing.rows.length > 0) {
        const row = existing.rows[0];
        if (row.payload_hash !== params.payloadHash) {
          throw new Error('IDEMPOTENCY_KEY_PAYLOAD_CONFLICT: Chave de idempotência reutilizada com payload diferente.');
        }
        return { claimed: false, replayed: true, execution: row };
      }

      if (params.approvalId) {
        const appr = await client.query(
          `SELECT status FROM approval_requests WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [params.approvalId, params.tenantId]
        );
        if (!appr.rows.length) {
          throw new Error('APPROVAL_NOT_FOUND');
        }
        if (appr.rows[0].status !== 'APPROVED') {
          throw new Error(`EXECUTION_BLOCKED_BY_APPROVAL_STATUS: ${appr.rows[0].status}`);
        }
        await client.query(
          `UPDATE approval_requests SET status = 'EXECUTING', version = version + 1, updated_at = NOW() WHERE id = $1`,
          [params.approvalId]
        );
        await client.query(
          `INSERT INTO approval_events (id, approval_id, tenant_id, event_type, from_status, to_status, actor_id, reason)
           VALUES ($1,$2,$3,'EXECUTION_STARTED','APPROVED','EXECUTING',$4,'Execução iniciada com chave idempotente.')`,
          [`apev_${safeUUID()}`, params.approvalId, params.tenantId, params.startedBy]
        );
      }

      const id = `opex_${safeUUID()}`;
      const ins = await client.query(
        `INSERT INTO operation_executions (
          id, tenant_id, idempotency_key, payload_hash, approval_id, task_id, role_key,
          operation_type, status, started_by, version
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'EXECUTING',$9,1)
        RETURNING *`,
        [
          id, params.tenantId, params.idempotencyKey, params.payloadHash,
          params.approvalId ?? null, params.taskId ?? null, params.roleKey ?? null,
          params.operationType, params.startedBy
        ]
      );
      return { claimed: true, replayed: false, execution: ins.rows[0] };
    });
  }

  public async completeExecution(params: {
    executionId: string;
    tenantId: string;
    status: 'EXECUTED' | 'FAILED' | 'SUSPENDED' | 'RECONCILIATION_REQUIRED';
    result?: Record<string, unknown>;
    errorMessage?: string;
    externalRef?: string;
    actorId: string;
  }): Promise<Record<string, any>> {
    return this.withTx(async client => {
      const upd = await client.query(
        `UPDATE operation_executions
         SET status = $1, result_json = $2::jsonb, error_message = $3, external_ref = $4,
             completed_at = CASE WHEN $1 IN ('EXECUTED','FAILED') THEN NOW() ELSE completed_at END,
             version = version + 1, updated_at = NOW()
         WHERE id = $5 AND tenant_id = $6
         RETURNING *`,
        [
          params.status, JSON.stringify(params.result ?? {}), params.errorMessage ?? null,
          params.externalRef ?? null, params.executionId, params.tenantId
        ]
      );
      if (!upd.rows.length) throw new Error('EXECUTION_NOT_FOUND');
      const row = upd.rows[0];
      if (row.approval_id) {
        await client.query(
          `UPDATE approval_requests
           SET status = $1, executed_at = CASE WHEN $1 = 'EXECUTED' THEN NOW() ELSE executed_at END,
               version = version + 1, updated_at = NOW()
           WHERE id = $2 AND tenant_id = $3`,
          [params.status, row.approval_id, params.tenantId]
        );
        await client.query(
          `INSERT INTO approval_events (id, approval_id, tenant_id, event_type, from_status, to_status, actor_id, reason)
           VALUES ($1,$2,$3,$4,'EXECUTING',$5,$6,$7)`,
          [
            `apev_${safeUUID()}`, row.approval_id, params.tenantId, `EXECUTION_${params.status}`,
            params.status, params.actorId, params.errorMessage || `Estado final: ${params.status}`
          ]
        );
      }
      return row;
    });
  }

  public async createDelegation(params: {
    tenantId: string;
    delegatorId: string;
    delegateId: string;
    department?: string;
    scopes: string[];
    maxAmountCentimos: string | number | bigint;
    currency?: string;
    startsAt: string;
    endsAt: string;
    reason: string;
  }): Promise<Record<string, any>> {
    if (params.delegatorId === params.delegateId) {
      throw new Error('SELF_DELEGATION_FORBIDDEN: Não é possível delegar para si próprio.');
    }
    const res = await this.pool.query(
      `INSERT INTO approval_delegations (
        id, tenant_id, delegator_id, delegate_id, department, scopes_json,
        max_amount_centimos, currency, starts_at, ends_at, reason, status
      ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,'ACTIVE')
      RETURNING *`,
      [
        `apdel_${safeUUID()}`, params.tenantId, params.delegatorId, params.delegateId,
        params.department ?? null, JSON.stringify(params.scopes || []),
        String(params.maxAmountCentimos || 0), (params.currency || 'AOA').toUpperCase(),
        params.startsAt, params.endsAt, params.reason
      ]
    );
    return res.rows[0];
  }

  public async revokeDelegation(delegationId: string, tenantId: string, actorId: string): Promise<Record<string, any>> {
    const res = await this.pool.query(
      `UPDATE approval_delegations
       SET status = 'REVOKED', revoked_by = $1, revoked_at = NOW()
       WHERE id = $2 AND tenant_id = $3
       RETURNING *`,
      [actorId, delegationId, tenantId]
    );
    if (!res.rows.length) throw new Error('DELEGATION_NOT_FOUND');
    return res.rows[0];
  }
}
