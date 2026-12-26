import { randomUUID } from 'node:crypto';
import {
  DatabaseDriver,
  formatOperationalStatusMessagePt,
  mapToOperationalTaskStatus,
  type AutonomyLevel,
  type RiskLevel
} from '@ai-employee/shared';
import {
  parseAmountToCentimos,
  formatCentimosKz,
  type ApprovalDecisionAction,
  type ApprovalMode,
  type PersistentApprovalRecord
} from '@ai-employee/approvals';
import { SnapshotHasher } from '@ai-employee/policies';
import { ensureSecurityControlReady, getSecurityControlServices } from '../routes/securityControlRoutes.js';

export interface CreateOperationalApprovalInput {
  tenantId: string;
  taskId: string;
  correlationId?: string;
  conversationId?: string;
  employeeId?: string;
  roleKey: string;
  department?: string;
  requestedBy: string;
  operationType: string;
  toolKey?: string;
  requestedAction: string;
  title?: string;
  instruction?: string;
  beneficiary?: string;
  recipient?: string;
  documentId?: string;
  documentVersion?: string;
  purpose?: string;
  amountCentimos?: bigint | number | string | null;
  currency?: string;
  riskLevel: RiskLevel;
  autonomyLevel?: AutonomyLevel;
  policyKey: string;
  approvalMode?: ApprovalMode;
  requiredApprovals?: number;
  payload?: Record<string, unknown>;
  requestedDelivery?: Record<string, unknown> | null;
  requestedDocumentIds?: string[];
  reason: string;
  idempotencyKey?: string;
  expiresAt?: string;
  sourceRoutineId?: string;
  revisionOfTaskId?: string;
  intakeId?: string;
  templateKey?: string;
  sections?: unknown;
  outputFormat?: string;
  isComplexDocument?: boolean;
}

export interface CreateOperationalApprovalResult {
  ok: boolean;
  limitExceeded?: boolean;
  limitReason?: string;
  approvalId?: string;
  reservationId?: string;
  correlationId: string;
  persistent: boolean;
  record?: PersistentApprovalRecord | Record<string, any>;
  statusMessagePt: string;
}

