import { AutonomyLevel, RiskLevel } from '@ai-employee/shared';

export type MaturityLevel = 'EP0' | 'EP1' | 'EP2' | 'EP3' | 'EP4' | 'EP5';

export type ProcedureStatus =
  | 'DEFINIDO'
  | 'CONFIGURADO'
  | 'EXECUTAVEL'
  | 'TESTADO'
  | 'DEPENDENTE_FERRAMENTA_EXTERNA'
  | 'DEPENDENTE_REVISAO_HUMANA';

export type KnowledgeRuleType =
  | 'REGRA_LEGAL_CONFIRMADA'
  | 'REGRA_CONTABILISTICA'
  | 'PROCEDIMENTO_INTERNO'
  | 'BOA_PRATICA'
  | 'PRESSUPOSTO'
  | 'ESTIMATIVA'
  | 'PARAMETRO_SIMULACAO'
  | 'POR_CONFIRMAR';

export type KnowledgeValidationStatus =
  | 'CONFIRMADA'
  | 'CONFIRMADA_REPOSITORIO'
  | 'EXIGE_VALIDACAO_HUMANA'
  | 'POR_CONFIRMAR'
  | 'EXPIRADA'
  | 'REVOGADA';

export type OverlapClassification =
  | 'COMPLEMENTARES'
  | 'PARCIALMENTE_SOBREPOSTAS'
  | 'EXCESSIVAMENTE_SEMELHANTES'
  | 'POTENCIALMENTE_DUPLICADAS'
  | 'ESPECIALIZACOES_LEGITIMAS';

export interface KnowledgeRuleRef {
  id: string;
  description: string;
  source: string;
  documentRef: string | null;
  country: string;
  jurisdiction: string;
  sector: string | null;
  department: string | null;
  roleKey: string | null;
  publishedAt: string | null;
  effectiveDate: string | null;
  expiresAt: string | null;
  ruleType: KnowledgeRuleType;
  validationStatus: KnowledgeValidationStatus;
  validatedBy: string | null;
  version: string;
  needsReview?: boolean;
  changeHistory?: Array<{ version: string; date: string; note: string }>;
}

export interface ProfessionalProcedure {
  id: string;
  roleKey: string;
  name: string;
  description: string;
  objective: string;
  startConditions: string[];
  requiredDocuments: string[];
  requiredData: string[];
  optionalData: string[];
  activitySequence: string[];
  validationRules: string[];
  tools: string[];
  calculations: string[];
  decisionCriteria: string[];
  errorHandling: string[];
  expectedOutput: string;
  completionCriteria: string[];
  requiresApproval: boolean;
  humanOwner: string;
  status: ProcedureStatus;
  version: string;
}

export interface StructuredProfessionalProfile {
  profileVersion: string;
  initialMaturityLevel: MaturityLevel;
  maturityLevel: MaturityLevel;
  maturityEvidence: string;
  pendingRequirements: string[];
  nextIntervention: string;
  isPriority15: boolean;
  priorityOrder: number | null;
  priorityLabelPt: string | null;
  specializationOrigin: 'INDIVIDUAL_PRIORITARIO' | 'INDIVIDUAL_CONTRASTE' | 'INDIVIDUAL_ESPECIALIZADO' | 'OVERRIDE_COMPOSTO' | 'COMPOSICAO_DEPARTAMENTAL_DOMINIO';
  typicalActivities?: string[];
  peerRelations?: string[];
  verifiableSources?: string[];
  retainEp1Justification?: string | null;
  deterministicEngineKey: string | null;
  hasDeterministicEngine: boolean;

  // A. IDENTIDADE PROFISSIONAL
  identity: {
    id: number;
    roleKey: string;
    namePt: string;
    originalName: string;
    department: string;
    departmentPt: string;
    profession: string;
    specialty: string;
    category: string;
    knowledgeArea: string;
    applicableSectors: string[];
    description: string;
    responsibilityLevel: 'OPERACIONAL' | 'TECNICO' | 'ESPECIALISTA' | 'COORDENACAO' | 'DIRECCAO';
  };

