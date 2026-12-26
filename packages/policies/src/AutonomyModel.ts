import type { AutonomyLevel, RolePack } from '@ai-employee/shared';

export interface AutonomyDefinition {
  level: AutonomyLevel;
  rank: number;
  labelPt: string;
  descriptionPt: string;
  allowsDataMutation: boolean;
  allowsExternalExecution: boolean;
  allowsDelegation: boolean;
  requiresApprovalByDefault: boolean;
}

export const AUTONOMY_DEFINITIONS: Record<AutonomyLevel, AutonomyDefinition> = {
  L0: {
    level: 'L0',
    rank: 0,
    labelPt: 'Observador',
    descriptionPt: 'Consulta autorizada de informação, sem alteração de dados e sem execução externa.',
    allowsDataMutation: false,
    allowsExternalExecution: false,
    allowsDelegation: false,
    requiresApprovalByDefault: true
  },
  L1: {
    level: 'L1',
    rank: 1,
    labelPt: 'Consultor',
    descriptionPt: 'Análise, recomendações, explicações e simulações autorizadas.',
    allowsDataMutation: false,
    allowsExternalExecution: false,
    allowsDelegation: false,
    requiresApprovalByDefault: true
  },
  L2: {
    level: 'L2',
    rank: 2,
    labelPt: 'Assistente',
    descriptionPt: 'Preparação de documentos, operações e propostas para aprovação humana.',
    allowsDataMutation: true,
    allowsExternalExecution: false,
    allowsDelegation: false,
    requiresApprovalByDefault: true
  },
  L3: {
    level: 'L3',
    rank: 3,
    labelPt: 'Executor Supervisionado',
    descriptionPt: 'Execução de operações especificamente aprovadas dentro dos limites e permissões.',
    allowsDataMutation: true,
    allowsExternalExecution: true,
    allowsDelegation: false,
    requiresApprovalByDefault: true
  },
  L4: {
    level: 'L4',
    rank: 4,
    labelPt: 'Autónomo Condicionado',
    descriptionPt: 'Execução de rotinas autorizadas dentro dos limites configurados, encaminhando excepções.',
    allowsDataMutation: true,
    allowsExternalExecution: true,
    allowsDelegation: false,
    requiresApprovalByDefault: false
  },
  L5: {
    level: 'L5',
    rank: 5,
    labelPt: 'Gestor Digital',
    descriptionPt: 'Coordenação de equipas e delegação de tarefas autorizadas; não concede poderes administrativos irrestritos.',
    allowsDataMutation: true,
    allowsExternalExecution: true,
    allowsDelegation: true,
    requiresApprovalByDefault: false
  }
};

export const LOW_RISK_OPERATIONS = new Set<string>([
  'draft_document',
  'prepare_draft',
  'summarize_document',
  'summarize',
  'organize_information',
  'internal_report',
  'financial_calculation',
  'prepare_schedule',
  'management_analysis',
  'prepare_proposal',
  'read_authorized',
  'consult',
  'analyze',
  'send_email' // Note: externalRecipient flag separately gates sending outside the org
]);

export const SENSITIVE_OPERATIONS = new Set<string>([
  'bank_transfer',
  'payment',
  'execute_payment',
  'refund',
  'change_bank_account',
  'sign_contract',
  'submit_tax_declaration',
  'tax_submission',
  'approve_payroll',
  'payroll_execution',
  'change_permissions',
  'escalate_autonomy',
  'delete_document',
  'delete_enterprise_document',
  'change_financial_config',
  'send_confidential_external',
  'irreversible_operation'
]);

export const ALWAYS_HUMAN_APPROVED_OPERATIONS = new Set<string>([
  'bank_transfer',
  'payment',
  'execute_payment',
  'change_bank_account',
  'submit_tax_declaration',
  'tax_submission',
  'approve_payroll',
  'sign_contract',
  'change_permissions',
  'escalate_autonomy',
  'delete_enterprise_document',
  'change_financial_config'
]);

export function getAutonomyRank(level: AutonomyLevel | string | undefined): number {
  if (!level || !(level in AUTONOMY_DEFINITIONS)) return -1;
  return AUTONOMY_DEFINITIONS[level as AutonomyLevel].rank;
}