function isPgExpected(): boolean {
  const url = process.env.DATABASE_RUNTIME_URL || process.env.DATABASE_URL || '';
  return Boolean(url && /^postgres(ql)?:\/\//i.test(url));
}

export async function createOperationalApproval(
  input: CreateOperationalApprovalInput
): Promise<CreateOperationalApprovalResult> {
  const correlationId = input.correlationId || `corr_${randomUUID()}`;
  const db = DatabaseDriver.getInstance();
  const svc = getSecurityControlServices();
  const hasPg = svc.available && Boolean(svc.approvals) && Boolean(svc.limits);

  const parsedCentimos: bigint | null =
    input.amountCentimos !== undefined && input.amountCentimos !== null && input.amountCentimos !== ''
      ? typeof input.amountCentimos === 'bigint'
        ? input.amountCentimos
        : /^\d+$/.test(String(input.amountCentimos).trim())
          ? BigInt(String(input.amountCentimos).trim())
          : parseAmountToCentimos(input.amountCentimos)
      : null;
  const currency = (input.currency || 'AOA').toUpperCase();

  // Fail-closed: if PostgreSQL is configured via DATABASE_URL, NEVER fall back to RAM or bypass PG!
  if (isPgExpected() && !hasPg) {
    throw new Error('OPERATIONAL_PERSISTENCE_REQUIRED: PostgreSQL indisponível. Nenhuma aprovação em memória é permitida.');
  }

  if (hasPg && svc.approvals && svc.limits) {
    await ensureSecurityControlReady();

    let reservationIds: string[] = [];
    let primaryReservationId: string | undefined;

    if (parsedCentimos !== null && parsedCentimos > 0n) {
      const payloadHash = SnapshotHasher.hashOperationBinding({
        organizationId: input.tenantId,
        employeeId: input.employeeId ?? undefined,
        roleKey: input.roleKey,
        requestedBy: input.requestedBy,
        beneficiary: input.beneficiary ?? null,
        recipient: input.recipient ?? null,
        documentId: input.documentId ?? null,
        documentVersion: input.documentVersion ?? null,
        purpose: input.purpose ?? null,
        amountCentimos: parsedCentimos.toString(),
        currency,
        toolKey: input.toolKey ?? null,
        operation: input.operationType,
        arguments: input.payload || {}
      });

      const reserve = await svc.limits.reserveLimitAtomic({
        tenantId: input.tenantId,
        amountCentimos: parsedCentimos,
        currency,
        roleKey: input.roleKey,
        department: input.department,
        userId: input.requestedBy,
        operationType: input.operationType,
        beneficiary: input.beneficiary,
        taskId: input.taskId,
        idempotencyKey: input.idempotencyKey || `idemp_${input.taskId}`,
        payloadHash
      });

      if (!reserve.reserved) {
        return {
          ok: false,
          limitExceeded: true,
          limitReason: reserve.limitExceeded?.reason || 'O limite financeiro disponível é insuficiente.',
          correlationId,
          persistent: true,
          statusMessagePt: 'O limite financeiro disponível é insuficiente.'
        };
      }
      reservationIds = reserve.reservations.map(r => String(r.id));
      primaryReservationId = reservationIds[0];
    }

    const created = await svc.approvals.createRequest({
      tenantId: input.tenantId,
      taskId: input.taskId,
      employeeId: input.employeeId,
      roleKey: input.roleKey,
      department: input.department,
      requestedBy: input.requestedBy,
      operationType: input.operationType,
      toolKey: input.toolKey,
      requestedAction: input.requestedAction,
      beneficiary: input.beneficiary,
      recipient: input.recipient,
      documentId: input.documentId,
      documentVersion: input.documentVersion,
      purpose: input.purpose,
      amountCentimos: parsedCentimos !== null ? parsedCentimos.toString() : null,
      currency,
      riskLevel: input.riskLevel,
      autonomyLevel: input.autonomyLevel,
      policyKey: input.policyKey,
      approvalMode: input.approvalMode || 'SIMPLE',
      requiredApprovals: input.requiredApprovals || 1,
      payload: {
        ...(input.payload || {}),
        ...(input.instruction ? { instruction: input.instruction } : {}),
        ...(input.title ? { title: input.title } : {}),
        ...(input.requestedDocumentIds ? { requestedDocumentIds: input.requestedDocumentIds } : {}),
        ...(input.requestedDelivery ? { requestedDelivery: input.requestedDelivery } : {}),
        ...(input.revisionOfTaskId ? { revisionOfTaskId: input.revisionOfTaskId } : {}),
        ...(input.intakeId ? { intakeId: input.intakeId } : {}),
        ...(input.sourceRoutineId ? { sourceRoutineId: input.sourceRoutineId } : {}),
        ...(input.templateKey ? { templateKey: input.templateKey } : {}),
        ...(input.isComplexDocument ? { isComplexDocument: true } : {}),
        ...(input.outputFormat ? { outputFormat: input.outputFormat } : {})
      },
      evidence: {
        correlationId,
        conversationId: input.conversationId ?? null,
        title: input.title ?? null,
        instruction: input.instruction ?? null
      },
      reason: input.reason,
      idempotencyKey: input.idempotencyKey || `idemp_${input.taskId}`,
      reservationId: primaryReservationId,
      expiresAt: input.expiresAt,
      correlationId
    });

    for (const rid of reservationIds) {
      await svc.limits.linkReservationToApproval(input.tenantId, rid, created.record.id);
    }

    // Mirror lightweight index row in legacy 'approvals' collection for unified backward compatibility
    await db.insert('approvals', created.record.id, {
      id: created.record.id,
      tenantId: input.tenantId,
      organizationId: input.tenantId,
      taskId: input.taskId,
      correlationId,
      roleKey: input.roleKey,
      riskLevel: input.riskLevel,
      approvalPolicy: input.policyKey,
      title: input.title || input.requestedAction,
      instruction: input.instruction || input.requestedAction,
      beneficiary: input.beneficiary || null,
      documentId: input.documentId || null,
      purpose: input.purpose || null,
      amountCentimos: parsedCentimos !== null ? parsedCentimos.toString() : null,
      amountFormatted: parsedCentimos !== null ? formatCentimosKz(parsedCentimos) : null,
      currency,
      reservationId: primaryReservationId || null,
      requestedBy: input.requestedBy,
      requestedDelivery: input.requestedDelivery || null,
      requestedDocumentIds: input.requestedDocumentIds || [],
      ...(input.revisionOfTaskId ? { revisionOfTaskId: input.revisionOfTaskId } : {}),
      ...(input.intakeId ? { intakeId: input.intakeId } : {}),
      ...(input.sourceRoutineId ? { sourceRoutineId: input.sourceRoutineId } : {}),
      ...(input.templateKey ? { templateKey: input.templateKey } : {}),
      ...(input.sections ? { sections: input.sections } : {}),
      ...(input.outputFormat ? { outputFormat: input.outputFormat } : {}),
      ...(input.isComplexDocument ? { isComplexDocument: true } : {}),
      status: created.record.status,
      persistentStore: 'postgresql_relational',
      createdAt: created.record.createdAt
    });

    return {
      ok: true,
      approvalId: created.record.id,
      reservationId: primaryReservationId,
      correlationId,
      persistent: true,
      record: created.record,
      statusMessagePt: formatOperationalStatusMessagePt('AGUARDA_APROVACAO')
    };
  }

  // SQLite / local test mode WITHOUT DATABASE_URL: persist to DatabaseDriver 'approvals' table (never RAM Map!)
  const approvalId = `appr_${Date.now()}_${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const legacyRec = {
    id: approvalId,
    tenantId: input.tenantId,
    organizationId: input.tenantId,
    taskId: input.taskId,
    correlationId,
    roleKey: input.roleKey,
    riskLevel: input.riskLevel,
    approvalPolicy: input.policyKey,
    title: input.title || input.requestedAction,
    instruction: input.instruction || input.requestedAction,
    beneficiary: input.beneficiary || null,
    amountCentimos: parsedCentimos !== null ? parsedCentimos.toString() : null,
    currency,
    requestedBy: input.requestedBy,
    requestedDelivery: input.requestedDelivery || null,
    requestedDocumentIds: input.requestedDocumentIds || [],
    ...(input.revisionOfTaskId ? { revisionOfTaskId: input.revisionOfTaskId } : {}),
    ...(input.intakeId ? { intakeId: input.intakeId } : {}),
    ...(input.sourceRoutineId ? { sourceRoutineId: input.sourceRoutineId } : {}),
    ...(input.templateKey ? { templateKey: input.templateKey } : {}),
    ...(input.sections ? { sections: input.sections } : {}),
    ...(input.outputFormat ? { outputFormat: input.outputFormat } : {}),
    ...(input.isComplexDocument ? { isComplexDocument: true } : {}),
    status: 'PENDING',
    persistentStore: 'database_driver_sqlite',
    createdAt: now
  };
  await db.insert('approvals', approvalId, legacyRec);

  return {
    ok: true,
    approvalId,
    correlationId,
    persistent: true,
    record: legacyRec,
    statusMessagePt: formatOperationalStatusMessagePt('AGUARDA_APROVACAO')
  };
}

export async function verifyOperationalApproval(params: {
  approvalId: string;
  tenantId: string;
  roleKey?: string;
}): Promise<{ approved: boolean; status?: string; record?: Record<string, any> }> {
  const svc = getSecurityControlServices();
  if (svc.available && svc.approvals) {
    await ensureSecurityControlReady();
    const detail = await svc.approvals.getRequestWithHistory(params.approvalId, params.tenantId).catch(() => null);
    if (detail) {
      const roleOk = !params.roleKey || detail.request.roleKey === params.roleKey;
      if (roleOk && detail.request.status === 'APPROVED') {
        return { approved: true, status: detail.request.status, record: detail.request as unknown as Record<string, any> };
      }
      return { approved: false, status: detail.request.status, record: detail.request as unknown as Record<string, any> };
    }
  }

  const stored = await DatabaseDriver.getInstance().findById('approvals', params.approvalId);
  if (stored) {
    const tenantOk = !params.tenantId || stored.data.tenantId === params.tenantId || stored.data.organizationId === params.tenantId;
    const roleOk = !params.roleKey || stored.data.roleKey === params.roleKey;
    if (tenantOk && roleOk && stored.data.status === 'APPROVED') {
      return { approved: true, status: 'APPROVED', record: stored.data };
    }
    return { approved: false, status: String(stored.data.status || ''), record: stored.data };
  }
  return { approved: false };
}

export async function syncLinkedTaskAndChatOnDecision(params: {
  tenantId: string;
  approvalId: string;
  taskId?: string | null;
  roleKey?: string | null;
  correlationId?: string | null;
  status: string;
  actor: string;
  note?: string;
  extraTaskFields?: Record<string, unknown>;
}): Promise<void> {
  const db = DatabaseDriver.getInstance();
  const opStatus = mapToOperationalTaskStatus(params.status);
  const messagePt = formatOperationalStatusMessagePt(opStatus, params.note);
  const now = new Date().toISOString();

  // Keep legacy approvals index synchronized if present
  const existingLegacy = await db.findById('approvals', params.approvalId).catch(() => null);
  if (existingLegacy) {
    await db.update('approvals', params.approvalId, {
      status: params.status,
      decidedBy: params.actor,
      decidedAt: now,
      ...(params.note ? { decisionNote: params.note } : {})
    }).catch(() => {});
  }

  if (params.taskId) {
    const existingTask = await db.findById('tasks', params.taskId).catch(() => null);
    if (existingTask && (!existingTask.data.tenantId || existingTask.data.tenantId === params.tenantId)) {
      const legacyStatus =
        opStatus === 'CONCLUIDA' ? 'COMPLETED'
          : opStatus === 'REJEITADA' ? 'BLOCKED'
            : opStatus === 'CANCELADA' ? 'CANCELLED'
              : opStatus === 'EXPIRADA' ? 'BLOCKED'
                : opStatus === 'SUSPENSA' ? 'PAUSED_GLOBAL'
                  : opStatus === 'APROVADA' ? 'APPROVED'
                    : opStatus === 'AGUARDA_RECONCILIACAO' ? 'RECONCILIATION_REQUIRED'
                      : 'PENDING_HUMAN_APPROVAL';
      await db.update('tasks', params.taskId, {
        status: legacyStatus,
        operationalStatus: opStatus,
        approvalStatus: params.status,
        statusMessagePt: messagePt,
        updatedAt: now,
        ...(opStatus === 'CONCLUIDA' ? { completedAt: now } : {}),
        ...(params.extraTaskFields || {})
      }).catch(() => {});
    }
  }

  if (params.roleKey) {
    await db.insert('chat_messages', `msg_status_${params.approvalId}_${Date.now()}_${randomUUID().slice(0, 4)}`, {
      id: `msg_status_${params.approvalId}_${Date.now()}`,
      tenantId: params.tenantId,
      roleKey: params.roleKey,
      sender: 'system',
      author: 'Centro de Controlo',
      text: `${messagePt} (Aprovação: ${params.approvalId})`,
      taskId: params.taskId || null,
      approvalId: params.approvalId,
      correlationId: params.correlationId || null,
      operationalStatus: opStatus,
      createdAt: now
    }).catch(() => {});
  }
}

export async function decideOperationalApproval(params: {
  approvalId: string;
  tenantId: string;
  actorId: string;
  actorRole?: string;
  decision: ApprovalDecisionAction;
  note?: string;
  forwardedTo?: string;
  delegationId?: string;
  allowSingleOwnerSelfConfirm?: boolean;
}): Promise<Record<string, any>> {
  const svc = getSecurityControlServices();
  const db = DatabaseDriver.getInstance();

  if (svc.available && svc.approvals && svc.limits) {
    await ensureSecurityControlReady();
    const detail = await svc.approvals.getRequestWithHistory(params.approvalId, params.tenantId).catch(() => null);
    if (detail) {
      const updated = await svc.approvals.decide({
        approvalId: params.approvalId,
        tenantId: params.tenantId,
        actorId: params.actorId,
        actorRole: params.actorRole,
        action: params.decision,
        note: params.note,
        forwardedTo: params.forwardedTo,
        delegationId: params.delegationId,
        allowSingleOwnerSelfConfirm: params.allowSingleOwnerSelfConfirm
      });
      if (['REJECTED', 'CANCELLED', 'REVOKED', 'EXPIRED'].includes(updated.status)) {
        await svc.limits.transitionReservationByApproval(params.tenantId, updated.id, 'RELEASED');
      }
      await syncLinkedTaskAndChatOnDecision({
        tenantId: params.tenantId,
        approvalId: updated.id,
        taskId: updated.taskId,
        roleKey: updated.roleKey,
        correlationId: updated.correlationId,
        status: updated.status,
        actor: params.actorId,
        note: params.note
      });
      return updated as unknown as Record<string, any>;
    }
  }

  const stored = await db.findById('approvals', params.approvalId);
  if (!stored) {
    throw new Error(`APPROVAL_NOT_FOUND: Aprovação '${params.approvalId}' não encontrada.`);
  }
  if (params.tenantId && stored.data.tenantId && stored.data.tenantId !== params.tenantId) {
    throw new Error('CROSS_TENANT_APPROVAL_FORBIDDEN');
  }
  const decidedAt = new Date().toISOString();
  const updated = await db.update('approvals', params.approvalId, {
    status: params.decision,
    decidedBy: params.actorId,
    decidedAt,
    ...(params.note ? { decisionNote: params.note } : {})
  });
  await db.insert('audit_events', `audit_appr_${params.approvalId}_${Date.now()}`, {
    tenantId: stored.data.tenantId,
    taskId: stored.data.taskId,
    approvalId: params.approvalId,
    roleKey: stored.data.roleKey,
    correlationId: stored.data.correlationId || null,
    actor: params.actorId,
    decision: params.decision,
    eventType: 'APPROVAL_DECIDED',
    timestamp: decidedAt
  });
  await syncLinkedTaskAndChatOnDecision({
    tenantId: String(stored.data.tenantId || params.tenantId),
    approvalId: params.approvalId,
    taskId: stored.data.taskId ? String(stored.data.taskId) : null,
    roleKey: stored.data.roleKey ? String(stored.data.roleKey) : null,
    correlationId: stored.data.correlationId ? String(stored.data.correlationId) : null,
    status: params.decision,
    actor: params.actorId,
    note: params.note
  });
  return (updated?.data || stored.data) as Record<string, any>;
}

export async function listOperationalApprovals(tenantId?: string): Promise<Array<Record<string, any>>> {
  const svc = getSecurityControlServices();
  const db = DatabaseDriver.getInstance();
  const byId = new Map<string, Record<string, any>>();

  if (svc.available && svc.approvals && tenantId) {
    await ensureSecurityControlReady();
    const res = await svc.approvals.listRequests({
      tenantId,
      status: 'PENDING,PARTIALLY_APPROVED',
      pageSize: 100
    });
    for (const item of res.items) {
      byId.set(item.id, {
        ...item,
        id: item.id,
        approvalId: item.id,
        organizationId: item.tenantId,
        title: item.requestedAction,
        approvalPolicy: item.policyKey,
        persistentStore: 'postgresql_relational'
      });
    }
  }

  const dbPending = await db.findWhere(
    'approvals',
    d =>
      (d.status === 'PENDING' || d.status === 'PARTIALLY_APPROVED') &&
      (!tenantId || d.tenantId === tenantId || d.organizationId === tenantId)
  );
  for (const r of dbPending) {
    if (!byId.has(r.id)) {
      byId.set(r.id, r.data);
    }
  }

  return Array.from(byId.values()).sort((a, b) =>
    String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  );
}