  // B. MISSÃO
  mission: {
    primaryPurpose: string;
    expectedResults: string[];
    responsibilities: string[];
    businessBenefits: string[];
  };

  // C. COMPETÊNCIAS
  competencies: {
    core: string[];
    complementary: string[];
    requiredKnowledge: string[];
    knowledgeRuleIds: string[];
    masteredTools: string[];
    requiredTools: string[];
    availableTools: string[];
    provenCompetencies: string[];
    missingCompetencies: string[];
    knownLimitations: string[];
  };

  // D. ENTRADAS DE TRABALHO
  inputs: {
    mandatoryData: string[];
    optionalData: string[];
    requiredDocuments: string[];
    referencePeriod: string;
    unitsOfMeasure: string[];
    currency: string;
    jurisdiction: string;
    acceptedFormats: string[];
  };

  // E. PROCESSAMENTO
  processing: {
    procedures: ProfessionalProcedure[];
    taskSequence: string[];
    calculationRules: string[];
    validations: string[];
    decisionCriteria: string[];
    exceptionHandling: string[];
    collaborationRoles: string[];
  };

  // F. RESULTADOS
  outputs: {
    documentsProduced: string[];
    documentsAnalyzed: string[];
    documentsReviewed: string[];
    documentsRequiringHumanSignature: string[];
    documentsDependingExternalInfo: string[];
    reports: string[];
    calculations: string[];
    recommendations: string[];
    kpis: string[];
    exportFormats: string[];
    qualityCriteria: string[];
    suggestedTasks: string[];
    problemsSolved: string[];
  };

  // G. CONTROLO INTERNO
  internalControl: {
    authorizations: string[];
    limits: string[];
    prohibitedOperations: string[];
    supervision: string;
    approvalPolicy: string;
    approvalsRequired: string[];
    escalationToHumanReview: string[];
    riskLevel: RiskLevel;
    autonomyDefault: AutonomyLevel;
    autonomyMax: AutonomyLevel;
    effectiveExecutionCapacity: 'INTERNA_ESTRUTURAL' | 'DETERMINISTICA_TESTADA' | 'DEPENDENTE_CREDENCIAIS_EXTERNAS' | 'DEPENDENTE_HITL';
  };

  // H. AVALIAÇÃO
  evaluation: {
    scenarioIds: string[];
    performanceIndicators: string[];
    approvalCriteria: string[];
    evaluationHistoryCount: number;
    latestScore0To100: number | null;
    latestClassification: 'EXCELENTE' | 'BOM' | 'ACEITAVEL_COM_SUPERVISAO' | 'NECESSITA_MELHORIAS' | 'INSUFICIENTE' | 'NAO_AVALIADO';
    layerStatus: {
      L1_ESTRUTURAL: 'APROVADO' | 'REPROVADO' | 'PENDENTE';
      L2_DETERMINISTICA: 'APROVADO' | 'REPROVADO' | 'PARCIAL' | 'NAO_APLICAVEL' | 'PENDENTE';
      L3_FUNCIONAL: 'APROVADO' | 'REPROVADO' | 'PENDENTE';
      L4_IA_REAL: 'PENDENTE_ORCAMENTO' | 'APROVADO' | 'REPROVADO';
      L5_REVISAO_HUMANA: 'PENDENTE_REVISAO_HUMANA' | 'APROVADO' | 'REPROVADO';
    };
    trainingNeeds: string[];
    lastEvaluatedAt: string | null;
  };
}

export interface ProfileValidationResult {
  valid: boolean;
  roleKey: string;
  errors: string[];
  warnings: string[];
}

export interface RoleOverlapFinding {
  roleKeyA: string;
  roleKeyB: string;
  department: string;
  jaccardScore: number;
  classification: OverlapClassification;
  sharedProceduresCount: number;
  distinctResponsibilitiesA: string[];
  distinctResponsibilitiesB: string[];
  recommendation: string;
}

const VALID_MATURITY: ReadonlySet<MaturityLevel> = new Set(['EP0', 'EP1', 'EP2', 'EP3', 'EP4', 'EP5']);

