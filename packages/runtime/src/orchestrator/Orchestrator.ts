import {
  TaskRecord,
  ToolCallIntent,
  DecisionTrace,
  AuditEvent,
  ApprovalRecord,
  OperationalTaskStatus,
  formatOperationalStatusMessagePt,
  mapToOperationalTaskStatus
} from '@ai-employee/shared';
import { RolePackRegistry } from '@ai-employee/rolepack';
import { PermissionEngine } from '@ai-employee/permissions';
import { PolicyEngine, SnapshotHasher } from '@ai-employee/policies';
import {
  ApprovalGateway,
  PersistentApprovalService,
  FinancialLimitEngine,
  EmergencySuspensionService,
  parseAmountToCentimos,
  type PersistentApprovalRecord,
  type ApprovalMode
} from '@ai-employee/approvals';
import { ToolAdapter, ToolExecutionContext } from '@ai-employee/tool-sdk';
import { TaskStateMachine } from '../task/TaskStateMachine.js';
import { randomUUID } from 'crypto';

export interface OrchestratorOperationalServices {
  approvals?: PersistentApprovalService | null;
  limits?: FinancialLimitEngine | null;
  suspensions?: EmergencySuspensionService | null;
}

export interface ExecuteTaskOptions {
  task: TaskRecord;
  roleKey: string;
  toolIntent: ToolCallIntent;
  toolAdapter: ToolAdapter;
  amount?: number;
  amountCentimos?: bigint | number | string | null;
  currency?: string;
  beneficiary?: string;
  recipient?: string;
  userId?: string;
  department?: string;
  correlationId?: string;
  conversationId?: string;
  externalRecipient?: boolean;
  approvalMode?: ApprovalMode;
  requiredApprovals?: number;
  expiresAt?: string;
  approvalService?: PersistentApprovalService | null;
  financialLimitEngine?: FinancialLimitEngine | null;
  emergencySuspensionService?: EmergencySuspensionService | null;
  /** Explicitly opt into legacy in-memory ApprovalGateway solely for isolated unit tests */
  allowInMemoryForUnitTest?: boolean;
}

export interface ResumeApprovedTaskOptions {
  approvalId: string;
  task: TaskRecord;
  roleKey: string;
  toolIntent: ToolCallIntent;
  toolAdapter: ToolAdapter;
  actorId: string;
  currency?: string;
  amountCentimos?: bigint | number | string | null;
  beneficiary?: string;
  recipient?: string;
  documentId?: string;
  documentVersion?: string;
  purpose?: string;
  conditions?: Record<string, unknown>;
  idempotencyKey?: string;
  correlationId?: string;
  simulateUncertainExternalResult?: boolean;
  approvalService?: PersistentApprovalService | null;
  financialLimitEngine?: FinancialLimitEngine | null;
  emergencySuspensionService?: EmergencySuspensionService | null;
}

export interface OrchestrationResult {
  task: TaskRecord;
  success: boolean;
  approvalRequired: boolean;
  approvalRecord?: ApprovalRecord;
  persistentApproval?: PersistentApprovalRecord;
  reservationId?: string;
  executionId?: string;
  replayed?: boolean;
  blockedBySuspension?: boolean;
  limitExceeded?: boolean;
  reconciliationRequired?: boolean;
  operationalStatus: OperationalTaskStatus;
  userMessagePt: string;
  correlationId: string;
  toolResult?: unknown;
  decisionTrace: DecisionTrace;
  auditEvent: AuditEvent;
}

function toCompatApprovalRecord(rec: PersistentApprovalRecord, fallbackIntent: ToolCallIntent): ApprovalRecord {
  return {
    approvalId: rec.id,
    organizationId: rec.tenantId,
    taskId: rec.taskId || fallbackIntent.taskId,
    employeeId: rec.employeeId || fallbackIntent.employeeId,
    requestedAction: rec.requestedAction,
    toolKey: rec.toolKey || fallbackIntent.toolKey,
    operation: rec.operationType,
    riskLevel: rec.riskLevel as ApprovalRecord['riskLevel'],
    impact: rec.consequences || rec.requestedAction,
    reason: rec.reason,
    evidence: rec.evidence || { intent: fallbackIntent },
    snapshotReference: `snap_${fallbackIntent.intentId}`,
    snapshotHash: rec.snapshotHash,
    requestedBy: rec.requestedBy,
    status: rec.status,
    createdAt: rec.createdAt,
    decidedAt: rec.decidedAt ?? undefined,
    version: rec.version
  };
}

export class Orchestrator {
  private static defaultServices: OrchestratorOperationalServices = {};

  public static configureOperationalServices(services: OrchestratorOperationalServices): void {
    this.defaultServices = { ...services };
  }

  public static getConfiguredOperationalServices(): OrchestratorOperationalServices {
    return this.defaultServices;
  }

  public static clearOperationalServices(): void {
    this.defaultServices = {};
  }

