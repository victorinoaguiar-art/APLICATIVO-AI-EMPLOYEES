export type RiskLevel = 'R0' | 'R1' | 'R2' | 'R3' | 'R4' | 'R5';

export type AutonomyLevel = 'L0' | 'L1' | 'L2' | 'L3' | 'L4' | 'L5';

export type RolePackLifecycle = 'draft' | 'validated' | 'certified' | 'marketplace_ready' | 'deprecated';

export type ApprovalPolicy = 'AP.NONE' | 'AP.HUMAN_REQUIRED' | 'AP.SUPERVISOR_ONLY' | 'AP.TWO_PERSON_RULE';

export type TaskStatus =
  | 'CREATED'
  | 'QUEUED'
  | 'RESOLVING_ROLE'
  | 'LOADING_CONTEXT'
  | 'AUTHORIZING'
  | 'ROUTING_MODEL'
  | 'PLANNING'
  | 'WAITING_TOOL'
  | 'WAITING_DATA'
  | 'WAITING_APPROVAL'
  | 'EXECUTING_TOOLS'
  | 'FINALIZING'
  | 'COMPLETED'
  | 'FAILED'
  | 'BLOCKED'
  | 'CANCELLED'
  | 'PAUSED_GLOBAL';

export type OperationalTaskStatus =
  | 'RECEBIDA'
  | 'EM_ANALISE'
  | 'EM_PROCESSAMENTO'
  | 'AGUARDA_INFORMACAO'
  | 'AGUARDA_APROVACAO'
  | 'PARCIALMENTE_APROVADA'
  | 'APROVADA'
  | 'EM_EXECUCAO'
  | 'SUSPENSA'
  | 'REJEITADA'
  | 'CANCELADA'
  | 'EXPIRADA'
  | 'CONCLUIDA'
  | 'FALHOU'
  | 'AGUARDA_RECONCILIACAO';

export function mapToOperationalTaskStatus(status: string | undefined | null): OperationalTaskStatus {
  switch (String(status || '').toUpperCase()) {
    case 'CREATED':
    case 'QUEUED':
    case 'RECEBIDA':
      return 'RECEBIDA';
    case 'RESOLVING_ROLE':
    case 'LOADING_CONTEXT':
    case 'AUTHORIZING':
    case 'EM_ANALISE':
      return 'EM_ANALISE';
    case 'ROUTING_MODEL':
    case 'PLANNING':
    case 'FINALIZING':
    case 'EM_PROCESSAMENTO':
      return 'EM_PROCESSAMENTO';
    case 'WAITING_DATA':
    case 'WAITING_TOOL':
    case 'AGUARDA_INFORMACAO':
      return 'AGUARDA_INFORMACAO';
    case 'WAITING_APPROVAL':
    case 'PENDING':
    case 'PENDING_HUMAN_APPROVAL':
    case 'AGUARDA_APROVACAO':
      return 'AGUARDA_APROVACAO';
    case 'PARTIALLY_APPROVED':
    case 'PARCIALMENTE_APROVADA':
      return 'PARCIALMENTE_APROVADA';
    case 'APPROVED':
    case 'APROVADA':
      return 'APROVADA';
    case 'EXECUTING':
    case 'EXECUTING_TOOLS':
    case 'EM_EXECUCAO':
      return 'EM_EXECUCAO';
    case 'SUSPENDED':
    case 'PAUSED_GLOBAL':
    case 'SUSPENSA':
      return 'SUSPENSA';
    case 'REJECTED':
    case 'BLOCKED':
    case 'REJEITADA':
      return 'REJEITADA';
    case 'CANCELLED':
    case 'REVOKED':
    case 'CANCELADA':
      return 'CANCELADA';
    case 'EXPIRED':
    case 'EXPIRADA':
      return 'EXPIRADA';
    case 'COMPLETED':
    case 'EXECUTED':
    case 'CONCLUIDA':
      return 'CONCLUIDA';
    case 'RECONCILIATION_REQUIRED':
    case 'AGUARDA_RECONCILIACAO':
      return 'AGUARDA_RECONCILIACAO';
    default:
      return 'FALHOU';
  }
}