export function validateProfessionalProfile(profile: StructuredProfessionalProfile): ProfileValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const rk = profile?.identity?.roleKey || 'unknown';

  if (!profile.profileVersion) errors.push('profileVersion em falta');
  if (!VALID_MATURITY.has(profile.maturityLevel)) errors.push(`maturityLevel inválido: ${profile.maturityLevel}`);

  // Guardrail: never allow EP3/EP4/EP5 without explicit evidence
  if (['EP4', 'EP5'].includes(profile.maturityLevel) && profile.evaluation.layerStatus.L5_REVISAO_HUMANA !== 'APROVADO') {
    errors.push(`maturityLevel ${profile.maturityLevel} proibido sem L5_REVISAO_HUMANA=APROVADO`);
  }
  if (['EP4', 'EP5'].includes(profile.maturityLevel) && profile.evaluation.layerStatus.L4_IA_REAL !== 'APROVADO') {
    errors.push(`maturityLevel ${profile.maturityLevel} proibido sem L4_IA_REAL=APROVADO`);
  }

  // A. Identity
  if (!profile.identity.id || !profile.identity.roleKey || !profile.identity.namePt || !profile.identity.department) {
    errors.push('Secção A (Identidade) incompleta');
  }
  if (!profile.identity.specialty || !profile.identity.knowledgeArea) {
    errors.push('Secção A exige specialty e knowledgeArea');
  }

  // B. Mission
  if (!profile.mission.primaryPurpose || profile.mission.primaryPurpose.length < 25) {
    errors.push('Secção B (Missão) ausente ou demasiado curta');
  }
  if (!profile.mission.responsibilities.length) {
    errors.push('Secção B exige responsabilidades explícitas');
  }

  // C. Competencies
  if (profile.competencies.core.length < 2) {
    errors.push('Secção C exige pelo menos 2 competências essenciais');
  }
  if (!profile.competencies.knownLimitations.length) {
    errors.push('Secção C exige limitações conhecidas explícitas');
  }

  // D. Inputs
  if (!profile.inputs.mandatoryData.length || !profile.inputs.currency || !profile.inputs.jurisdiction) {
    errors.push('Secção D (Entradas) exige mandatoryData, currency e jurisdiction');
  }

  // E. Processing & Procedures
  const minProcs = profile.isPriority15 ? 10 : 3;
  if (profile.processing.procedures.length < minProcs) {
    errors.push(`Secção E exige >= ${minProcs} procedimentos (actual: ${profile.processing.procedures.length})`);
  }
  const procIds = new Set<string>();
  for (const p of profile.processing.procedures) {
    if (procIds.has(p.id)) errors.push(`Procedimento duplicado: ${p.id}`);
    procIds.add(p.id);
    if (!p.name || !p.objective || p.activitySequence.length < 2 || !p.expectedOutput) {
      errors.push(`Procedimento incompleto: ${p.id}`);
    }
  }

  // F. Outputs
  if (!profile.outputs.documentsProduced.length && !profile.outputs.reports.length) {
    errors.push('Secção F (Resultados) exige documentos ou relatórios');
  }
  if (!profile.outputs.qualityCriteria.length) {
    errors.push('Secção F exige critérios de qualidade');
  }

  // G. Internal Control
  if (!profile.internalControl.prohibitedOperations.length || !profile.internalControl.approvalPolicy) {
    errors.push('Secção G (Controlo Interno) exige operações proibidas e política de aprovação');
  }

  // H. Evaluation
  if (!profile.evaluation.approvalCriteria.length) {
    errors.push('Secção H (Avaliação) exige critérios de aprovação');
  }
  if (profile.evaluation.latestScore0To100 !== null && profile.evaluation.latestClassification === 'NAO_AVALIADO') {
    warnings.push('Pontuação presente mas classificação marcada como NAO_AVALIADO');
  }

  return {
    valid: errors.length === 0,
    roleKey: rk,
    errors,
    warnings
  };
}
