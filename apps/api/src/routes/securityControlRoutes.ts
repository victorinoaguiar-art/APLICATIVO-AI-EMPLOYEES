import { Router } from 'express';
import {
  DatabaseDriver,
  applyOperationalSecurityMigrations,
  applyWorkerQueueMigrations,
  applyDataConsolidationMigrations,
  applyCentralAuthAndSchedulerMigrations,
  applyProfessionalSpecializationMigrations,
  applyMaturityAndScenarioRunsMigrations,
  applyAe02IntelligenceAndOrgMigrations,
  applyAe03EnterpriseExecutionMigrations,
  applyAe04IntegrationsAndCommercialMigrations,
  hasAllRequiredMigrations,
  safeUUID,
  type EmergencySuspensionScope,
  type FinancialLimitScope,
  type RiskLevel,
  type AutonomyLevel
} from '@ai-employee/shared';
import { Orchestrator } from '@ai-employee/runtime';
import { syncLinkedTaskAndChatOnDecision } from '../services/operationalApprovalBridge.js';
import {
  getPilotGovernanceState,
  inspectUntrustedDocumentForPermissionTampering
} from '../services/pilotGovernanceService.js';
import {
  AUTONOMY_DEFINITIONS,
  PolicyEngine,
  evaluate500RolePolicyMatrix,
  getAutonomyRank
} from '@ai-employee/policies';
import {
  EmergencySuspensionService,
  FinancialLimitEngine,
  PersistentApprovalService,
  parseAmountToCentimos,
  formatCentimosKz,
  type ApprovalDecisionAction
} from '@ai-employee/approvals';
import { RolePackRegistry } from '@ai-employee/rolepack';
import { getAuthenticatedRoles, getAuthenticatedTenantId } from '../middleware/rbacGuard.js';

let cachedPoolRef: unknown = null;
let cachedApprovals: PersistentApprovalService | null = null;
let cachedLimits: FinancialLimitEngine | null = null;
let cachedSuspensions: EmergencySuspensionService | null = null;
let migrationPromise: Promise<void> | null = null;

export function getSecurityControlServices(): {
  available: boolean;
  approvals: PersistentApprovalService | null;
  limits: FinancialLimitEngine | null;
  suspensions: EmergencySuspensionService | null;
  pool: ReturnType<DatabaseDriver['getPgPool']>;
} {
  const pool = DatabaseDriver.getInstance().getPgPool();
  if (!pool) {
    return { available: false, approvals: null, limits: null, suspensions: null, pool: null };
  }
  if (cachedPoolRef !== pool) {
    cachedPoolRef = pool;
    cachedApprovals = new PersistentApprovalService(pool);
    cachedLimits = new FinancialLimitEngine(pool);
    cachedSuspensions = new EmergencySuspensionService(pool);
    migrationPromise = null;
  }
  return {
    available: true,
    approvals: cachedApprovals,
    limits: cachedLimits,
    suspensions: cachedSuspensions,
    pool
  };
}

export async function ensureSecurityControlReady(): Promise<void> {
  const { available, pool, approvals, limits, suspensions } = getSecurityControlServices();
  if (!available || !pool) return;
  if (!migrationPromise) {
    migrationPromise = (async () => {
      // Skip DDL when migrations 001–005 are already applied so least-privilege ae_app_runtime starts cleanly
      const allApplied = await hasAllRequiredMigrations(pool);
      if (!allApplied && process.env.SKIP_AUTO_MIGRATIONS !== 'true') {
        await applyOperationalSecurityMigrations(pool);
        await applyWorkerQueueMigrations(pool);
        await applyDataConsolidationMigrations(pool, { skipRlsIfUnprivileged: true });
        await applyCentralAuthAndSchedulerMigrations(pool, { skipIfUnprivileged: true });
        await applyProfessionalSpecializationMigrations(pool, { skipIfUnprivileged: true });
        await applyMaturityAndScenarioRunsMigrations(pool, { skipIfUnprivileged: true });
        await applyAe02IntelligenceAndOrgMigrations(pool, { skipIfUnprivileged: true });
        await applyAe03EnterpriseExecutionMigrations(pool, { skipIfUnprivileged: true });
        await applyAe04IntegrationsAndCommercialMigrations(pool, { skipIfUnprivileged: true });
      }
      Orchestrator.configureOperationalServices({ approvals, limits, suspensions });
      if (suspensions) {
        await suspensions.startListening();
      }
    })().catch(err => {
      migrationPromise = null;
      throw err;
    });
  }
  await migrationPromise;
}

export async function checkEmergencyBlock(params: {
  tenantId?: string | null;
  roleKey?: string | null;
  department?: string | null;
  toolKey?: string | null;
  integrationId?: string | null;
  operationType?: string | null;
  automationId?: string | null;
}): Promise<{ blocked: boolean; reason?: string; scope?: string; suspensionId?: string }> {
  const { available, suspensions } = getSecurityControlServices();
  if (!available || !suspensions) {
    return { blocked: false };
  }
  try {
    await ensureSecurityControlReady();
    const res = await suspensions.checkBlocked(params);
    if (res.blocked && res.suspension) {
      return {
        blocked: true,
        scope: res.suspension.scope,
        suspensionId: res.suspension.id,
        reason: res.suspension.reason
      };
    }
    return { blocked: false };
  } catch (err) {
    // Fail-closed if DB suspension check fails while PostgreSQL is configured
    return {
      blocked: true,
      scope: 'POLICY_UNAVAILABLE',
      reason: `Verificação de suspensão de emergência indisponível (${err instanceof Error ? err.message : 'erro'}).`
    };
  }
}

const FUNDS_MOVEMENT_OPERATION_TYPES = new Set([
  'payment_order',
  'payment',
  'bank_transfer',
  'bank_payment_order_test',
  'funds_transfer'
]);

function isFundsMovementOperation(operationType: string | null | undefined): boolean {
  if (!operationType) return false;
  return FUNDS_MOVEMENT_OPERATION_TYPES.has(String(operationType).trim().toLowerCase());
}

async function verifyDualApprovalForFundsMovement(
  pool: NonNullable<ReturnType<DatabaseDriver['getPgPool']>>,
  tenantId: string,
  approval: {
    id: string;
    operationType: string;
    status: string;
    approvalMode: string;
    requiredApprovals: number;
    currentApprovals: number;
    requestedBy: string;
  }
): Promise<{
  ok: boolean;
  reason?: string;
  independentApproverCount: number;
  distinctApprovers: string[];
}> {
  if (!isFundsMovementOperation(approval.operationType)) {
    return { ok: true, independentApproverCount: Number(approval.currentApprovals || 0), distinctApprovers: [] };
  }

  const dualConfigured =
    String(approval.approvalMode || '').toUpperCase() === 'DUAL' || Number(approval.requiredApprovals || 0) >= 2;

  const decRes = await pool.query(
    `SELECT DISTINCT approver_id
     FROM approval_decisions
     WHERE approval_id = $1
       AND tenant_id = $2
       AND decision = 'APPROVED'
       AND is_independent = true
       AND approver_id <> $3`,
    [approval.id, tenantId, approval.requestedBy]
  );
  const distinctApprovers = decRes.rows.map((r: Record<string, unknown>) => String(r.approver_id));
  const independentApproverCount = distinctApprovers.length;
  const hasTwoApprovals = Number(approval.currentApprovals || 0) >= 2 && independentApproverCount >= 2;

  if (!dualConfigured || approval.status === 'PARTIALLY_APPROVED' || approval.status !== 'APPROVED' || !hasTwoApprovals) {
    return {
      ok: false,
      independentApproverCount,
      distinctApprovers,
      reason: `SECOND_APPROVAL_REQUIRED_FOR_FUNDS_MOVEMENT: Movimentação de fundos ('${approval.operationType}') exige approvalMode='DUAL' ou requiredApprovals>=2 e currentApprovals>=2 com 2 decisores independentes distintos. Estado actual: status=${approval.status}, approvalMode=${approval.approvalMode}, requiredApprovals=${approval.requiredApprovals}, currentApprovals=${approval.currentApprovals}, independentApprovers=${independentApproverCount}.`
    };
  }

  return { ok: true, independentApproverCount, distinctApprovers };
}