export function formatOperationalStatusMessagePt(status: OperationalTaskStatus, detail?: string): string {
  switch (status) {
    case 'RECEBIDA':
      return 'A tarefa foi recebida e encontra-se em fila de processamento.';
    case 'EM_ANALISE':
      return 'A tarefa está em análise de permissões e políticas.';
    case 'EM_PROCESSAMENTO':
      return 'A tarefa está em processamento.';
    case 'AGUARDA_INFORMACAO':
      return detail || 'A tarefa aguarda informação adicional para prosseguir.';
    case 'AGUARDA_APROVACAO':
      return 'A tarefa foi preparada e aguarda aprovação.';
    case 'PARCIALMENTE_APROVADA':
      return 'A tarefa recebeu aprovação parcial e aguarda aprovações adicionais.';
    case 'APROVADA':
      return 'A operação foi aprovada e está em processamento.';
    case 'EM_EXECUCAO':
      return 'A operação aprovada está em execução.';
    case 'SUSPENSA':
      return 'A operação foi suspensa pelo administrador.';
    case 'REJEITADA':
      return detail || 'A operação foi rejeitada e não será executada.';
    case 'CANCELADA':
      return detail || 'A operação foi cancelada antes da execução.';
    case 'EXPIRADA':
      return 'A aprovação expirou. É necessária uma nova autorização.';
    case 'CONCLUIDA':
      return 'A tarefa foi concluída com sucesso.';
    case 'AGUARDA_RECONCILIACAO':
      return 'A operação aguarda confirmação do resultado.';
    case 'FALHOU':
      return detail || 'A execução da tarefa falhou.';
  }
}

export type ApprovalStatus =
  | 'DRAFT'
  | 'PENDING'
  | 'PARTIALLY_APPROVED'
  | 'APPROVED'
  | 'REJECTED'
  | 'MODIFIED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'REVOKED'
  | 'EXECUTING'
  | 'EXECUTED'
  | 'FAILED'
  | 'SUSPENDED'
  | 'RECONCILIATION_REQUIRED';

export type PolicyDecisionOutcome =
  | 'ALLOW'
  | 'DENY'
  | 'REQUIRE_APPROVAL'
  | 'REQUIRE_ADDITIONAL_APPROVAL'
  | 'SUSPENDED'
  | 'LIMIT_EXCEEDED'
  | 'INVALID_POLICY'
  | 'INSUFFICIENT_CONTEXT'
  | 'POLICY_UNAVAILABLE';

export type EmergencySuspensionScope =
  | 'EMPLOYEE'
  | 'DEPARTMENT'
  | 'TENANT'
  | 'TOOL'
  | 'INTEGRATION'
  | 'OPERATION_TYPE'
  | 'AUTOMATION'
  | 'PLATFORM';

export type FinancialLimitScope =
  | 'TENANT'
  | 'DEPARTMENT'
  | 'EMPLOYEE'
  | 'USER'
  | 'OPERATION'
  | 'BENEFICIARY';

export interface PolicyDecisionRecord {
  decisionId: string;
  organizationId: string;
  userId?: string;
  employeeId?: string;
  roleKey?: string;
  department?: string;
  operation: string;
  resource?: string;
  riskLevel: RiskLevel;
  autonomyLevel: AutonomyLevel;
  amount?: number;
  amountCentimos?: string;
  currency: string;
  policyApplied: string;
  policyVersion: string;
  outcome: PolicyDecisionOutcome;
  allowed: boolean;
  reason: string;
  decidedAt: string;
  taskId?: string;
  correlationId?: string;
  approvalReference?: string;
  evidenceRef?: string;
}

export interface RolePackInputOutput {
  name: string;
  type: string;
  description: string;
  required?: boolean;
}

export interface RolePackRiskControl {
  risk: RiskLevel;
  rule: string;
  action: string;
}

export interface RolePackAcceptanceTest {
  id: string;
  name: string;
  description: string;
  expectedOutcome: string;
}