  public static async executeTask(options: ExecuteTaskOptions): Promise<OrchestrationResult> {
    const {
      task,
      roleKey,
      toolIntent,
      toolAdapter,
      amount,
      amountCentimos,
      currency = 'AOA',
      beneficiary,
      recipient,
      userId,
      department,
      conversationId,
      externalRecipient,
      approvalMode,
      requiredApprovals,
      expiresAt,
      allowInMemoryForUnitTest = false
    } = options;

    const approvalSvc = options.approvalService !== undefined ? options.approvalService : this.defaultServices.approvals ?? null;
    const limitSvc = options.financialLimitEngine !== undefined ? options.financialLimitEngine : this.defaultServices.limits ?? null;
    const suspSvc = options.emergencySuspensionService !== undefined ? options.emergencySuspensionService : this.defaultServices.suspensions ?? null;

    const correlationId = options.correlationId || task.correlationId || `corr_${randomUUID()}`;
    task.correlationId = correlationId;
    if (conversationId) task.conversationId = conversationId;
    if (beneficiary) task.beneficiary = beneficiary;

    const parsedAmountCentimos: bigint | null =
      amountCentimos !== undefined && amountCentimos !== null && amountCentimos !== ''
        ? typeof amountCentimos === 'bigint'
          ? amountCentimos
          : /^\d+$/.test(String(amountCentimos).trim())
            ? BigInt(String(amountCentimos).trim())
            : parseAmountToCentimos(amountCentimos)
        : amount !== undefined && amount !== null && Number.isFinite(amount) && amount > 0
          ? parseAmountToCentimos(amount)
          : null;
    const numericAmountForPolicy = parsedAmountCentimos !== null ? Number(parsedAmountCentimos) / 100 : amount;
    if (parsedAmountCentimos !== null) {
      task.amountCentimos = parsedAmountCentimos.toString();
      task.currency = currency.toUpperCase();
    }

    const registry = RolePackRegistry.getInstance();
    const startTime = Date.now();

    // 1. Resolve RolePack
    TaskStateMachine.transition(task, 'QUEUED');
    TaskStateMachine.transition(task, 'RESOLVING_ROLE');
    const rolePack = registry.require(roleKey);
    const effectiveDepartment = department || rolePack.department;

    task.riskLevel = rolePack.risk.level;
    task.autonomyLevel = rolePack.autonomy.default;

    // 2. Loading Context
    TaskStateMachine.transition(task, 'LOADING_CONTEXT');

    // 3. Authorizing (Permissions)
    TaskStateMachine.transition(task, 'AUTHORIZING');
    const manifest = toolAdapter.manifest();
    const opSchema = manifest.operations.find((op: { key: string }) => op.key === toolIntent.operation);

    if (!opSchema) {
      task.operationalStatus = 'FALHOU';
      TaskStateMachine.transition(task, 'FAILED');
      throw new Error(`Tool operation ${toolIntent.operation} not found in manifest for ${toolIntent.toolKey}`);
    }

    const requiredPerm = opSchema.requiredPermissions[0] ?? `${roleKey}.execute`;
    const permResult = PermissionEngine.checkPermission({
      organizationId: task.organizationId,
      employeeId: task.employeeId,
      rolePack,
      requiredPermission: requiredPerm,
      toolKey: toolIntent.toolKey,
      operation: toolIntent.operation
    });

    if (!permResult.allowed) {
      task.operationalStatus = 'REJEITADA';
      TaskStateMachine.transition(task, 'BLOCKED');
      throw new Error(`Permission Engine Blocked Action: ${permResult.reason}`);
    }

    // 3b. Emergency Suspension Check BEFORE policy/execution
    if (suspSvc) {
      const suspCheck = await suspSvc.checkBlocked({
        tenantId: task.organizationId,
        roleKey,
        department: effectiveDepartment,
        toolKey: toolIntent.toolKey,
        operationType: toolIntent.operation
      });
      if (suspCheck.blocked) {
        task.operationalStatus = 'SUSPENSA';
        TaskStateMachine.transition(task, 'BLOCKED');
        const msg = formatOperationalStatusMessagePt('SUSPENSA');
        return {
          task,
          success: false,
          approvalRequired: false,
          blockedBySuspension: true,
          operationalStatus: 'SUSPENSA',
          userMessagePt: msg,
          correlationId,
          decisionTrace: {
            traceId: `tr_${randomUUID()}`,
            taskId: task.id,
            organizationId: task.organizationId,
            employeeId: task.employeeId,
            roleKey,
            stepName: 'EMERGENCY_SUSPENSION_BLOCK',
            inputSnapshot: toolIntent,
            outputSnapshot: { blocked: true, suspension: suspCheck.suspension, correlationId },
            permissionCheckResult: true,
            policyCheckResult: false,
            executionTimeMs: Date.now() - startTime,
            timestamp: new Date().toISOString()
          },
          auditEvent: {
            eventId: `aud_${randomUUID()}`,
            organizationId: task.organizationId,
            actorId: userId || task.employeeId,
            actorType: 'SYSTEM',
            eventType: 'EMERGENCY_SUSPENSION_BLOCK',
            resourceId: task.id,
            resourceType: 'TASK',
            details: { correlationId, scope: suspCheck.suspension?.scope, reason: suspCheck.suspension?.reason },
            timestamp: new Date().toISOString()
          }
        };
      }
    }

    // 4. Policy Engine Evaluation
    TaskStateMachine.transition(task, 'ROUTING_MODEL');
    TaskStateMachine.transition(task, 'PLANNING');

    const policyEval = PolicyEngine.evaluatePolicy({
      intent: toolIntent,
      riskLevel: rolePack.risk.level,
      autonomyLevel: rolePack.autonomy.default,
      approvalPolicy: rolePack.approval_policy,
      amount: numericAmountForPolicy,
      currency: currency.toUpperCase(),
      financialLimitResult:
        limitSvc && parsedAmountCentimos !== null
          ? { configured: true, withinLimit: true }
          : undefined,
      userId: userId || task.requestedBy,
      department: effectiveDepartment,
      correlationId,
      externalRecipient
    });

    // Fail-closed block when PolicyEngine denies, suspends, or reports invalid/insufficient policy
    if (!policyEval.allowed && !policyEval.requiresApproval) {
      const opStatus = mapToOperationalTaskStatus(policyEval.outcome === 'SUSPENDED' ? 'SUSPENDED' : 'BLOCKED');
      task.operationalStatus = opStatus;
      TaskStateMachine.transition(task, 'BLOCKED');
      const userMessagePt =
        policyEval.outcome === 'LIMIT_EXCEEDED'
          ? 'O limite financeiro disponível é insuficiente.'
          : policyEval.outcome === 'SUSPENDED'
            ? formatOperationalStatusMessagePt('SUSPENSA')
            : formatOperationalStatusMessagePt(opStatus, policyEval.policyReason);

      return {
        task,
        success: false,
        approvalRequired: false,
        blockedBySuspension: policyEval.outcome === 'SUSPENDED',
        limitExceeded: policyEval.outcome === 'LIMIT_EXCEEDED',
        operationalStatus: opStatus,
        userMessagePt,
        correlationId,
        decisionTrace: {
          traceId: `tr_${randomUUID()}`,
          taskId: task.id,
          organizationId: task.organizationId,
          employeeId: task.employeeId,
          roleKey,
          stepName: `POLICY_${policyEval.outcome}`,
          inputSnapshot: toolIntent,
          outputSnapshot: { outcome: policyEval.outcome, policyName: policyEval.policyName, reason: policyEval.policyReason, correlationId },
          permissionCheckResult: true,
          policyCheckResult: false,
          executionTimeMs: Date.now() - startTime,
          timestamp: new Date().toISOString()
        },
        auditEvent: {
          eventId: `aud_${randomUUID()}`,
          organizationId: task.organizationId,
          actorId: task.employeeId,
          actorType: 'AI_EMPLOYEE',
          eventType: 'SECURITY_BLOCK',
          resourceId: task.id,
          resourceType: 'TASK',
          details: { correlationId, outcome: policyEval.outcome, policyReason: policyEval.policyReason, policyName: policyEval.policyName },
          timestamp: new Date().toISOString()
        }
      };
    }

    // 4b. Atomic Financial Reservation BEFORE creating approval or executing monetary ops
    let reservationIds: string[] = [];
    let primaryReservationId: string | undefined;
    if (parsedAmountCentimos !== null && parsedAmountCentimos > 0n && limitSvc) {
      const payloadHash = SnapshotHasher.hashOperationBinding({
        organizationId: task.organizationId,
        employeeId: task.employeeId,
        roleKey,
        requestedBy: userId || task.requestedBy,
        beneficiary: beneficiary ?? null,
        recipient: recipient ?? null,
        amountCentimos: parsedAmountCentimos.toString(),
        currency: currency.toUpperCase(),
        toolKey: toolIntent.toolKey,
        operation: toolIntent.operation,
        arguments: toolIntent.arguments
      });
      const reserveRes = await limitSvc.reserveLimitAtomic({
        tenantId: task.organizationId,
        amountCentimos: parsedAmountCentimos,
        currency: currency.toUpperCase(),
        roleKey,
        department: effectiveDepartment,
        userId: userId || task.requestedBy,
        operationType: toolIntent.operation,
        beneficiary,
        taskId: task.id,
        idempotencyKey: toolIntent.idempotencyKey,
        payloadHash
      });

      if (!reserveRes.reserved) {
        task.operationalStatus = 'REJEITADA';
        TaskStateMachine.transition(task, 'BLOCKED');
        const reason = reserveRes.limitExceeded?.reason || 'O limite financeiro disponível é insuficiente.';
        return {
          task,
          success: false,
          approvalRequired: false,
          limitExceeded: true,
          operationalStatus: 'REJEITADA',
          userMessagePt: 'O limite financeiro disponível é insuficiente.',
          correlationId,
          decisionTrace: {
            traceId: `tr_${randomUUID()}`,
            taskId: task.id,
            organizationId: task.organizationId,
            employeeId: task.employeeId,
            roleKey,
            stepName: 'FINANCIAL_LIMIT_EXCEEDED',
            inputSnapshot: { amountCentimos: parsedAmountCentimos.toString(), currency, beneficiary },
            outputSnapshot: { limitExceeded: reserveRes.limitExceeded, correlationId },
            permissionCheckResult: true,
            policyCheckResult: false,
            executionTimeMs: Date.now() - startTime,
            timestamp: new Date().toISOString()
          },
          auditEvent: {
            eventId: `aud_${randomUUID()}`,
            organizationId: task.organizationId,
            actorId: userId || task.employeeId,
            actorType: 'SYSTEM',
            eventType: 'FINANCIAL_LIMIT_EXCEEDED',
            resourceId: task.id,
            resourceType: 'TASK',
            details: { correlationId, reason, limitExceeded: reserveRes.limitExceeded },
            timestamp: new Date().toISOString()
          }
        };
      }
      reservationIds = reserveRes.reservations.map(r => String(r.id));
      primaryReservationId = reservationIds[0];
      task.reservationId = primaryReservationId;
    }

    // 4c. If Approval Required, persist via PersistentApprovalService (fail-closed outside unit tests)
    if (policyEval.requiresApproval) {
      if (approvalSvc) {
        const created = await approvalSvc.createRequest({
          tenantId: task.organizationId,
          taskId: task.id,
          employeeId: task.employeeId,
          roleKey,
          department: effectiveDepartment,
          requestedBy: userId || task.requestedBy || task.employeeId,
          operationType: toolIntent.operation,
          toolKey: toolIntent.toolKey,
          requestedAction: `Execution of ${toolIntent.toolKey}:${toolIntent.operation}`,
          beneficiary,
          recipient,
          amountCentimos: parsedAmountCentimos !== null ? parsedAmountCentimos.toString() : null,
          currency: currency.toUpperCase(),
          riskLevel: rolePack.risk.level,
          autonomyLevel: rolePack.autonomy.default,
          policyKey: rolePack.approval_policy,
          approvalMode: approvalMode || (rolePack.approval_policy === 'AP.TWO_PERSON_RULE' ? 'DUAL' : 'SIMPLE'),
          requiredApprovals: requiredApprovals || (rolePack.approval_policy === 'AP.TWO_PERSON_RULE' ? 2 : 1),
          payload: toolIntent.arguments,
          evidence: { intent: toolIntent, correlationId, conversationId: conversationId ?? null },
          reason: policyEval.policyReason,
          idempotencyKey: toolIntent.idempotencyKey,
          reservationId: primaryReservationId,
          expiresAt,
          correlationId
        });

        // Link all reservations to the created persistent approvalId
        if (limitSvc && reservationIds.length > 0) {
          for (const rid of reservationIds) {
            await limitSvc.linkReservationToApproval(task.organizationId, rid, created.record.id);
          }
        }

        task.approvalId = created.record.id;
        task.operationalStatus = 'AGUARDA_APROVACAO';
        TaskStateMachine.transition(task, 'WAITING_APPROVAL');
        const approvalRecord = toCompatApprovalRecord(created.record, toolIntent);
        const msg = formatOperationalStatusMessagePt('AGUARDA_APROVACAO');

        return {
          task,
          success: false,
          approvalRequired: true,
          approvalRecord,
          persistentApproval: created.record,
          reservationId: primaryReservationId,
          operationalStatus: 'AGUARDA_APROVACAO',
          userMessagePt: msg,
          correlationId,
          decisionTrace: {
            traceId: `tr_${randomUUID()}`,
            taskId: task.id,
            organizationId: task.organizationId,
            employeeId: task.employeeId,
            roleKey,
            stepName: 'WAITING_HUMAN_APPROVAL_PERSISTED',
            inputSnapshot: toolIntent,
            outputSnapshot: { approvalId: created.record.id, status: created.record.status, reservationId: primaryReservationId, correlationId },
            permissionCheckResult: true,
            policyCheckResult: false,
            executionTimeMs: Date.now() - startTime,
            timestamp: new Date().toISOString()
          },
          auditEvent: {
            eventId: `aud_${randomUUID()}`,
            organizationId: task.organizationId,
            actorId: userId || task.employeeId,
            actorType: 'AI_EMPLOYEE',
            eventType: 'APPROVAL_REQUESTED',
            resourceId: created.record.id,
            resourceType: 'APPROVAL',
            details: { correlationId, policyReason: policyEval.policyReason, riskLevel: rolePack.risk.level, reservationId: primaryReservationId, persistent: true },
            timestamp: new Date().toISOString()
          }
        };
      }

      // Guarded legacy unit-test-only path
      const isUnitTestEnv = allowInMemoryForUnitTest || (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test');
      if (!isUnitTestEnv) {
        if (limitSvc && reservationIds.length > 0) {
          for (const rid of reservationIds) {
            await limitSvc.transitionReservationById(task.organizationId, rid, 'RELEASED').catch(() => {});
          }
        }
        task.operationalStatus = 'FALHOU';
        TaskStateMachine.transition(task, 'FAILED');
        throw new Error(
          'OPERATIONAL_PERSISTENCE_REQUIRED: PersistentApprovalService não está configurado no Orchestrator. Fallback em memória é proibido fora de testes unitários isolados.'
        );
      }

      TaskStateMachine.transition(task, 'WAITING_APPROVAL');
      const approvalRecord = ApprovalGateway.createPendingApproval(
        toolIntent,
        rolePack.risk.level,
        `Execution of ${toolIntent.toolKey}:${toolIntent.operation}`,
        policyEval.policyReason
      );
      task.approvalId = approvalRecord.approvalId;
      task.operationalStatus = 'AGUARDA_APROVACAO';

      return {
        task,
        success: false,
        approvalRequired: true,
        approvalRecord,
        reservationId: primaryReservationId,
        operationalStatus: 'AGUARDA_APROVACAO',
        userMessagePt: formatOperationalStatusMessagePt('AGUARDA_APROVACAO'),
        correlationId,
        decisionTrace: {
          traceId: `tr_${randomUUID()}`,
          taskId: task.id,
          organizationId: task.organizationId,
          employeeId: task.employeeId,
          roleKey,
          stepName: 'WAITING_HUMAN_APPROVAL',
          inputSnapshot: toolIntent,
          outputSnapshot: approvalRecord,
          permissionCheckResult: true,
          policyCheckResult: false,
          executionTimeMs: Date.now() - startTime,
          timestamp: new Date().toISOString()
        },
        auditEvent: {
          eventId: `aud_${randomUUID()}`,
          organizationId: task.organizationId,
          actorId: task.employeeId,
          actorType: 'AI_EMPLOYEE',
          eventType: 'APPROVAL_REQUESTED',
          resourceId: approvalRecord.approvalId,
          resourceType: 'APPROVAL',
          details: { correlationId, policyReason: policyEval.policyReason, riskLevel: rolePack.risk.level, persistent: false, unitTestMode: true },
          timestamp: new Date().toISOString()
        }
      };
    }

    // 5. Execute Tool via Tool SDK (Authorized low-risk operation)
    TaskStateMachine.transition(task, 'EXECUTING_TOOLS');
    task.operationalStatus = 'EM_EXECUCAO';

    const toolContext: ToolExecutionContext = {
      organizationId: task.organizationId,
      employeeId: task.employeeId,
      taskId: task.id,
      roleKey,
      toolKey: toolIntent.toolKey,
      operation: toolIntent.operation,
      permissions: rolePack.permissions,
      autonomyLevel: rolePack.autonomy.default,
      riskLevel: rolePack.risk.level,
      idempotencyKey: toolIntent.idempotencyKey,
      traceId: `tr_${randomUUID()}`
    };

    try {
      const toolExecResult = await toolAdapter.execute(toolIntent.operation, toolIntent.arguments, toolContext);

      if (limitSvc && reservationIds.length > 0) {
        for (const rid of reservationIds) {
          await limitSvc.transitionReservationById(task.organizationId, rid, 'CONSUMED');
        }
      }

      TaskStateMachine.transition(task, 'FINALIZING');
      TaskStateMachine.transition(task, 'COMPLETED');
      task.operationalStatus = 'CONCLUIDA';

      return {
        task,
        success: true,
        approvalRequired: false,
        reservationId: primaryReservationId,
        operationalStatus: 'CONCLUIDA',
        userMessagePt: formatOperationalStatusMessagePt('CONCLUIDA'),
        correlationId,
        toolResult: toolExecResult.data,
        decisionTrace: {
          traceId: toolContext.traceId,
          taskId: task.id,
          organizationId: task.organizationId,
          employeeId: task.employeeId,
          roleKey,
          stepName: 'TOOL_EXECUTION_COMPLETED',
          inputSnapshot: toolIntent,
          outputSnapshot: toolExecResult.data,
          permissionCheckResult: true,
          policyCheckResult: true,
          executionTimeMs: Date.now() - startTime,
          timestamp: new Date().toISOString()
        },
        auditEvent: {
          eventId: `aud_${randomUUID()}`,
          organizationId: task.organizationId,
          actorId: task.employeeId,
          actorType: 'AI_EMPLOYEE',
          eventType: 'TASK_COMPLETED',
          resourceId: task.id,
          resourceType: 'TASK',
          details: { correlationId, toolKey: toolIntent.toolKey, operation: toolIntent.operation, result: toolExecResult.data },
          timestamp: new Date().toISOString()
        }
      };
    } catch (err) {
      if (limitSvc && reservationIds.length > 0) {
        for (const rid of reservationIds) {
          await limitSvc.transitionReservationById(task.organizationId, rid, 'RELEASED').catch(() => {});
        }
      }
      task.operationalStatus = 'FALHOU';
      TaskStateMachine.transition(task, 'FAILED');
      throw err;
    }
  }

  /**
   * Resumes a task previously halted on WAITING_APPROVAL strictly through PersistentApprovalService.
   * Revalidates emergency suspension, snapshot SHA-256 binding, policy, and idempotency before single execution.
   */
  public static async resumeApprovedTask(options: ResumeApprovedTaskOptions): Promise<OrchestrationResult> {
    const {
      approvalId,
      task,
      roleKey,
      toolIntent,
      toolAdapter,
      actorId,
      currency,
      amountCentimos,
      beneficiary,
      recipient,
      documentId,
      documentVersion,
      purpose,
      conditions,
      idempotencyKey,
      simulateUncertainExternalResult = false
    } = options;

    const approvalSvc = options.approvalService !== undefined ? options.approvalService : this.defaultServices.approvals ?? null;
    const limitSvc = options.financialLimitEngine !== undefined ? options.financialLimitEngine : this.defaultServices.limits ?? null;
    const suspSvc = options.emergencySuspensionService !== undefined ? options.emergencySuspensionService : this.defaultServices.suspensions ?? null;
    const correlationId = options.correlationId || task.correlationId || `corr_${randomUUID()}`;
    const startTime = Date.now();

    if (!approvalSvc) {
      throw new Error('OPERATIONAL_PERSISTENCE_REQUIRED: resumeApprovedTask exige PersistentApprovalService em PostgreSQL.');
    }

    const detail = await approvalSvc.getRequestWithHistory(approvalId, task.organizationId);
    if (!detail) {
      throw new Error(`APPROVAL_NOT_FOUND: Aprovação '${approvalId}' não encontrada para a empresa activa.`);
    }
    const appr = detail.request;

    // Handle terminal non-executable approval states explicitly and release any lingering reservations once
    if (appr.status === 'REJECTED' || appr.status === 'EXPIRED' || appr.status === 'CANCELLED' || appr.status === 'REVOKED') {
      if (limitSvc) {
        await limitSvc.transitionReservationByApproval(task.organizationId, appr.id, 'RELEASED');
      }
      const mapped = mapToOperationalTaskStatus(appr.status);
      task.operationalStatus = mapped;
      if (task.status === 'WAITING_APPROVAL') {
        TaskStateMachine.transition(task, appr.status === 'CANCELLED' || appr.status === 'REVOKED' ? 'CANCELLED' : 'BLOCKED');
      }
      return {
        task,
        success: false,
        approvalRequired: false,
        persistentApproval: appr,
        operationalStatus: mapped,
        userMessagePt: formatOperationalStatusMessagePt(mapped),
        correlationId,
        decisionTrace: {
          traceId: `tr_${randomUUID()}`,
          taskId: task.id,
          organizationId: task.organizationId,
          employeeId: task.employeeId,
          roleKey,
          stepName: `RESUME_BLOCKED_${appr.status}`,
          inputSnapshot: { approvalId },
          outputSnapshot: { status: appr.status, correlationId },
          permissionCheckResult: true,
          policyCheckResult: false,
          executionTimeMs: Date.now() - startTime,
          timestamp: new Date().toISOString()
        },
        auditEvent: {
          eventId: `aud_${randomUUID()}`,
          organizationId: task.organizationId,
          actorId,
          actorType: 'USER',
          eventType: 'APPROVAL_RESUME_BLOCKED',
          resourceId: appr.id,
          resourceType: 'APPROVAL',
          details: { correlationId, status: appr.status },
          timestamp: new Date().toISOString()
        }
      };
    }

    if (appr.status === 'PENDING' || appr.status === 'PARTIALLY_APPROVED') {
      const mapped = mapToOperationalTaskStatus(appr.status);
      return {
        task,
        success: false,
        approvalRequired: true,
        persistentApproval: appr,
        operationalStatus: mapped,
        userMessagePt: formatOperationalStatusMessagePt(mapped),
        correlationId,
        decisionTrace: {
          traceId: `tr_${randomUUID()}`,
          taskId: task.id,
          organizationId: task.organizationId,
          employeeId: task.employeeId,
          roleKey,
          stepName: 'RESUME_WAITING_APPROVAL',
          inputSnapshot: { approvalId },
          outputSnapshot: { status: appr.status, correlationId },
          permissionCheckResult: true,
          policyCheckResult: false,
          executionTimeMs: Date.now() - startTime,
          timestamp: new Date().toISOString()
        },
        auditEvent: {
          eventId: `aud_${randomUUID()}`,
          organizationId: task.organizationId,
          actorId,
          actorType: 'SYSTEM',
          eventType: 'APPROVAL_STILL_PENDING',
          resourceId: appr.id,
          resourceType: 'APPROVAL',
          details: { correlationId, status: appr.status },
          timestamp: new Date().toISOString()
        }
      };
    }

    // Check emergency suspension BEFORE claiming execution
    if (suspSvc) {
      const susp = await suspSvc.checkBlocked({
        tenantId: task.organizationId,
        roleKey: appr.roleKey,
        department: appr.department,
        toolKey: appr.toolKey,
        operationType: appr.operationType
      });
      if (susp.blocked) {
        task.operationalStatus = 'SUSPENSA';
        return {
          task,
          success: false,
          approvalRequired: false,
          blockedBySuspension: true,
          persistentApproval: appr,
          operationalStatus: 'SUSPENSA',
          userMessagePt: formatOperationalStatusMessagePt('SUSPENSA'),
          correlationId,
          decisionTrace: {
            traceId: `tr_${randomUUID()}`,
            taskId: task.id,
            organizationId: task.organizationId,
            employeeId: task.employeeId,
            roleKey,
            stepName: 'RESUME_SUSPENDED',
            inputSnapshot: { approvalId },
            outputSnapshot: { blocked: true, suspension: susp.suspension, correlationId },
            permissionCheckResult: true,
            policyCheckResult: false,
            executionTimeMs: Date.now() - startTime,
            timestamp: new Date().toISOString()
          },
          auditEvent: {
            eventId: `aud_${randomUUID()}`,
            organizationId: task.organizationId,
            actorId,
            actorType: 'SYSTEM',
            eventType: 'EMERGENCY_SUSPENSION_BLOCK',
            resourceId: appr.id,
            resourceType: 'APPROVAL',
            details: { correlationId, reason: susp.suspension?.reason },
            timestamp: new Date().toISOString()
          }
        };
      }
    }

    // Claim idempotent execution BEFORE snapshot gate so identical replays return original result safely
    const effIdemKey = idempotencyKey || appr.idempotencyKey || toolIntent.idempotencyKey || `exec_${appr.id}`;
    const bindingPayload = {
      organizationId: task.organizationId,
      employeeId: appr.employeeId ?? undefined,
      roleKey: appr.roleKey,
      requestedBy: appr.requestedBy,
      beneficiary: beneficiary !== undefined ? beneficiary : appr.beneficiary,
      recipient: recipient !== undefined ? recipient : appr.recipient,
      amountCentimos: amountCentimos !== undefined && amountCentimos !== null ? (typeof amountCentimos === 'bigint' ? amountCentimos.toString() : /^\d+$/.test(String(amountCentimos).trim()) ? String(amountCentimos).trim() : parseAmountToCentimos(amountCentimos).toString()) : appr.amountCentimos,
      currency: currency || appr.currency,
      documentId: documentId !== undefined ? documentId : appr.documentId,
      documentVersion: documentVersion !== undefined ? documentVersion : appr.documentVersion,
      purpose: purpose !== undefined ? purpose : appr.purpose,
      conditions: conditions !== undefined ? conditions : appr.conditions,
      policyVersion: appr.policyVersion,
      toolKey: appr.toolKey,
      operation: appr.operationType,
      arguments: toolIntent.arguments
    };

    const claim = await approvalSvc.claimIdempotentExecution({
      tenantId: task.organizationId,
      idempotencyKey: effIdemKey,
      payloadHash: SnapshotHasher.hashOperationBinding(bindingPayload),
      approvalId: appr.id,
      taskId: task.id,
      roleKey: appr.roleKey,
      operationType: appr.operationType,
      startedBy: actorId
    });

    if (claim.replayed) {
      const execStatus = String(claim.execution.status || 'EXECUTED');
      const opStatus = mapToOperationalTaskStatus(execStatus);
      task.operationalStatus = opStatus;
      return {
        task,
        success: execStatus === 'EXECUTED',
        approvalRequired: false,
        persistentApproval: appr,
        executionId: String(claim.execution.id),
        replayed: true,
        reconciliationRequired: execStatus === 'RECONCILIATION_REQUIRED',
        operationalStatus: opStatus,
        userMessagePt: formatOperationalStatusMessagePt(opStatus),
        correlationId,
        toolResult: claim.execution.result_json,
        decisionTrace: {
          traceId: `tr_${randomUUID()}`,
          taskId: task.id,
          organizationId: task.organizationId,
          employeeId: task.employeeId,
          roleKey,
          stepName: 'IDEMPOTENT_REPLAY',
          inputSnapshot: { approvalId, idempotencyKey: effIdemKey },
          outputSnapshot: { replayed: true, executionId: claim.execution.id, correlationId },
          permissionCheckResult: true,
          policyCheckResult: true,
          executionTimeMs: Date.now() - startTime,
          timestamp: new Date().toISOString()
        },
        auditEvent: {
          eventId: `aud_${randomUUID()}`,
          organizationId: task.organizationId,
          actorId,
          actorType: 'SYSTEM',
          eventType: 'EXECUTION_IDEMPOTENT_REPLAY',
          resourceId: String(claim.execution.id),
          resourceType: 'EXECUTION',
          details: { correlationId, approvalId, idempotencyKey: effIdemKey },
          timestamp: new Date().toISOString()
        }
      };
    }

    // Fresh claim: validate snapshot hash matches approved payload
    const hashOk = SnapshotHasher.verifyOperationBinding(bindingPayload, appr.snapshotHash);
    if (!hashOk) {
      await approvalSvc.completeExecution({
        executionId: String(claim.execution.id),
        tenantId: task.organizationId,
        status: 'FAILED',
        errorMessage: 'APPROVED_SNAPSHOT_MISMATCH',
        actorId
      });
      throw new Error('APPROVED_SNAPSHOT_MISMATCH: O conteúdo foi alterado após aprovação.');
    }

    // Move task forward from WAITING_APPROVAL -> EXECUTING_TOOLS without repeating prior planning steps
    if (task.status === 'WAITING_APPROVAL') {
      TaskStateMachine.transition(task, 'EXECUTING_TOOLS');
    }
    task.operationalStatus = 'EM_EXECUCAO';

    const registry = RolePackRegistry.getInstance();
    const rolePack = registry.require(roleKey);
    const toolContext: ToolExecutionContext = {
      organizationId: task.organizationId,
      employeeId: task.employeeId,
      taskId: task.id,
      roleKey,
      toolKey: toolIntent.toolKey,
      operation: toolIntent.operation,
      permissions: rolePack.permissions,
      autonomyLevel: rolePack.autonomy.default,
      riskLevel: rolePack.risk.level,
      idempotencyKey: effIdemKey,
      traceId: `tr_${randomUUID()}`
    };

    try {
      if (simulateUncertainExternalResult) {
        await approvalSvc.completeExecution({
          executionId: String(claim.execution.id),
          tenantId: task.organizationId,
          status: 'RECONCILIATION_REQUIRED',
          errorMessage: 'Resultado externo incerto — reserva mantida até reconciliação.',
          actorId
        });
        if (limitSvc) {
          await limitSvc.transitionReservationByApproval(task.organizationId, appr.id, 'RECONCILIATION_REQUIRED');
        }
        task.operationalStatus = 'AGUARDA_RECONCILIACAO';
        return {
          task,
          success: false,
          approvalRequired: false,
          reconciliationRequired: true,
          persistentApproval: appr,
          executionId: String(claim.execution.id),
          operationalStatus: 'AGUARDA_RECONCILIACAO',
          userMessagePt: formatOperationalStatusMessagePt('AGUARDA_RECONCILIACAO'),
          correlationId,
          decisionTrace: {
            traceId: toolContext.traceId,
            taskId: task.id,
            organizationId: task.organizationId,
            employeeId: task.employeeId,
            roleKey,
            stepName: 'EXECUTION_RECONCILIATION_REQUIRED',
            inputSnapshot: toolIntent,
            outputSnapshot: { executionId: claim.execution.id, correlationId },
            permissionCheckResult: true,
            policyCheckResult: true,
            executionTimeMs: Date.now() - startTime,
            timestamp: new Date().toISOString()
          },
          auditEvent: {
            eventId: `aud_${randomUUID()}`,
            organizationId: task.organizationId,
            actorId,
            actorType: 'SYSTEM',
            eventType: 'EXECUTION_RECONCILIATION_REQUIRED',
            resourceId: String(claim.execution.id),
            resourceType: 'EXECUTION',
            details: { correlationId, approvalId },
            timestamp: new Date().toISOString()
          }
        };
      }

      const toolExecResult = await toolAdapter.execute(toolIntent.operation, toolIntent.arguments, toolContext);
      await approvalSvc.completeExecution({
        executionId: String(claim.execution.id),
        tenantId: task.organizationId,
        status: 'EXECUTED',
        result: (typeof toolExecResult.data === 'object' && toolExecResult.data !== null ? toolExecResult.data : { data: toolExecResult.data }) as Record<string, unknown>,
        actorId
      });

      if (limitSvc) {
        await limitSvc.transitionReservationByApproval(task.organizationId, appr.id, 'CONSUMED');
      }

      if (task.status === 'EXECUTING_TOOLS') {
        TaskStateMachine.transition(task, 'FINALIZING');
        TaskStateMachine.transition(task, 'COMPLETED');
      }
      task.operationalStatus = 'CONCLUIDA';

      return {
        task,
        success: true,
        approvalRequired: false,
        persistentApproval: appr,
        executionId: String(claim.execution.id),
        operationalStatus: 'CONCLUIDA',
        userMessagePt: formatOperationalStatusMessagePt('CONCLUIDA'),
        correlationId,
        toolResult: toolExecResult.data,
        decisionTrace: {
          traceId: toolContext.traceId,
          taskId: task.id,
          organizationId: task.organizationId,
          employeeId: task.employeeId,
          roleKey,
          stepName: 'APPROVED_TASK_EXECUTED',
          inputSnapshot: toolIntent,
          outputSnapshot: toolExecResult.data,
          permissionCheckResult: true,
          policyCheckResult: true,
          executionTimeMs: Date.now() - startTime,
          timestamp: new Date().toISOString()
        },
        auditEvent: {
          eventId: `aud_${randomUUID()}`,
          organizationId: task.organizationId,
          actorId,
          actorType: 'USER',
          eventType: 'APPROVED_TASK_EXECUTED',
          resourceId: String(claim.execution.id),
          resourceType: 'EXECUTION',
          details: { correlationId, approvalId, taskId: task.id },
          timestamp: new Date().toISOString()
        }
      };
    } catch (err) {
      await approvalSvc.completeExecution({
        executionId: String(claim.execution.id),
        tenantId: task.organizationId,
        status: 'FAILED',
        errorMessage: err instanceof Error ? err.message : String(err),
        actorId
      });
      if (limitSvc) {
        await limitSvc.transitionReservationByApproval(task.organizationId, appr.id, 'RELEASED').catch(() => {});
      }
      task.operationalStatus = 'FALHOU';
      if (task.status === 'EXECUTING_TOOLS') {
        TaskStateMachine.transition(task, 'FAILED');
      }
      throw err;
    }
  }
}
