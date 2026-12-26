import {
  ToolCallIntent,
  RiskLevel,
  AutonomyLevel,
  ApprovalPolicy,
  ApprovalStatus,
  PolicyDecisionOutcome,
  PolicyDecisionRecord,
  safeUUID
} from '@ai-employee/shared';
import { AUTONOMY_DEFINITIONS, getAutonomyRank, isSensitiveOperation } from './AutonomyModel.js';

export const VALID_APPROVAL_POLICIES = new Set<string>([
  'AP.NONE',
  'AP.HUMAN_REQUIRED',
  'AP.SUPERVISOR_ONLY',
  'AP.TWO_PERSON_RULE'
]);

export interface FinancialLimitCheckInput {
  configured: boolean;
  withinLimit: boolean;
  exceeded?: boolean;
  reason?: string;
}

export interface PolicyEvaluationRequest {
  intent: ToolCallIntent;
  riskLevel: RiskLevel;
  autonomyLevel: AutonomyLevel;
  approvalPolicy: ApprovalPolicy | string;
  policyVersion?: string;
  policyStatus?: 'ACTIVE' | 'DISABLED' | 'EXPIRED' | 'MISSING';
  policyExpiresAt?: string | null;
  policyServiceAvailable?: boolean;
  userId?: string;
  requireUserIdentity?: boolean;
  department?: string;
  resource?: string;
  employeeExists?: boolean;
  employeeSuspended?: boolean;
  suspensionActive?: boolean;
  suspensionScope?: string;
  suspensionReason?: string;
  permissionGranted?: boolean;
  selfAutonomyEscalation?: boolean;
  delegationExceedsCompetence?: boolean;
  permissionsChangedMidTask?: boolean;
  contextComplete?: boolean;
  isIrreversible?: boolean;
  amount?: number;
  amountCentimos?: string | number | bigint;
  currency?: string;
  fxRateAuthorized?: boolean;
  externalRecipient?: boolean;
  financialLimitResult?: FinancialLimitCheckInput;
  existingApprovalStatus?: ApprovalStatus;
  approvalValidated?: boolean;
  approvalReference?: string;
  correlationId?: string;
  evidenceRef?: string;
}

export interface PolicyEvaluationResult {
  allowed: boolean;
  requiresApproval: boolean;
  outcome: PolicyDecisionOutcome;
  policyReason: string;
  evaluatedRisk: RiskLevel;
  policyName: string;
  record: PolicyDecisionRecord;
}