export interface RolePack {
  schema_version: string;
  id: number;
  role_key: string;
  display_name: string;
  department: string;
  archetypes: string[];
  mission: string;
  inputs: (RolePackInputOutput | string)[];
  outputs: (RolePackInputOutput | string)[];
  capabilities: string[];
  tools: {
    required: string[];
    optional: string[];
  };
  permissions: string[];
  autonomy: {
    default: AutonomyLevel;
    maximum: AutonomyLevel;
  };
  risk: {
    level: RiskLevel;
    controls: (RolePackRiskControl | string)[];
  };
  approval_policy: ApprovalPolicy;
  events: {
    triggers: string[];
    emits: string[];
  };
  workflow: {
    primary: string;
  };
  kpis: string[];
  acceptance_tests: RolePackAcceptanceTest[];
  version: string;
  lifecycle: RolePackLifecycle;
  metadata?: {
    source?: string;
    source_sheet?: string;
    source_row?: number;
    generated?: boolean;
    tags?: string[];
    author?: string;
    description_pt?: string;
  };
}

export interface ToolCallIntent {
  intentId: string;
  organizationId: string;
  employeeId: string;
  taskId: string;
  roleKey: string;
  toolKey: string;
  operation: string;
  arguments: Record<string, unknown>;
  reason: string;
  confidence: number;
  idempotencyKey: string;
  requestedAt: string;
}

export interface ApprovalRecord {
  approvalId: string;
  organizationId: string;
  taskId: string;
  employeeId: string;
  requestedAction: string;
  toolKey: string;
  operation: string;
  riskLevel: RiskLevel;
  impact: string;
  reason: string;
  evidence: Record<string, unknown>;
  snapshotReference: string;
  snapshotHash: string;
  requestedBy: string;
  decidedBy?: string;
  status: ApprovalStatus;
  createdAt: string;
  decidedAt?: string;
  version: number;
}