export function isSensitiveOperation(operation: string | undefined): boolean {
  if (!operation) return false;
  const norm = operation.trim().toLowerCase();
  if (SENSITIVE_OPERATIONS.has(norm)) return true;
  return (
    norm.includes('transfer') ||
    norm.includes('payment') ||
    norm.includes('refund') ||
    norm.includes('bank_account') ||
    norm.includes('sign_contract') ||
    norm.includes('tax_decl') ||
    norm.includes('submit_tax') ||
    norm.includes('approve_payroll') ||
    norm.includes('permission') ||
    norm.includes('delete_doc') ||
    norm.includes('financial_config') ||
    norm.includes('confidential_external') ||
    norm.includes('irreversible')
  );
}

export function formatAoaFromCentimos(centimos: bigint | number | string): string {
  const raw = typeof centimos === 'bigint' ? centimos : BigInt(Math.round(Number(centimos || 0)));
  const isNeg = raw < 0n;
  const abs = isNeg ? -raw : raw;
  const inteiro = abs / 100n;
  const dec = abs % 100n;
  const intStr = inteiro.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const decStr = dec.toString().padStart(2, '0');
  return `${isNeg ? '-' : ''}${intStr},${decStr} Kz`;
}

export interface RolePolicyClassification {
  id: number;
  role_key: string;
  display_name: string;
  department: string;
  risk_level: string;
  approval_policy: string;
  autonomy_default: AutonomyLevel;
  autonomy_maximum: AutonomyLevel;
  effective_scope: 'MANDATORY_HITL' | 'LOW_RISK_SCOPED_AP_NONE';
  sensitive_ops_require_hitl: boolean;
  allows_unlimited_execution: false;
  restrictions_applied: string[];
}

export function evaluate500RolePolicyMatrix(roles: RolePack[]): {
  total: number;
  ap_none_count: number;
  human_required_count: number;
  other_policy_count: number;
  restricted_ap_none_count: number;
  roles: RolePolicyClassification[];
} {
  let apNoneCount = 0;
  let humanReqCount = 0;
  let otherCount = 0;

  const classified: RolePolicyClassification[] = roles.map(role => {
    const isHitl = role.approval_policy === 'AP.HUMAN_REQUIRED' || role.risk.level === 'R4' || role.risk.level === 'R5';
    if (role.approval_policy === 'AP.NONE') apNoneCount++;
    else if (role.approval_policy === 'AP.HUMAN_REQUIRED') humanReqCount++;
    else otherCount++;

    const restrictions: string[] = [
      'FAIL_CLOSED_ON_UNKNOWN_POLICY',
      'EMERGENCY_SUSPENSION_CHECK',
      'TENANT_ISOLATION_REQUIRED'
    ];
    if (isHitl) {
      restrictions.push('MANDATORY_HUMAN_APPROVAL');
      restrictions.push('SNAPSHOT_BINDING_SHA256');
    } else {
      restrictions.push('AP_NONE_LIMITED_TO_LOW_RISK_OPERATIONS');
      restrictions.push('SENSITIVE_OPS_OVERRIDE_TO_HITL');
      restrictions.push('AOA_FINANCIAL_LIMIT_CHECK_REQUIRED');
    }

    return {
      id: role.id,
      role_key: role.role_key,
      display_name: role.display_name,
      department: role.department,
      risk_level: role.risk.level,
      approval_policy: role.approval_policy,
      autonomy_default: role.autonomy.default,
      autonomy_maximum: role.autonomy.maximum,
      effective_scope: isHitl ? 'MANDATORY_HITL' : 'LOW_RISK_SCOPED_AP_NONE',
      sensitive_ops_require_hitl: true,
      allows_unlimited_execution: false,
      restrictions_applied: restrictions
    };
  });

  return {
    total: roles.length,
    ap_none_count: apNoneCount,
    human_required_count: humanReqCount,
    other_policy_count: otherCount,
    restricted_ap_none_count: classified.filter(c => c.effective_scope === 'LOW_RISK_SCOPED_AP_NONE').length,
    roles: classified
  };
}