export class PolicyEngine {
  public static evaluatePolicy(request: PolicyEvaluationRequest): PolicyEvaluationResult {
    const decidedAt = new Date().toISOString();
    const policyVersion = request?.policyVersion || '2.0.0-ae01.1';
    const currency = String(request?.currency || 'AOA').trim().toUpperCase();
    const intent = request?.intent;

    const build = (
      outcome: PolicyDecisionOutcome,
      policyName: string,
      policyReason: string,
      approvalRefOverride?: string
    ): PolicyEvaluationResult => {
      const allowed = outcome === 'ALLOW';
      const requiresApproval = outcome === 'REQUIRE_APPROVAL' || outcome === 'REQUIRE_ADDITIONAL_APPROVAL';
      const record: PolicyDecisionRecord = {
        decisionId: `pdec_${safeUUID()}`,
        organizationId: intent?.organizationId || '',
        userId: request?.userId,
        employeeId: intent?.employeeId,
        roleKey: intent?.roleKey,
        department: request?.department,
        operation: intent?.operation || '',
        resource: request?.resource || intent?.toolKey,
        riskLevel: request?.riskLevel || 'R3',
        autonomyLevel: request?.autonomyLevel || 'L0',
        amount: typeof request?.amount === 'number' && Number.isFinite(request.amount) ? request.amount : undefined,
        amountCentimos: request?.amountCentimos !== undefined ? String(request.amountCentimos) : undefined,
        currency,
        policyApplied: policyName,
        policyVersion,
        outcome,
        allowed,
        reason: policyReason,
        decidedAt,
        taskId: intent?.taskId,
        correlationId: request?.correlationId,
        approvalReference: approvalRefOverride || request?.approvalReference,
        evidenceRef: request?.evidenceRef
      };
      return {
        allowed,
        requiresApproval,
        outcome,
        policyReason,
        evaluatedRisk: record.riskLevel,
        policyName,
        record
      };
    };

    try {
      // 1. Policy service availability (fail-closed)
      if (request.policyServiceAvailable === false) {
        return build(
          'POLICY_UNAVAILABLE',
          'POL_SERVICE_UNAVAILABLE',
          'Serviço de políticas temporariamente indisponível. Execução bloqueada por segurança (fail-closed).'
        );
      }

      // 2. Mandatory context validation
      if (!intent || typeof intent !== 'object') {
        return build('INSUFFICIENT_CONTEXT', 'POL_MISSING_INTENT', 'Intenção de execução ausente.');
      }
      if (!intent.organizationId || !String(intent.organizationId).trim()) {
        return build('INSUFFICIENT_CONTEXT', 'POL_MISSING_ORGANIZATION', 'Identificador da empresa obrigatório não fornecido.');
      }
      if ((!intent.employeeId || !String(intent.employeeId).trim()) && (!intent.roleKey || !String(intent.roleKey).trim())) {
        return build('INSUFFICIENT_CONTEXT', 'POL_MISSING_EMPLOYEE', 'Identificador do funcionário digital não fornecido.');
      }
      if (!intent.operation || !String(intent.operation).trim()) {
        return build('INSUFFICIENT_CONTEXT', 'POL_MISSING_OPERATION', 'Operação solicitada não especificada.');
      }
      if (request.requireUserIdentity && (!request.userId || !String(request.userId).trim())) {
        return build('INSUFFICIENT_CONTEXT', 'POL_MISSING_USER_IDENTITY', 'Identidade do utilizador obrigatória não fornecida.');
      }
      if (request.contextComplete === false) {
        return build('INSUFFICIENT_CONTEXT', 'POL_INCOMPLETE_CONTEXT', 'Contexto insuficiente para validar autorização.');
      }

      // 3. Employee existence & Emergency suspension check
      if (request.employeeExists === false) {
        return build('DENY', 'POL_EMPLOYEE_NOT_FOUND', 'Funcionário digital inexistente ou não autorizado nesta empresa.');
      }
      if (request.suspensionActive === true || request.employeeSuspended === true) {
        const scope = request.suspensionScope ? ` (${request.suspensionScope})` : '';
        const detail = request.suspensionReason ? `: ${request.suspensionReason}` : '.';
        return build('SUSPENDED', 'POL_EMERGENCY_SUSPENSION_ACTIVE', `Operação suspensa por medida de emergência${scope}${detail}`);
      }

      // 4. Policy existence, validity, status & expiration (FAIL-CLOSED — resolves RSK-01)
      if (!request.approvalPolicy || !VALID_APPROVAL_POLICIES.has(String(request.approvalPolicy))) {
        return build(
          'INVALID_POLICY',
          'POL_UNKNOWN_POLICY_FAIL_CLOSED',
          `Política de aprovação desconhecida ou ausente ('${String(request.approvalPolicy || '')}'). Execução bloqueada.`
        );
      }
      if (request.policyStatus === 'MISSING') {
        return build('INVALID_POLICY', 'POL_MISSING_POLICY', 'Política operacional inexistente.');
      }
      if (request.policyStatus === 'DISABLED') {
        return build('INVALID_POLICY', 'POL_DISABLED_POLICY', 'Política operacional desactivada.');
      }
      if (request.policyStatus === 'EXPIRED') {
        return build('INVALID_POLICY', 'POL_EXPIRED_POLICY', 'Política operacional expirada.');
      }
      if (request.policyExpiresAt && new Date(request.policyExpiresAt).getTime() < Date.now()) {
        return build('INVALID_POLICY', 'POL_EXPIRED_POLICY', 'Prazo de validade da política operacional expirado.');
      }

      // 5. Permission, autonomy, delegation & escalation checks
      if (request.selfAutonomyEscalation === true) {
        return build('DENY', 'POL_SELF_ESCALATION_BLOCKED', 'Um funcionário digital não pode elevar o próprio nível de autonomia.');
      }
      if (request.delegationExceedsCompetence === true) {
        return build('DENY', 'POL_DELEGATION_SCOPE_EXCEEDED', 'Delegação sem competência suficiente para a operação solicitada.');
      }
      if (request.permissionsChangedMidTask === true) {
        return build('DENY', 'POL_PERMISSIONS_CHANGED_MID_TASK', 'As permissões foram alteradas durante a tarefa. Revalidação obrigatória.');
      }
      if (request.permissionGranted === false) {
        return build('DENY', 'POL_INSUFFICIENT_PERMISSION', 'Permissão insuficiente para executar esta operação.');
      }

      const autonomyRank = getAutonomyRank(request.autonomyLevel);
      if (autonomyRank < 0) {
        return build('INVALID_POLICY', 'POL_INVALID_AUTONOMY_LEVEL', `Nível de autonomia inválido ('${String(request.autonomyLevel)}').`);
      }

      // 6. Existing approval revalidation checks
      if (request.existingApprovalStatus === 'EXPIRED') {
        return build('DENY', 'POL_APPROVAL_EXPIRED', 'A aprovação referenciada expirou e já não é válida.');
      }
      if (request.existingApprovalStatus === 'REVOKED') {
        return build('DENY', 'POL_APPROVAL_REVOKED', 'A aprovação referenciada foi revogada antes da execução.');
      }
      if (request.existingApprovalStatus === 'REJECTED') {
        return build('DENY', 'POL_APPROVAL_REJECTED', 'A operação foi rejeitada e não pode ser executada.');
      }
      if (request.existingApprovalStatus === 'CANCELLED') {
        return build('DENY', 'POL_APPROVAL_CANCELLED', 'O pedido de aprovação foi cancelado.');
      }

      // 7. Monetary amount & currency validation (AOA-first; replaces hardcoded EUR 1 000)
      if (request.amount !== undefined) {
        if (typeof request.amount !== 'number' || !Number.isFinite(request.amount) || request.amount < 0) {
          return build('INSUFFICIENT_CONTEXT', 'POL_INVALID_MONETARY_AMOUNT', 'Valor monetário inválido ou negativo.');
        }
        if (request.amount > 0 && currency !== 'AOA' && request.fxRateAuthorized !== true) {
          return build(
            'INVALID_POLICY',
            'POL_MISSING_FX_CONVERSION_POLICY',
            `Operação em moeda estrangeira (${currency}) sem política de conversão autorizada para AOA.`
          );
        }
      }

      // 8. Financial limit check
      if (request.financialLimitResult?.exceeded === true) {
        return build(
          'LIMIT_EXCEEDED',
          'POL_FINANCIAL_LIMIT_EXCEEDED',
          request.financialLimitResult.reason || 'Limite financeiro configurado ultrapassado.'
        );
      }

      // 9. Explicit validated approval bypasses only approval-gate rules (still enforces all checks above)
      if (request.approvalValidated === true) {
        return build(
          'ALLOW',
          'POL_REVALIDATED_APPROVED_ALLOW',
          'Aprovação válida reconfirmada juntamente com limites, permissões e estado de emergência.'
        );
      }

      // 10. Two-person rule & high-risk invariants (R4 / R5)
      if (request.approvalPolicy === 'AP.TWO_PERSON_RULE') {
        return build(
          'REQUIRE_ADDITIONAL_APPROVAL',
          'POL_TWO_PERSON_RULE',
          'Política AP.TWO_PERSON_RULE exige duas aprovações humanas independentes.'
        );
      }

      if (request.riskLevel === 'R4' || request.riskLevel === 'R5') {
        return build(
          'REQUIRE_APPROVAL',
          'POL_HIGH_RISK_MANDATORY_APPROVAL',
          `Operação de risco elevado (${request.riskLevel}). Aprovação humana obrigatória.`
        );
      }

      if (request.approvalPolicy === 'AP.HUMAN_REQUIRED' || request.approvalPolicy === 'AP.SUPERVISOR_ONLY') {
        return build(
          'REQUIRE_APPROVAL',
          'POL_ROLEPACK_EXPLICIT_APPROVAL',
          `A política configurada (${request.approvalPolicy}) exige aprovação humana.`
        );
      }

      // 11. AP.NONE NEVER means unlimited authorization — sensitive/irreversible operations require HITL
      if (request.isIrreversible === true || isSensitiveOperation(intent.operation)) {
        return build(
          'REQUIRE_APPROVAL',
          'POL_SENSITIVE_OPERATION_REQUIRES_APPROVAL',
          `Operação sensível ou irreversível ('${intent.operation}') exige aprovação humana mesmo sob AP.NONE.`
        );
      }

      // 12. Monetary transactions require explicit configured AOA limit check
      if (request.amount !== undefined && request.amount > 0) {
        if (!request.financialLimitResult || !request.financialLimitResult.configured || !request.financialLimitResult.withinLimit) {
          return build(
            'REQUIRE_APPROVAL',
            'POL_MONETARY_LIMIT_NOT_CONFIGURED_OR_EXCEEDED',
            request.financialLimitResult?.reason ||
              `Operação monetária de ${request.amount.toFixed(2)} ${currency} exige limite financeiro configurado em AOA ou aprovação humana.`
          );
        }
      }

      // 13. External communications with autonomy < L4 require human approval
      if (request.externalRecipient === true && autonomyRank < AUTONOMY_DEFINITIONS.L4.rank) {
        return build(
          'REQUIRE_APPROVAL',
          'POL_EXTERNAL_COMMUNICATION_AUTONOMY_GATE',
          `Comunicação externa requer autonomia mínima L4 (actual: ${request.autonomyLevel}).`
        );
      }

      // 14. Authorized low-risk operation under valid AP.NONE policy
      return build(
        'ALLOW',
        'POL_EXPLICIT_LOW_RISK_ALLOW',
        'Operação de baixo risco expressamente autorizada dentro das permissões e políticas vigentes.'
      );
    } catch (err) {
      return build(
        'POLICY_UNAVAILABLE',
        'POL_INTERNAL_ERROR_FAIL_CLOSED',
        `Falha interna ao avaliar política (${err instanceof Error ? err.message : 'erro desconhecido'}). Bloqueado por segurança.`
      );
    }
  }
}