export interface TaskRecord {
  id: string;
  organizationId: string;
  employeeId: string;
  rolepackVersion: string;
  promptVersion: string;
  workflowVersion: string;
  policyVersion: string;
  parentTaskId?: string;
  correlationId?: string;
  conversationId?: string;
  operationalStatus?: OperationalTaskStatus;
  approvalId?: string;
  reservationId?: string;
  amountCentimos?: string;
  currency?: string;
  beneficiary?: string;
  title: string;
  instruction: string;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  riskLevel: RiskLevel;
  autonomyLevel: AutonomyLevel;
  status: TaskStatus;
  requestedBy: string;
  deadline?: string;
  startedAt?: string;
  completedAt?: string;
  estimatedCost: number;
  actualCost: number;
  resultReference?: string;
  configurationFingerprint: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface DecisionTrace {
  traceId: string;
  taskId: string;
  organizationId: string;
  employeeId: string;
  roleKey: string;
  stepName: string;
  inputSnapshot: unknown;
  outputSnapshot: unknown;
  permissionCheckResult: boolean;
  policyCheckResult: boolean;
  modelUsed?: string;
  executionTimeMs: number;
  timestamp: string;
}

export interface AuditEvent {
  eventId: string;
  organizationId: string;
  actorId: string;
  actorType: 'USER' | 'AI_EMPLOYEE' | 'SYSTEM';
  eventType: string;
  resourceId: string;
  resourceType: string;
  details: Record<string, unknown>;
  timestamp: string;
}

export interface CertificationResult {
  roleKey: string;
  version: string;
  fingerprint: string;
  certified: boolean;
  autonomyLevel: AutonomyLevel;
  score: number;
  blockingFailures: string[];
  timestamp: string;
  readinessTier?: 'PRODUCTION_READY' | 'PILOT_SUPERVISED' | 'STRUCTURALLY_CERTIFIED_NEEDS_LLM' | 'BLOCKED';
  axes?: {
    contractSchema: number;
    securityHitl: number;
    toolAlignment: number;
    sopSpecificity: number;
    testEvidence: number;
    liveReadiness: number;
  };
  toolSummary?: {
    required: number;
    registered: number;
    authorized: number;
    unregisteredIds: string[];
  };
  liveLlmConfigured?: boolean;
}

// V2.1 Work Contract & Enterprise Data Fabric Types
export type ActivationMode =
  | 'MANUAL_TASK'
  | 'API_TASK'
  | 'UPSTREAM_EMPLOYEE_HANDOFF'
  | 'EVENT'
  | 'SCHEDULE_OPTIONAL'
  | 'FILE_OR_MESSAGE_ARRIVAL';

import { DocumentDeliveryPolicy } from '../document/documentServiceTypes.js';
export * from '../document/documentServiceTypes.js';

export interface WorkContractTemplate {
  schema_version: string;
  employee_id: number;
  role_key: string;
  display_name: string;
  department: string;
  rolepack_version: string;
  documentDelivery?: DocumentDeliveryPolicy;
  activation: {
    modes: ActivationMode[];
    canonical_triggers: string[];
    rule: string;
  };
  inputs: {
    canonical_data_products: string[];
    business_source_context: string[];
    connection_families: Array<{
      tool: string;
      family: string;
      examples: string[];
    }>;
    ingestion_methods: string[];
  };
  processing_contract: {
    processing_style: string;
    stages: Array<{
      stage_number: number;
      name: string;
      objective: string;
      validation_rule: string;
    }>;
    deterministic_validation: string[];
    transformation_rules: string[];
    missing_data_policy: 'WAITING_DATA' | 'PARTIAL_WITH_WARNING' | 'BLOCK';
  };
  outputs: {
    output_contracts: string[];
    delivered_artifacts: string[];
    handoffs: string[];
    downstream_consumers: string[];
  };
  governance: {
    risk: {
      level: RiskLevel;
      materiality_threshold_usd: number;
      approval_triggers: string[];
    };
    autonomy: {
      default: AutonomyLevel;
      maximum: AutonomyLevel;
    };
    approval_policy: ApprovalPolicy;
    audit_requirements: string[];
  };
  kpis_and_slas: {
    measurable_kpis: string[];
    target_slas: Array<{
      priority: string;
      target_completion: string;
    }>;
    quality_gates: string[];
  };
}

export interface DataEnvelope<T = unknown> {
  envelopeId: string;
  organizationId: string;
  sourceConnectionId: string;
  sourceSystem: string;
  sourceRecordId?: string;
  sourceDeepLink?: string;
  schemaKey: string;
  schemaVersion: string;
  eventType?: string;
  occurredAt?: string;
  ingestedAt: string;
  classification: 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED' | 'HIGHLY_RESTRICTED';
  payload: T;
  attachmentRefs: string[];
  lineage: Array<{ step: string; system: string; timestamp: string }>;
  idempotencyKey: string;
  checksum: string;
  confidence?: number;
  freshness?: { asOf: string; status: 'FRESH' | 'STALE' | 'UNKNOWN' };
}

export interface OutputRoute {
  routeId: string;
  employeeId: string;
  roleKey: string;
  outputContract: string;
  destinationType: string;
  destinationTarget: string;
  autoDelivery: boolean;
}

export interface WorkProductEnvelope<T = unknown> {
  workProductId: string;
  organizationId: string;
  taskId: string;
  employeeId: string;
  roleKey: string;
  rolePackVersion: string;
  type: string;
  status: 'DRAFT' | 'READY_FOR_REVIEW' | 'APPROVED' | 'DELIVERED' | 'FAILED';
  structuredPayload?: T;
  artifactRefs: string[];
  sourceSnapshotId: string;
  sourceLineage: Array<{ step: string; system: string; timestamp: string }>;
  confidence?: number;
  approvalId?: string;
  deliveryRoutes: OutputRoute[];
  checksum: string;
  createdAt: string;
}

export interface DeliveryReceipt {
  receiptId: string;
  workProductId: string;
  organizationId: string;
  destinationType: 'HUMAN' | 'SYSTEM' | 'EMPLOYEE' | 'ARTIFACT' | 'EMAIL' | 'WEBHOOK' | 'STORAGE';
  destinationTarget: string;
  deliveredAt: string;
  status: 'DELIVERED' | 'PENDING' | 'FAILED';
  receiptProof: string;
}

export interface ConnectionProfile {
  id: string;
  organizationId: string;
  name: string;
  systemType: 'ERP' | 'CRM' | 'BI' | 'DATABASE' | 'SPREADSHEET' | 'FILE_STORAGE' | 'API' | 'WEBHOOK';
  provider: string;
  status: 'CONNECTED' | 'DISCONNECTED' | 'DEGRADED' | 'SYNCING';
  authType: 'OAUTH2' | 'API_KEY' | 'BASIC' | 'GATEWAY_AGENT';
  scopes: string[];
  lastSyncedAt?: string;
  health: 'HEALTHY' | 'WARNING' | 'ERROR';
  deepLinkPattern?: string;
}

export interface InputBinding {
  bindingId: string;
  employeeId: string;
  roleKey: string;
  dataProduct: string;
  connectionId: string;
  sourceFamily: string;
  ingestionMethod: string;
  status: 'ACTIVE' | 'PAUSED' | 'ERROR';
}

export interface EmployeeWorkBinding {
  organizationId: string;
  employeeId: string;
  roleKey: string;
  workContractVersion: string;
  inputBindings: InputBinding[];
  triggerBindings: Array<{ triggerType: string; connectionId: string; filter?: string }>;
  outputRoutes: OutputRoute[];
  supervisorId?: string;
  policySetId: string;
}

export type AETaskStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'VALIDATING'
  | 'QUEUED'
  | 'RUNNING'
  | 'COMPLETED'
  | 'WAITING_USER_INPUT'
  | 'WAITING_APPROVAL'
  | 'PAUSED'
  | 'BLOCKED'
  | 'FAILED'
  | 'CANCELLED'
  | 'QUEUED_OFFLINE';

export type AETaskPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export type AETaskAutonomyMode = 'ANALYZE_ONLY' | 'PREPARE_AND_WAIT' | 'FULL_AUTONOMY';

export interface AETaskInputFile {
  id: string;
  name: string;
  size: number;
  type: string;
  url?: string;
}

export interface AETaskOutputFile {
  name: string;
  format: string;
  url: string;
  size: string;
  generatedAt: string;
}

export interface AETaskTimelineEvent {
  timestamp: string;
  label: string;
  description: string;
  actor?: string;
}

export interface AETaskChatMessage {
  id: string;
  sender: 'USER' | 'AI_EMPLOYEE';
  senderName: string;
  message: string;
  timestamp: string;
}

export interface AETaskEvidence {
  taskId: string;
  executionId: string;
  instanceId: string;
  companyId: string;
  tenantId: string;
  startedAt: string;
  completedAt?: string;
  inputsUsed: string[];
  sourcesAccessed: string[];
  connectorsUsed: string[];
  rulesApplied: string[];
  outputsProduced: string[];
  approvals: string[];
  errors: string[];
  auditEvents: string[];
}

export interface AETaskApprovalRequest {
  approvalId: string;
  operation: string;
  details: string;
  requestedAt: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  decidedBy?: string;
  decidedAt?: string;
  reason?: string;
}

export interface AETaskInputRequest {
  prompt: string;
  requestedAt: string;
  respondedAt?: string;
  userResponse?: string;
}

export interface AETask {
  taskId: string;
  companyId: string;
  tenantId: string;
  instanceId: string;
  catalogEmployeeId: number;
  catalogRoleKey: string;
  employeeDisplayName: string;
  requesterUserId: string;
  requesterName: string;
  title: string;
  instruction: string;
  priority: AETaskPriority;
  dueAt?: string;
  status: AETaskStatus;
  inputFiles: AETaskInputFile[];
  dataSources: string[];
  requestedOutputFormats: string[];
  autonomyMode: AETaskAutonomyMode;
  executionIds: string[];
  currentExecutionId?: string;
  createdAt: string;
  submittedAt?: string;
  startedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  cancelReason?: string;
  result?: {
    summary: string;
    outputFiles: AETaskOutputFile[];
    generatedAt: string;
  };
  error?: {
    code: string;
    message: string;
    timestamp: string;
  };
  approvalRequest?: AETaskApprovalRequest;
  inputRequest?: AETaskInputRequest;
  timeline: AETaskTimelineEvent[];
  chat: AETaskChatMessage[];
  evidence?: AETaskEvidence;
}


export * from '../competency/competencyTypes.js';
export * from '../competency/modelNativeTypes.js';
export * from '../competency/employeeRuntimeTypes.js';
export * from '../competency/operationalRolePackTypes.js';
export * from '../competency/executionModeTypes.js';