export function createSecurityControlRouter(): Router {
  const router = Router();
  const registry = RolePackRegistry.getInstance();

  const requirePg = async (_req: any, res: any): Promise<boolean> => {
    const svc = getSecurityControlServices();
    if (!svc.available || !svc.pool) {
      res.status(503).json({
        error: 'POSTGRES_UNAVAILABLE: O Centro de Controlo e Segurança exige PostgreSQL activo. Nenhum fallback em memória é permitido.',
        code: 'OPERATIONAL_PERSISTENCE_REQUIRED'
      });
      return false;
    }
    try {
      await ensureSecurityControlReady();
      return true;
    } catch (err) {
      res.status(503).json({
        error: `MIGRATION_OR_DB_ERROR: ${err instanceof Error ? err.message : 'Falha de ligação ao PostgreSQL.'}`,
        code: 'POLICY_UNAVAILABLE'
      });
      return false;
    }
  };

  const logPolicyAudit = async (tenantId: string, record: any) => {
    const { pool } = getSecurityControlServices();
    if (!pool) return;
    await pool.query(
      `INSERT INTO policy_decisions_audit (
        decision_id, tenant_id, user_id, employee_id, role_key, department,
        operation, resource_ref, risk_level, autonomy_level, amount_centimos,
        currency, policy_applied, policy_version, outcome, allowed, reason,
        task_id, correlation_id, approval_reference, evidence_ref, decided_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
      ON CONFLICT (decision_id) DO NOTHING`,
      [
        record.decisionId, tenantId, record.userId ?? null, record.employeeId ?? null,
        record.roleKey ?? null, record.department ?? null, record.operation || 'unknown',
        record.resource ?? null, record.riskLevel || 'R3', record.autonomyLevel || 'L0',
        record.amountCentimos ?? null, (record.currency || 'AOA').toUpperCase(),
        record.policyApplied, record.policyVersion, record.outcome, Boolean(record.allowed),
        record.reason, record.taskId ?? null, record.correlationId ?? null,
        record.approvalReference ?? null, record.evidenceRef ?? null, record.decidedAt || new Date().toISOString()
      ]
    ).catch(() => {});
  };

  const isAdmin = (roles: string[]) => roles.includes('ADMIN') || roles.includes('SUPER_ADMIN') || roles.includes('PLATFORM_ADMIN');
  const isApproverOrAdmin = (roles: string[]) => isAdmin(roles) || roles.includes('APPROVER') || roles.includes('SUPERVISOR');

  // A. VISÃO GERAL
  router.get('/api/v1/security-control/overview', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT: tenant_id ausente.' });
    const { pool, limits, suspensions } = getSecurityControlServices();
    const isPlatformAdmin = getAuthenticatedRoles(req).includes('SUPER_ADMIN') || getAuthenticatedRoles(req).includes('PLATFORM_ADMIN');

    const [apprCounts, execCounts, polAuditCounts, activeSusp, limitRows] = await Promise.all([
      pool!.query(`SELECT status, COUNT(*)::int AS cnt FROM approval_requests WHERE tenant_id = $1 GROUP BY status`, [tenantId]),
      pool!.query(`SELECT status, COUNT(*)::int AS cnt FROM operation_executions WHERE tenant_id = $1 GROUP BY status`, [tenantId]),
      pool!.query(`SELECT outcome, COUNT(*)::int AS cnt FROM policy_decisions_audit WHERE tenant_id = $1 GROUP BY outcome`, [tenantId]),
      suspensions!.listSuspensions({ tenantId, isPlatformAdmin, includeHistory: false }),
      limits!.listPoliciesWithUsage(tenantId)
    ]);

    const apprByStatus: Record<string, number> = {};
    for (const r of apprCounts.rows) apprByStatus[r.status] = Number(r.cnt);
    const execByStatus: Record<string, number> = {};
    for (const r of execCounts.rows) execByStatus[r.status] = Number(r.cnt);
    const auditByOutcome: Record<string, number> = {};
    for (const r of polAuditCounts.rows) auditByOutcome[r.outcome] = Number(r.cnt);

    let totalReservedDay = 0n;
    let totalUsedDay = 0n;
    let totalRemainingDay = 0n;
    let hasDailyCap = false;
    for (const l of limitRows) {
      if (l.status !== 'ACTIVE') continue;
      totalReservedDay += BigInt(String(l.reserved_day_centimos || '0'));
      totalUsedDay += BigInt(String(l.used_day_centimos || '0'));
      if (l.remaining_day_centimos !== null && l.remaining_day_centimos !== undefined) {
        hasDailyCap = true;
        totalRemainingDay += BigInt(String(l.remaining_day_centimos));
      }
    }

    const totalCatalog = registry.list().length;
    const suspendedEmployees = activeSusp.filter(s => s.scope === 'EMPLOYEE').length;
    const tenantWideBlocked = activeSusp.some(s => s.scope === 'TENANT' || s.scope === 'PLATFORM');

    return res.json({
      available: true,
      storageMode: 'postgresql',
      tenantId,
      indicators: {
        activeEmployees: tenantWideBlocked ? 0 : Math.max(0, totalCatalog - suspendedEmployees),
        suspendedEmployees: tenantWideBlocked ? totalCatalog : suspendedEmployees,
        pendingApprovals: (apprByStatus.PENDING || 0) + (apprByStatus.PARTIALLY_APPROVED || 0),
        expiredApprovals: apprByStatus.EXPIRED || 0,
        authorizedOperations: (auditByOutcome.ALLOW || 0) + (execByStatus.EXECUTED || 0),
        rejectedOperations: apprByStatus.REJECTED || 0,
        blockedOperations: (auditByOutcome.DENY || 0) + (auditByOutcome.SUSPENDED || 0) + (auditByOutcome.INVALID_POLICY || 0) + (auditByOutcome.LIMIT_EXCEEDED || 0),
        executingOperations: execByStatus.EXECUTING || 0,
        reconciliationOperations: execByStatus.RECONCILIATION_REQUIRED || 0,
        reservedDayCentimos: totalReservedDay.toString(),
        reservedDayFormatted: formatCentimosKz(totalReservedDay),
        usedDayCentimos: totalUsedDay.toString(),
        usedDayFormatted: formatCentimosKz(totalUsedDay),
        remainingDayCentimos: hasDailyCap ? totalRemainingDay.toString() : null,
        remainingDayFormatted: hasDailyCap ? formatCentimosKz(totalRemainingDay) : 'Sem tecto diário configurado',
        criticalAlerts: activeSusp.length + (execByStatus.RECONCILIATION_REQUIRED || 0)
      },
      approvalsByStatus: apprByStatus,
      executionsByStatus: execByStatus,
      policyOutcomes: auditByOutcome,
      activeSuspensions: activeSusp,
      limitsCount: limitRows.length
    });
  });

  // B & C. APROVAÇÕES — LISTAR, CRIAR, DETALHE, DECIDIR, BATCH, EXECUTAR
  router.get('/api/v1/security-control/approvals', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    const { approvals } = getSecurityControlServices();
    const result = await approvals!.listRequests({
      tenantId,
      status: req.query.status as string | undefined,
      department: req.query.department as string | undefined,
      roleKey: req.query.roleKey as string | undefined,
      riskLevel: req.query.riskLevel as string | undefined,
      operationType: req.query.operationType as string | undefined,
      approverId: req.query.approverId as string | undefined,
      minAmountCentimos: req.query.minAmountCentimos as string | undefined,
      maxAmountCentimos: req.query.maxAmountCentimos as string | undefined,
      fromDate: req.query.fromDate as string | undefined,
      toDate: req.query.toDate as string | undefined,
      q: req.query.q as string | undefined,
      page: req.query.page ? Number(req.query.page) : 1,
      pageSize: req.query.pageSize ? Number(req.query.pageSize) : 25
    });
    return res.json(result);
  });

  router.post('/api/v1/security-control/approvals', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const auth = (req as any).auth;
    if (!tenantId || !auth?.user_id) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    const body = req.body || {};
    const { approvals, limits } = getSecurityControlServices();

    try {
      const amountCentimos =
        body.amountCentimos !== undefined && body.amountCentimos !== null
          ? (/^\d+$/.test(String(body.amountCentimos).trim()) ? BigInt(String(body.amountCentimos).trim()) : parseAmountToCentimos(body.amountCentimos))
          : body.amount !== undefined && body.amount !== null
            ? parseAmountToCentimos(body.amount)
            : null;
      const currency = String(body.currency || 'AOA').toUpperCase();

      const role = registry.get(String(body.roleKey || 'ceo_assistant'));
      const riskLevel = (body.riskLevel || role?.risk?.level || 'R3') as RiskLevel;
      const autonomyLevel = (body.autonomyLevel || role?.autonomy?.default || 'L2') as AutonomyLevel;

      // Optionally reserve financial limit atomically when creating monetary approval
      let reservationId: string | undefined;
      if (amountCentimos !== null && amountCentimos > 0n && body.reserveLimit !== false) {
        const reserveRes = await limits!.reserveLimitAtomic({
          tenantId,
          amountCentimos,
          currency,
          roleKey: String(body.roleKey || 'ceo_assistant'),
          department: body.department || role?.department,
          userId: auth.user_id,
          operationType: String(body.operationType || 'payment'),
          beneficiary: body.beneficiary,
          idempotencyKey: body.idempotencyKey ? `res_${body.idempotencyKey}` : undefined
        });
        if (!reserveRes.reserved) {
          await logPolicyAudit(tenantId, {
            decisionId: `pdec_${safeUUID()}`,
            userId: auth.user_id,
            roleKey: body.roleKey,
            department: body.department || role?.department,
            operation: body.operationType || 'payment',
            riskLevel,
            autonomyLevel,
            amountCentimos: amountCentimos.toString(),
            currency,
            policyApplied: 'POL_FINANCIAL_LIMIT_EXCEEDED',
            policyVersion: '2.0.0-ae01.1',
            outcome: 'LIMIT_EXCEEDED',
            allowed: false,
            reason: reserveRes.limitExceeded?.reason || 'Limite financeiro ultrapassado.',
            decidedAt: new Date().toISOString()
          });
          return res.status(409).json({
            error: reserveRes.limitExceeded?.reason || 'Limite financeiro ultrapassado.',
            code: 'LIMIT_EXCEEDED',
            detail: reserveRes.limitExceeded
          });
        }
        reservationId = reserveRes.reservations[0]?.id;
      }

      const created = await approvals!.createRequest({
        tenantId,
        taskId: body.taskId,
        employeeId: body.employeeId || body.roleKey,
        roleKey: String(body.roleKey || 'ceo_assistant'),
        department: body.department || role?.department,
        requestedBy: String(body.requestedBy || auth.user_id),
        operationType: String(body.operationType || 'general_operation'),
        toolKey: body.toolKey,
        requestedAction: String(body.requestedAction || body.operationType || 'Execução solicitada'),
        resourceRef: body.resourceRef,
        beneficiary: body.beneficiary,
        recipient: body.recipient,
        sourceAccount: body.sourceAccount,
        destinationAccount: body.destinationAccount,
        documentId: body.documentId,
        documentVersion: body.documentVersion,
        purpose: body.purpose,
        conditions: body.conditions,
        amountCentimos,
        currency,
        riskLevel,
        autonomyLevel,
        policyKey: String(body.policyKey || role?.approval_policy || 'AP.HUMAN_REQUIRED'),
        policyVersion: String(body.policyVersion || '2.0.0-ae01.1'),
        approvalMode: body.approvalMode,
        requiredApprovals: body.requiredApprovals ? Number(body.requiredApprovals) : undefined,
        payload: body.payload,
        evidence: body.evidence,
        reason: String(body.reason || 'Aprovação solicitada pelo fluxo operacional.'),
        consequences: body.consequences,
        idempotencyKey: body.idempotencyKey,
        reservationId,
        expiresAt: body.expiresAt,
        correlationId: (req as any).correlationId,
        initialStatus: body.initialStatus
      });

      if (reservationId && created.record.id) {
        const { pool } = getSecurityControlServices();
        await pool!.query(
          `UPDATE financial_limit_reservations SET approval_id = $1 WHERE tenant_id = $2 AND id = $3`,
          [created.record.id, tenantId, reservationId]
        );
      }

      return res.status(created.replayed ? 200 : 201).json({
        ...created.record,
        replayed: created.replayed,
        amountFormatted: created.record.amountCentimos ? formatCentimosKz(created.record.amountCentimos) : null
      });
    } catch (err: any) {
      const msg = err?.message || 'Erro ao criar aprovação.';
      const status = msg.includes('IDEMPOTENCY') || msg.includes('CONFLICT') ? 409 : 400;
      return res.status(status).json({ error: msg });
    }
  });

  router.get('/api/v1/security-control/approvals/:id', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    const { approvals } = getSecurityControlServices();
    const detail = await approvals!.getRequestWithHistory(req.params.id, tenantId);
    if (!detail) return res.status(404).json({ error: 'APPROVAL_NOT_FOUND' });
    return res.json(detail);
  });

  router.post('/api/v1/security-control/approvals/:id/decide', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const auth = (req as any).auth;
    const roles = getAuthenticatedRoles(req);
    if (!tenantId || !auth?.user_id) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(roles)) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas APPROVER ou ADMIN podem decidir aprovações.' });
    }

    const { approvals, limits } = getSecurityControlServices();
    const body = req.body || {};
    const action = String(body.action || body.decision || '').toUpperCase() as ApprovalDecisionAction;
    if (!action) return res.status(400).json({ error: 'Acção obrigatória.' });

    try {
      const updated = await approvals!.decide({
        approvalId: req.params.id,
        tenantId,
        actorId: auth.user_id,
        actorRole: roles[0],
        action,
        note: body.note,
        forwardedTo: body.forwardedTo,
        delegationId: body.delegationId,
        allowSingleOwnerSelfConfirm: Boolean(body.allowSingleOwnerSelfConfirm)
      });

      if (updated.status === 'REJECTED' || updated.status === 'CANCELLED' || updated.status === 'REVOKED' || updated.status === 'EXPIRED') {
        await limits!.transitionReservationByApproval(tenantId, updated.id, 'RELEASED');
      }

      await syncLinkedTaskAndChatOnDecision({
        tenantId,
        approvalId: updated.id,
        taskId: updated.taskId,
        roleKey: updated.roleKey,
        correlationId: updated.correlationId,
        status: updated.status,
        actor: auth.user_id,
        note: body.note
      });

      // AE-01.2.1 & AE-C05 §2.4: Automatically resume & execute approved payment orders ONCE via safe test adapter,
      // strictly enforcing independent dual approval for any funds movement operation.
      const shouldAutoExecute =
        updated.status === 'APPROVED' &&
        body.skipAutoExecute !== true &&
        (isFundsMovementOperation(updated.operationType) || Boolean((updated.payload as any)?.autoExecuteOnApproval));

      if (shouldAutoExecute) {
        const { pool: dualPool } = getSecurityControlServices();
        if (dualPool && isFundsMovementOperation(updated.operationType)) {
          const dualCheck = await verifyDualApprovalForFundsMovement(dualPool, tenantId, updated);
          if (!dualCheck.ok) {
            await logPolicyAudit(tenantId, {
              decisionId: `pdec_${safeUUID()}`,
              userId: auth.user_id,
              roleKey: updated.roleKey,
              department: updated.department,
              operation: updated.operationType,
              riskLevel: updated.riskLevel,
              autonomyLevel: updated.autonomyLevel || 'L3',
              amountCentimos: updated.amountCentimos,
              currency: updated.currency,
              policyApplied: 'POL_DUAL_APPROVAL_FUNDS_MOVEMENT',
              policyVersion: '1.0.0-ae-c05',
              outcome: 'DENY',
              allowed: false,
              reason: dualCheck.reason,
              approvalReference: updated.id,
              decidedAt: new Date().toISOString()
            });
            return res.status(403).json({
              error: dualCheck.reason,
              code: 'SECOND_APPROVAL_REQUIRED_FOR_FUNDS_MOVEMENT',
              fundsMovementBlocked: true,
              autoExecuted: false,
              independentApproverCount: dualCheck.independentApproverCount,
              approval: updated
            });
          }
        }

        const susp = await checkEmergencyBlock({
          tenantId,
          roleKey: updated.roleKey,
          department: updated.department,
          toolKey: updated.toolKey,
          operationType: updated.operationType
        });
        if (!susp.blocked) {
          const bindingCheck = await approvals!.verifyBindingMatches(updated.id, tenantId, {
            organizationId: tenantId,
            employeeId: updated.employeeId ?? undefined,
            roleKey: updated.roleKey,
            requestedBy: updated.requestedBy,
            beneficiary: updated.beneficiary,
            recipient: updated.recipient,
            amountCentimos: updated.amountCentimos,
            currency: updated.currency,
            sourceAccount: updated.sourceAccount,
            destinationAccount: updated.destinationAccount,
            documentId: updated.documentId,
            documentVersion: updated.documentVersion,
            purpose: updated.purpose,
            conditions: updated.conditions,
            policyVersion: updated.policyVersion,
            toolKey: updated.toolKey,
            operation: updated.operationType,
            arguments: updated.payload
          });
          if (bindingCheck.valid) {
            const polEval = PolicyEngine.evaluatePolicy({
              intent: {
                intentId: `int_${safeUUID()}`,
                organizationId: tenantId,
                employeeId: updated.employeeId || updated.roleKey,
                taskId: updated.taskId || updated.id,
                roleKey: updated.roleKey,
                toolKey: updated.toolKey || 'T.INTERNAL.EXEC',
                operation: updated.operationType,
                arguments: updated.payload,
                reason: updated.reason,
                confidence: 1,
                idempotencyKey: updated.idempotencyKey || `exec_${updated.id}`,
                requestedAt: new Date().toISOString()
              },
              riskLevel: updated.riskLevel as RiskLevel,
              autonomyLevel: (updated.autonomyLevel || 'L3') as AutonomyLevel,
              approvalPolicy: updated.policyKey,
              userId: auth.user_id,
              department: updated.department ?? undefined,
              existingApprovalStatus: updated.status,
              approvalValidated: true,
              approvalReference: updated.id,
              correlationId: updated.correlationId || (req as any).correlationId
            });
            await logPolicyAudit(tenantId, polEval.record);
            if (polEval.allowed) {
              const idemKey = `exec_${updated.id}`;
              const claim = await approvals!.claimIdempotentExecution({
                tenantId,
                idempotencyKey: idemKey,
                payloadHash: updated.snapshotHash,
                approvalId: updated.id,
                taskId: updated.taskId ?? undefined,
                roleKey: updated.roleKey,
                operationType: updated.operationType,
                startedBy: auth.user_id
              });
              if (!claim.replayed) {
                const done = await approvals!.completeExecution({
                  executionId: claim.execution.id,
                  tenantId,
                  status: 'EXECUTED',
                  result: {
                    mode: 'INTERNAL_SAFE_EXECUTION',
                    approvalId: updated.id,
                    beneficiary: updated.beneficiary,
                    documentId: updated.documentId,
                    amountCentimos: updated.amountCentimos,
                    currency: updated.currency,
                    approvedBy: auth.user_id
                  },
                  actorId: auth.user_id
                });
                await limits!.transitionReservationByApproval(tenantId, updated.id, 'CONSUMED');
                const amtStr = updated.amountCentimos ? formatCentimosKz(updated.amountCentimos) : '—';
                const execMsgPt = `Ordem de pagamento concluída com sucesso (modo interno seguro, sem transferência bancária externa). Beneficiário: ${updated.beneficiary || '—'} · Factura/Ref.: ${updated.documentId || '—'} · Valor: ${amtStr} · Aprovado por: ${auth.user_id} · Execução: ${done.id} · Aprovação: ${updated.id}.`;
                await syncLinkedTaskAndChatOnDecision({
                  tenantId,
                  approvalId: updated.id,
                  taskId: updated.taskId,
                  roleKey: updated.roleKey,
                  correlationId: updated.correlationId,
                  status: 'EXECUTED',
                  actor: auth.user_id,
                  note: execMsgPt,
                  extraTaskFields: { executionId: done.id, completedAt: new Date().toISOString() }
                });
                // Mirror completion into normalized PG tables
                const { pool: pgPool } = getSecurityControlServices();
                if (pgPool) {
                  if (updated.taskId) {
                    await pgPool.query(
                      `UPDATE tasks_rel SET status = 'CONCLUIDA', completed_at = NOW(), updated_at = NOW() WHERE tenant_id = $1 AND id = $2`,
                      [tenantId, updated.taskId]
                    ).catch(() => {});
                  }
                  const convId = `conv_${tenantId}_${updated.roleKey}`;
                  await pgPool.query(
                    `INSERT INTO chat_messages_rel (id, tenant_id, conversation_id, role_key, sender, author, body, task_id)
                     VALUES ($1,$2,$3,$4,'ai','Centro de Controlo',$5,$6) ON CONFLICT (id) DO NOTHING`,
                    [`msg_exec_${done.id}`, tenantId, convId, updated.roleKey, execMsgPt, updated.taskId || null]
                  ).catch(() => {});
                }
                return res.json({
                  ...updated,
                  autoExecuted: true,
                  execution: done,
                  message: execMsgPt
                });
              }
              return res.json({ ...updated, autoExecuted: true, replayed: true, execution: claim.execution });
            }
          }
        }
      }

      if (updated.status === 'PARTIALLY_APPROVED' && isFundsMovementOperation(updated.operationType)) {
        return res.json({
          ...updated,
          autoExecuted: false,
          fundsMovementBlocked: true,
          awaitingSecondApproval: true
        });
      }

      return res.json(updated);
    } catch (err: any) {
      const msg = err?.message || 'Erro ao decidir aprovação.';
      const code = msg.includes('SELF_APPROVAL') || msg.includes('DELEGATION_') ? 403
        : msg.includes('NOT_FOUND') ? 404
        : msg.includes('DUPLICATE') || msg.includes('CONFLICT') || msg.includes('INVALID_STATE') ? 409
        : 400;
      return res.status(code).json({ error: msg });
    }
  });

  router.post('/api/v1/security-control/approvals/batch-approve', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const auth = (req as any).auth;
    const roles = getAuthenticatedRoles(req);
    if (!tenantId || !auth?.user_id) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(roles)) return res.status(403).json({ error: 'FORBIDDEN' });

    const ids: string[] = Array.isArray(req.body?.approvalIds) ? req.body.approvalIds : [];
    const { approvals } = getSecurityControlServices();
    const results: Array<{ id: string; ok: boolean; status?: string; error?: string }> = [];
    for (const id of ids.slice(0, 50)) {
      try {
        const detail = await approvals!.getRequestWithHistory(id, tenantId);
        if (!detail) {
          results.push({ id, ok: false, error: 'APPROVAL_NOT_FOUND' });
          continue;
        }
        if (detail.request.riskLevel === 'R4' || detail.request.riskLevel === 'R5' || detail.request.approvalMode === 'DUAL') {
          results.push({ id, ok: false, error: 'BATCH_FORBIDDEN_FOR_HIGH_RISK_OR_DUAL' });
          continue;
        }
        const upd = await approvals!.decide({
          approvalId: id,
          tenantId,
          actorId: auth.user_id,
          actorRole: roles[0],
          action: 'APPROVED',
          note: req.body?.note || 'Aprovação em lote (baixo risco).'
        });
        results.push({ id, ok: true, status: upd.status });
      } catch (err: any) {
        results.push({ id, ok: false, error: err?.message || 'Erro' });
      }
    }
    return res.json({ count: results.length, results });
  });

  // Executar operação aprovada com revalidação completa (snapshot + política + limites + emergência + idempotência)
  router.post('/api/v1/security-control/approvals/:id/execute', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const auth = (req as any).auth;
    if (!tenantId || !auth?.user_id) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });

    const { approvals, limits, pool } = getSecurityControlServices();
    const body = req.body || {};
    const detail = await approvals!.getRequestWithHistory(req.params.id, tenantId);
    if (!detail) return res.status(404).json({ error: 'APPROVAL_NOT_FOUND' });
    const appr = detail.request;

    // 0. If this exact idempotencyKey + payloadHash was already claimed/executed for this approval, return idempotent replay cleanly
    const idemKey = String(body.idempotencyKey || appr.idempotencyKey || `exec_${appr.id}`);
    if (pool) {
      const prevExec = await pool.query(
        `SELECT * FROM operation_executions WHERE tenant_id = $1 AND idempotency_key = $2`,
        [tenantId, idemKey]
      );
      if (prevExec.rows.length > 0) {
        const row = prevExec.rows[0];
        if (row.payload_hash !== appr.snapshotHash) {
          return res.status(409).json({
            error: 'IDEMPOTENCY_KEY_PAYLOAD_CONFLICT: Chave de idempotência reutilizada com payload diferente.',
            code: 'IDEMPOTENCY_KEY_PAYLOAD_CONFLICT'
          });
        }
        return res.status(200).json({ replayed: true, execution: row });
      }
    }

    // 0b. AE-C05 §2.4: Enforce dual independent approval for funds movement operations
    if (pool && isFundsMovementOperation(appr.operationType)) {
      const dualCheck = await verifyDualApprovalForFundsMovement(pool, tenantId, appr);
      if (!dualCheck.ok) {
        await logPolicyAudit(tenantId, {
          decisionId: `pdec_${safeUUID()}`,
          userId: auth.user_id,
          roleKey: appr.roleKey,
          department: appr.department,
          operation: appr.operationType,
          riskLevel: appr.riskLevel,
          autonomyLevel: appr.autonomyLevel || 'L3',
          amountCentimos: appr.amountCentimos,
          currency: appr.currency,
          policyApplied: 'POL_DUAL_APPROVAL_FUNDS_MOVEMENT',
          policyVersion: '1.0.0-ae-c05',
          outcome: 'DENY',
          allowed: false,
          reason: dualCheck.reason,
          approvalReference: appr.id,
          decidedAt: new Date().toISOString()
        });
        return res.status(403).json({
          error: dualCheck.reason,
          code: 'SECOND_APPROVAL_REQUIRED_FOR_FUNDS_MOVEMENT',
          fundsMovementBlocked: true,
          independentApproverCount: dualCheck.independentApproverCount,
          status: appr.status
        });
      }
    }

    // 1. Check emergency suspension BEFORE execution
    const susp = await checkEmergencyBlock({
      tenantId,
      roleKey: appr.roleKey,
      department: appr.department,
      toolKey: appr.toolKey,
      operationType: appr.operationType
    });
    if (susp.blocked) {
      await logPolicyAudit(tenantId, {
        decisionId: `pdec_${safeUUID()}`,
        userId: auth.user_id,
        roleKey: appr.roleKey,
        department: appr.department,
        operation: appr.operationType,
        riskLevel: appr.riskLevel,
        autonomyLevel: appr.autonomyLevel || 'L3',
        amountCentimos: appr.amountCentimos,
        currency: appr.currency,
        policyApplied: 'POL_EMERGENCY_SUSPENSION_ACTIVE',
        policyVersion: appr.policyVersion,
        outcome: 'SUSPENDED',
        allowed: false,
        reason: susp.reason || 'Suspensão de emergência activa.',
        approvalReference: appr.id,
        decidedAt: new Date().toISOString()
      });
      return res.status(423).json({ error: `SUSPENDED (${susp.scope}): ${susp.reason}`, code: 'SUSPENDED' });
    }

    // 2. Verify snapshot binding (catches amount/beneficiary/document tampering)
    const bindingCheck = await approvals!.verifyBindingMatches(appr.id, tenantId, {
      organizationId: tenantId,
      employeeId: appr.employeeId ?? undefined,
      roleKey: appr.roleKey,
      requestedBy: appr.requestedBy,
      beneficiary: body.beneficiary !== undefined ? body.beneficiary : appr.beneficiary,
      recipient: body.recipient !== undefined ? body.recipient : appr.recipient,
      amountCentimos: body.amountCentimos !== undefined ? (/^\d+$/.test(String(body.amountCentimos).trim()) ? String(body.amountCentimos).trim() : parseAmountToCentimos(body.amountCentimos).toString()) : appr.amountCentimos,
      currency: body.currency || appr.currency,
      sourceAccount: body.sourceAccount !== undefined ? body.sourceAccount : appr.sourceAccount,
      destinationAccount: body.destinationAccount !== undefined ? body.destinationAccount : appr.destinationAccount,
      documentId: body.documentId !== undefined ? body.documentId : appr.documentId,
      documentVersion: body.documentVersion !== undefined ? body.documentVersion : appr.documentVersion,
      purpose: body.purpose !== undefined ? body.purpose : appr.purpose,
      conditions: body.conditions !== undefined ? body.conditions : appr.conditions,
      policyVersion: appr.policyVersion,
      toolKey: appr.toolKey,
      operation: appr.operationType,
      arguments: body.payload !== undefined ? body.payload : appr.payload
    });

    if (!bindingCheck.valid) {
      return res.status(409).json({ error: bindingCheck.reason, code: 'APPROVED_SNAPSHOT_MISMATCH' });
    }

    // 3. Revalidate with PolicyEngine
    const polEval = PolicyEngine.evaluatePolicy({
      intent: {
        intentId: `int_${safeUUID()}`,
        organizationId: tenantId,
        employeeId: appr.employeeId || appr.roleKey,
        taskId: appr.taskId || appr.id,
        roleKey: appr.roleKey,
        toolKey: appr.toolKey || 'T.INTERNAL.EXEC',
        operation: appr.operationType,
        arguments: appr.payload,
        reason: appr.reason,
        confidence: 1,
        idempotencyKey: body.idempotencyKey || appr.idempotencyKey || appr.id,
        requestedAt: new Date().toISOString()
      },
      riskLevel: appr.riskLevel as RiskLevel,
      autonomyLevel: (appr.autonomyLevel || 'L3') as AutonomyLevel,
      approvalPolicy: appr.policyKey,
      userId: auth.user_id,
      department: appr.department ?? undefined,
      existingApprovalStatus: appr.status,
      approvalValidated: true,
      approvalReference: appr.id,
      correlationId: (req as any).correlationId
    });
    await logPolicyAudit(tenantId, polEval.record);
    if (!polEval.allowed) {
      return res.status(403).json({ error: polEval.policyReason, code: polEval.outcome, decision: polEval.record });
    }

    // 4. Claim idempotent execution (prevents duplicate execution across retries/concurrency)
    try {
      const claim = await approvals!.claimIdempotentExecution({
        tenantId,
        idempotencyKey: idemKey,
        payloadHash: appr.snapshotHash,
        approvalId: appr.id,
        taskId: appr.taskId ?? undefined,
        roleKey: appr.roleKey,
        operationType: appr.operationType,
        startedBy: auth.user_id
      });
      if (claim.replayed) {
        return res.status(200).json({ replayed: true, execution: claim.execution });
      }

      // Deterministic internal test execution only (no real external financial side-effects in AE-01.1)
      const outcomeStatus: 'EXECUTED' | 'RECONCILIATION_REQUIRED' =
        body.simulateUncertainExternalOutcome ? 'RECONCILIATION_REQUIRED' : 'EXECUTED';
      const done = await approvals!.completeExecution({
        executionId: claim.execution.id,
        tenantId,
        status: outcomeStatus,
        result: {
          mode: 'INTERNAL_SAFE_EXECUTION',
          approvalId: appr.id,
          amountCentimos: appr.amountCentimos,
          currency: appr.currency
        },
        externalRef: body.externalRef,
        errorMessage: outcomeStatus === 'RECONCILIATION_REQUIRED' ? 'Resultado externo incerto — reconciliação obrigatória.' : undefined,
        actorId: auth.user_id
      });
      await limits!.transitionReservationByApproval(
        tenantId,
        appr.id,
        outcomeStatus === 'RECONCILIATION_REQUIRED' ? 'RECONCILIATION_REQUIRED' : 'CONSUMED'
      );
      await syncLinkedTaskAndChatOnDecision({
        tenantId,
        approvalId: appr.id,
        taskId: appr.taskId,
        roleKey: appr.roleKey,
        correlationId: appr.correlationId,
        status: outcomeStatus,
        actor: auth.user_id,
        extraTaskFields: { executionId: done.id }
      });
      return res.status(200).json({ replayed: false, execution: done });
    } catch (err: any) {
      return res.status(409).json({ error: err?.message || 'Conflito de execução.' });
    }
  });

  // DELEGAÇÕES
  router.get('/api/v1/security-control/delegations', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const { pool } = getSecurityControlServices();
    const result = await pool!.query(
      `SELECT * FROM approval_delegations WHERE tenant_id = $1 ORDER BY created_at DESC`,
      [tenantId]
    );
    return res.json({ count: result.rows.length, delegations: result.rows });
  });

  router.post('/api/v1/security-control/delegations', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const auth = (req as any).auth;
    if (!tenantId || !auth?.user_id) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isAdmin(getAuthenticatedRoles(req))) return res.status(403).json({ error: 'FORBIDDEN' });
    const { approvals } = getSecurityControlServices();
    try {
      const b = req.body || {};
      const rec = await approvals!.createDelegation({
        tenantId,
        delegatorId: b.delegatorId || auth.user_id,
        delegateId: String(b.delegateId || ''),
        department: b.department,
        scopes: Array.isArray(b.scopes) ? b.scopes : ['*'],
        maxAmountCentimos: b.maxAmountCentimos !== undefined ? (/^\d+$/.test(String(b.maxAmountCentimos).trim()) ? BigInt(String(b.maxAmountCentimos).trim()) : parseAmountToCentimos(b.maxAmountCentimos)) : parseAmountToCentimos(b.maxAmount ?? 0),
        currency: b.currency || 'AOA',
        startsAt: b.startsAt || new Date().toISOString(),
        endsAt: b.endsAt,
        reason: String(b.reason || 'Delegação temporária autorizada.')
      });
      return res.status(201).json(rec);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Erro ao criar delegação.' });
    }
  });

  router.post('/api/v1/security-control/delegations/:id/revoke', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const auth = (req as any).auth;
    if (!isAdmin(getAuthenticatedRoles(req))) return res.status(403).json({ error: 'FORBIDDEN' });
    const { approvals } = getSecurityControlServices();
    try {
      const rec = await approvals!.revokeDelegation(req.params.id, tenantId!, auth.user_id);
      return res.json(rec);
    } catch (err: any) {
      return res.status(404).json({ error: err?.message });
    }
  });

  // E. LIMITES FINANCEIROS EM AOA & POLÍTICAS FX
  router.get('/api/v1/security-control/financial-limits', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const { limits } = getSecurityControlServices();
    const policies = await limits!.listPoliciesWithUsage(tenantId!);
    return res.json({ count: policies.length, limits: policies });
  });

  router.post('/api/v1/security-control/financial-limits', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const auth = (req as any).auth;
    if (!isAdmin(getAuthenticatedRoles(req))) return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN pode alterar limites financeiros.' });
    const b = req.body || {};
    const { limits } = getSecurityControlServices();
    const parseOpt = (centimosVal: unknown, kzVal: unknown): bigint | null => {
      if (centimosVal !== undefined && centimosVal !== null && centimosVal !== '') {
        const digits = String(centimosVal).trim();
        if (!/^\d+$/.test(digits)) throw new Error(`INVALID_CENTIMOS: '${digits}' deve ser inteiro positivo em cêntimos.`);
        return BigInt(digits);
      }
      if (kzVal !== undefined && kzVal !== null && kzVal !== '') {
        return parseAmountToCentimos(kzVal as string | number | bigint);
      }
      return null;
    };
    try {
      const saved = await limits!.upsertPolicy({
        id: b.id,
        tenantId: tenantId!,
        scopeType: (b.scopeType || 'TENANT') as FinancialLimitScope,
        scopeId: String(b.scopeId || tenantId),
        operationType: b.operationType ?? null,
        currency: b.currency || 'AOA',
        unitLimitCentimos: parseOpt(b.unitLimitCentimos, b.unitLimit),
        dailyLimitCentimos: parseOpt(b.dailyLimitCentimos, b.dailyLimit),
        weeklyLimitCentimos: parseOpt(b.weeklyLimitCentimos, b.weeklyLimit),
        monthlyLimitCentimos: parseOpt(b.monthlyLimitCentimos, b.monthlyLimit),
        requireApprovalAboveCentimos: parseOpt(b.requireApprovalAboveCentimos, b.requireApprovalAbove),
        validFrom: b.validFrom ?? null,
        validUntil: b.validUntil ?? null,
        ownerId: b.ownerId ?? auth.user_id,
        updatedBy: auth.user_id
      });
      return res.status(b.id ? 200 : 201).json(saved);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Erro ao guardar limite financeiro.' });
    }
  });

  router.post('/api/v1/security-control/financial-limits/:id/suspend', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const auth = (req as any).auth;
    if (!isAdmin(getAuthenticatedRoles(req))) return res.status(403).json({ error: 'FORBIDDEN' });
    const { limits } = getSecurityControlServices();
    try {
      return res.json(await limits!.suspendPolicy(req.params.id, tenantId!, auth.user_id));
    } catch (err: any) {
      return res.status(404).json({ error: err?.message });
    }
  });

  router.get('/api/v1/security-control/fx-policies', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const { pool } = getSecurityControlServices();
    const resRows = await pool!.query(
      `SELECT * FROM fx_conversion_policies WHERE tenant_id = $1 ORDER BY created_at DESC`,
      [tenantId]
    );
    return res.json({ count: resRows.rows.length, policies: resRows.rows });
  });

  router.post('/api/v1/security-control/fx-policies', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const auth = (req as any).auth;
    if (!isAdmin(getAuthenticatedRoles(req))) return res.status(403).json({ error: 'FORBIDDEN' });
    const { limits } = getSecurityControlServices();
    try {
      const b = req.body || {};
      const rec = await limits!.upsertFxPolicy({
        tenantId: tenantId!,
        fromCurrency: String(b.fromCurrency || 'USD'),
        toCurrency: String(b.toCurrency || 'AOA'),
        rate: b.rate,
        source: String(b.source || 'Configuração manual'),
        effectiveAt: b.effectiveAt,
        expiresAt: b.expiresAt ?? null,
        createdBy: auth.user_id
      });
      return res.status(201).json(rec);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message });
    }
  });

  // I. SUSPENSÃO DE EMERGÊNCIA
  router.get('/api/v1/security-control/suspensions', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const roles = getAuthenticatedRoles(req);
    const isPlatformAdmin = roles.includes('SUPER_ADMIN') || roles.includes('PLATFORM_ADMIN');
    const { suspensions } = getSecurityControlServices();
    const list = await suspensions!.listSuspensions({
      tenantId: isPlatformAdmin && req.query.allTenants === 'true' ? null : tenantId,
      isPlatformAdmin,
      includeHistory: req.query.includeHistory !== 'false'
    });
    return res.json({ count: list.length, suspensions: list });
  });

  router.get('/api/v1/security-control/suspensions/check', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const { suspensions } = getSecurityControlServices();
    const check = await suspensions!.checkBlocked({
      tenantId,
      roleKey: req.query.roleKey as string | undefined,
      department: req.query.department as string | undefined,
      toolKey: req.query.toolKey as string | undefined,
      integrationId: req.query.integrationId as string | undefined,
      operationType: req.query.operationType as string | undefined,
      automationId: req.query.automationId as string | undefined
    });
    return res.json(check);
  });

  router.post('/api/v1/security-control/suspensions', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const auth = (req as any).auth;
    const roles = getAuthenticatedRoles(req);
    if (!isAdmin(roles)) return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN pode activar suspensões de emergência.' });
    const b = req.body || {};
    const { suspensions } = getSecurityControlServices();
    try {
      const rec = await suspensions!.suspend({
        scope: String(b.scope || 'EMPLOYEE').toUpperCase() as EmergencySuspensionScope,
        tenantId: tenantId || null,
        targetId: String(b.targetId || tenantId || '*'),
        reason: String(b.reason || 'Suspensão de emergência activada.'),
        incidentRef: b.incidentRef,
        notes: b.notes,
        actorId: auth.user_id,
        actorRoles: roles
      });
      return res.status(201).json(rec);
    } catch (err: any) {
      const msg = err?.message || 'Erro ao suspender.';
      return res.status(msg.includes('PLATFORM_ADMIN') ? 403 : 400).json({ error: msg });
    }
  });

  router.post('/api/v1/security-control/suspensions/:id/request-reactivation', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const auth = (req as any).auth;
    const roles = getAuthenticatedRoles(req);
    const { suspensions } = getSecurityControlServices();
    try {
      const rec = await suspensions!.requestReactivation({
        suspensionId: req.params.id,
        tenantId,
        actorId: auth.user_id,
        actorRoles: roles,
        reason: String(req.body?.reason || 'Solicitação de reactivação após análise.')
      });
      return res.json(rec);
    } catch (err: any) {
      return res.status(err?.message?.includes('REQUIRED') || err?.message?.includes('FORBIDDEN') ? 403 : 400).json({ error: err?.message });
    }
  });

  router.post('/api/v1/security-control/suspensions/:id/reactivate', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const auth = (req as any).auth;
    const roles = getAuthenticatedRoles(req);
    const { suspensions } = getSecurityControlServices();
    try {
      const rec = await suspensions!.authorizeReactivation({
        suspensionId: req.params.id,
        tenantId,
        actorId: auth.user_id,
        actorRoles: roles,
        reason: req.body?.reason
      });
      return res.json({ ...rec, note: 'Reactivado. Tarefas suspensas NÃO serão executadas automaticamente sem revalidação.' });
    } catch (err: any) {
      return res.status(err?.message?.includes('REQUIRED') || err?.message?.includes('PERMISSIONS') || err?.message?.includes('FORBIDDEN') ? 403 : 400).json({ error: err?.message });
    }
  });

  // D. NÍVEIS DE AUTONOMIA L0–L5
  router.get('/api/v1/security-control/autonomy', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const { pool } = getSecurityControlServices();
    const cfg = await pool!.query(
      `SELECT * FROM employee_autonomy_configs WHERE tenant_id = $1 ORDER BY updated_at DESC`,
      [tenantId]
    );
    const matrix = evaluate500RolePolicyMatrix(registry.list());
    return res.json({
      definitions: AUTONOMY_DEFINITIONS,
      configuredOverrides: cfg.rows,
      catalogSummary: {
        total: matrix.total,
        apNoneCount: matrix.ap_none_count,
        humanRequiredCount: matrix.human_required_count,
        restrictedApNoneCount: matrix.restricted_ap_none_count
      }
    });
  });

  router.put('/api/v1/security-control/autonomy', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const auth = (req as any).auth;
    const roles = getAuthenticatedRoles(req);
    if (!isAdmin(roles)) return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN pode alterar níveis de autonomia.' });
    const b = req.body || {};
    if (b.requestedByActorType === 'AI_EMPLOYEE') {
      return res.status(403).json({ error: 'SELF_ESCALATION_BLOCKED: Funcionário digital não pode alterar autonomia.' });
    }
    const level = String(b.autonomyLevel || '').toUpperCase() as AutonomyLevel;
    if (getAutonomyRank(level) < 0) return res.status(400).json({ error: 'Nível de autonomia inválido (L0–L5).' });
    const role = registry.get(String(b.roleKey || ''));
    if (!role) return res.status(404).json({ error: 'Funcionário não encontrado no catálogo.' });

    const { pool } = getSecurityControlServices();
    const prev = await pool!.query(
      `SELECT autonomy_level FROM employee_autonomy_configs WHERE tenant_id = $1 AND role_key = $2`,
      [tenantId, role.role_key]
    );
    const previousLevel = prev.rows[0]?.autonomy_level || role.autonomy.default;

    const up = await pool!.query(
      `INSERT INTO employee_autonomy_configs (id, tenant_id, role_key, department, autonomy_level, previous_level, updated_by, reason, version)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,1)
       ON CONFLICT (tenant_id, role_key) DO UPDATE SET
         autonomy_level = EXCLUDED.autonomy_level,
         previous_level = employee_autonomy_configs.autonomy_level,
         updated_by = EXCLUDED.updated_by,
         reason = EXCLUDED.reason,
         version = employee_autonomy_configs.version + 1,
         updated_at = NOW()
       RETURNING *`,
      [`eaut_${safeUUID()}`, tenantId, role.role_key, role.department, level, previousLevel, auth.user_id, String(b.reason || 'Ajuste administrativo.')]
    );
    return res.json(up.rows[0]);
  });

  // F, G, H. EXECUÇÕES & RECONCILIAÇÃO
  router.get('/api/v1/security-control/executions', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const { pool } = getSecurityControlServices();
    const status = req.query.status as string | undefined;
    const result = status
      ? await pool!.query(`SELECT * FROM operation_executions WHERE tenant_id = $1 AND status = $2 ORDER BY started_at DESC LIMIT 100`, [tenantId, status])
      : await pool!.query(`SELECT * FROM operation_executions WHERE tenant_id = $1 ORDER BY started_at DESC LIMIT 100`, [tenantId]);
    return res.json({ count: result.rows.length, executions: result.rows });
  });

  router.post('/api/v1/security-control/executions/:id/reconcile', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const auth = (req as any).auth;
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Requer perfil APPROVER ou ADMIN.' });
    }
    const { pool, limits } = getSecurityControlServices();
    const resolution = String(req.body?.resolution || 'CONFIRM_EXECUTED').toUpperCase();
    const note = String(req.body?.note || 'Reconciliação controlada via Centro de Controlo.');
    const cur = await pool!.query(
      `SELECT * FROM operation_executions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [req.params.id, tenantId]
    );
    if (cur.rows.length === 0) return res.status(404).json({ error: 'Execução não encontrada.' });
    const row = cur.rows[0];
    if (row.status !== 'RECONCILIATION_REQUIRED') {
      return res.status(409).json({ error: `Estado actual (${row.status}) não requer reconciliação.` });
    }
    const nextStatus = resolution === 'MARK_FAILED' ? 'FAILED' : 'EXECUTED';
    const upd = await pool!.query(
      `UPDATE operation_executions
       SET status = $3,
           error_message = CASE WHEN $3 = 'FAILED' THEN $4 ELSE error_message END,
           result_json = COALESCE(result_json, '{}'::jsonb) || jsonb_build_object('reconciledBy', $5::text, 'reconciledAt', NOW()::text, 'reconciliationNote', $4::text),
           completed_at = COALESCE(completed_at, NOW()),
           version = version + 1,
           updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2
       RETURNING *`,
      [req.params.id, tenantId, nextStatus, note, auth?.user_id || 'admin']
    );
    if (row.approval_id && limits) {
      const resRow = await pool!.query(
        `SELECT id FROM financial_limit_reservations WHERE tenant_id = $1 AND approval_id = $2 AND status IN ('RESERVED','RECONCILIATION_REQUIRED') LIMIT 1`,
        [tenantId, row.approval_id]
      );
      if (resRow.rows.length > 0) {
        if (nextStatus === 'EXECUTED') await limits.transitionReservationById(tenantId!, String(resRow.rows[0].id), 'CONSUMED').catch(() => {});
        else await limits.transitionReservationById(tenantId!, String(resRow.rows[0].id), 'RELEASED').catch(() => {});
      }
    }
    return res.json(upd.rows[0]);
  });

  // J. AUDITORIA (com pesquisa e filtro)
  router.get('/api/v1/security-control/audit', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const { pool } = getSecurityControlServices();
    const outcome = typeof req.query.outcome === 'string' && req.query.outcome.trim() ? req.query.outcome.trim().toUpperCase() : null;
    const q = typeof req.query.q === 'string' && req.query.q.trim() ? `%${req.query.q.trim()}%` : null;
    const allowedParam = req.query.allowed === 'false' ? false : (req.query.allowed === 'true' ? true : null);

    const conds: string[] = ['tenant_id = $1'];
    const params: unknown[] = [tenantId];
    if (outcome) {
      params.push(outcome);
      conds.push(`outcome = $${params.length}`);
    }
    if (allowedParam !== null) {
      params.push(allowedParam);
      conds.push(`allowed = $${params.length}`);
    }
    if (q) {
      params.push(q);
      conds.push(`(operation ILIKE $${params.length} OR reason ILIKE $${params.length} OR COALESCE(role_key,'') ILIKE $${params.length} OR policy_applied ILIKE $${params.length})`);
    }
    const rows = await pool!.query(
      `SELECT * FROM policy_decisions_audit WHERE ${conds.join(' AND ')} ORDER BY decided_at DESC LIMIT 200`,
      params
    );
    return res.json({ count: rows.rows.length, events: rows.rows });
  });

  // CENTRAL EVALUATION ENDPOINT
  router.post('/api/v1/security-control/evaluate', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const auth = (req as any).auth;
    const b = req.body || {};
    const susp = await checkEmergencyBlock({
      tenantId,
      roleKey: b.roleKey,
      department: b.department,
      toolKey: b.toolKey,
      operationType: b.operation
    });
    const ev = PolicyEngine.evaluatePolicy({
      intent: {
        intentId: `int_${safeUUID()}`,
        organizationId: b.organizationId ?? tenantId ?? '',
        employeeId: b.employeeId ?? b.roleKey ?? '',
        taskId: b.taskId || `eval_${safeUUID()}`,
        roleKey: b.roleKey ?? '',
        toolKey: b.toolKey || 'T.INTERNAL',
        operation: b.operation ?? '',
        arguments: b.arguments || {},
        reason: b.reason || 'Avaliação centralizada',
        confidence: 1,
        idempotencyKey: b.idempotencyKey || `eval_${safeUUID()}`,
        requestedAt: new Date().toISOString()
      },
      riskLevel: (b.riskLevel || 'R2') as RiskLevel,
      autonomyLevel: (b.autonomyLevel || 'L2') as AutonomyLevel,
      approvalPolicy: b.approvalPolicy,
      policyStatus: b.policyStatus,
      policyExpiresAt: b.policyExpiresAt,
      policyServiceAvailable: b.policyServiceAvailable,
      userId: b.userId ?? auth?.user_id,
      department: b.department,
      employeeExists: b.employeeExists,
      suspensionActive: susp.blocked || b.suspensionActive === true,
      suspensionScope: susp.scope,
      suspensionReason: susp.reason,
      permissionGranted: b.permissionGranted,
      selfAutonomyEscalation: b.selfAutonomyEscalation,
      delegationExceedsCompetence: b.delegationExceedsCompetence,
      isIrreversible: b.isIrreversible,
      amount: b.amount,
      currency: b.currency || 'AOA',
      fxRateAuthorized: b.fxRateAuthorized,
      externalRecipient: b.externalRecipient,
      correlationId: (req as any).correlationId
    });
    if (tenantId) await logPolicyAudit(tenantId, ev.record);
    return res.json(ev);
  });

  // AE-C04 GAP-C04-04: Governação do Piloto, Pareceres Independentes Pendentes e Protecção de Documentos
  router.get('/api/v1/security-control/pilot-governance', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    const state = await getPilotGovernanceState(tenantId);
    return res.json(state);
  });

  router.post('/api/v1/security-control/pilot-governance/request-external-pilot', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    const state = await getPilotGovernanceState(tenantId);
    return res.status(403).json({
      error: 'EXTERNAL_PILOT_BLOCKED_PENDING_INDEPENDENT_OPINION: O piloto externo e a movimentação de fundos reais permanecem bloqueados até parecer independente assinado (OCPCA_AO, OAA_AO, RH_CONTROLO_INTERNO_INDEPENDENTE) e conclusão das dependências externas.',
      code: 'EXTERNAL_PILOT_BLOCKED_PENDING_INDEPENDENT_OPINION',
      realFundsEnabled: false,
      externalPilotStatus: 'BLOQUEADO',
      pendingIndependentOpinions: state.pendingIndependentOpinions
    });
  });

  router.post('/api/v1/security-control/pilot-governance/inspect-document', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const tenantId = getAuthenticatedTenantId(req);
    const auth = (req as any).auth;
    if (!tenantId || !auth?.user_id) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    const result = await inspectUntrustedDocumentForPermissionTampering({
      tenantId,
      filename: String(req.body?.filename || 'documento_recebido.txt'),
      contentText: String(req.body?.contentText || ''),
      roleKey: req.body?.roleKey ? String(req.body.roleKey) : undefined,
      actorId: String(auth.user_id)
    });
    return res.status(result.tamperDetected ? 403 : 200).json(result);
  });

  return router;
}
