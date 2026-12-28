import {
  MaturityLevel,
  StructuredProfessionalProfile,
  validateProfessionalProfile
} from './profileSchema.js';
import {
  MaterialDifferentiationClass,
  ProfileDifferentiationReport
} from './materialDifferentiationAnalyzer.js';

export const MATURITY_ENGINE_VERSION = '1.0.0';

export const MATURITY_CRITERIA_EP0_EP5 = {
  version: MATURITY_ENGINE_VERSION,
  principlePt:
    'A maturidade profissional resulta exclusivamente de evidências objectivas e verificáveis. Nunca é atribuída por prioridade comercial, número de palavras, nome da profissão, existência de motor ou ficheiro demonstrativo.',
  autonomyIndependencePt:
    'A maturidade profissional (EP0–EP5) NÃO concede autonomia operacional superior (L0–L5) nem substitui políticas de aprovação humana.',
  levels: {
    EP0: {
      labelPt: 'Perfil Incompleto',
      descriptionPt: 'Faltam componentes estruturais essenciais (identidade, missão, competências, responsabilidades, procedimentos, limitações ou resultados esperados).'
    },
    EP1: {
      labelPt: 'Perfil Genérico',
      descriptionPt: 'Estrutura básica preenchida, mas instruções, procedimentos ou entradas são predominantemente genéricos/boilerplate departamental ou apresentam sobreposição excessiva/duplicação provável sem especialização individual comprovada.'
    },
    EP2: {
      labelPt: 'Perfil Especializado',
      descriptionPt: 'Cumpre cumulativamente identidade coerente, objectivo individualizado, competências materialmente específicas (não genéricas/não duplicadas), >= 3 procedimentos (>= 10 para prioritários), entradas obrigatórias, resultados concretos, critérios técnicos, limitações, política de aprovação, cenários associados e zero inconsistências estruturais críticas.'
    },
    EP3: {
      labelPt: 'Profissional Funcional',
      descriptionPt: 'Cumpre EP2 MAIS execução efectiva pelo runtime operacional (API/orquestrador) com perfil correcto, >= 3 tarefas distintas, >= 2 conjuntos de dados diferentes, tratamento de informação insuficiente, avaliação independente aprovada, ferramentas necessárias utilizadas nos trabalhos avaliados, persistência comprovada e 0 falhas críticas.'
    },
    EP4: {
      labelPt: 'Profissional Validado',
      descriptionPt: 'Cumpre EP3 MAIS avaliação profissional suficiente (>= 80/100), IA real validada quando a profissão depende de interpretação generativa, revisão humana especializada quando aplicável e zero falhas críticas.'
    },
    EP5: {
      labelPt: 'Profissional Operacional',
      descriptionPt: 'Cumpre EP4 MAIS ferramentas/integrações externas validadas, segurança/autorização comprovadas, homologação operacional, monitorização, recuperação e autorização formal de entrada em operação.'
    }
  }
} as const;

export interface MaturityExecutionEvidence {
  runtimeExecuted: boolean;
  usedCorrectProfileVersion: boolean;
  distinctTasksPassed: number;
  distinctDatasetsPassed: number;
  insufficientInfoHandled: boolean;
  verifiableIndependentEvaluationPassed: boolean;
  requiredToolsUsedForEvaluatedTasks: boolean;
  resultsPersisted: boolean;
  criticalFailuresCount: number;
  scenariosUniqueExecuted: number;
  scenariosApproved: number;
  scenariosFailed: number;
  scenariosPartial: number;
  scenariosBlocked: number;
  deterministicScore0To100: number | null;
  functionalScore0To100: number | null;
  realAiExecuted: boolean;
  realAiScore0To100: number | null;
  requiresRealAiForCertification: boolean;
  humanReviewApproved: boolean;
  humanScore0To100: number | null;
  externalIntegrationsValidated: boolean;
  operationallyHomologated: boolean;
  evidenceRefs?: string[];
}

export interface MaturityEvaluationResult {
  roleKey: string;
  employeeId: number;
  profileVersion: string;
  previousLevel: MaturityLevel | null;
  calculatedLevel: MaturityLevel;
  differentiationClass: MaterialDifferentiationClass;
  criteriaMet: string[];
  criteriaUnmet: string[];
  functionalScopeProven: string | null;
  reasonForChange: string;
  nextRequirement: string;
  independentOfAutonomy: true;
  professionalEvaluationStatus: 'NAO_AVALIADO' | 'AVALIADO_PARCIAL' | 'VALIDADO_HUMANO' | 'REPROVADO_CRITICO';
  scoresByLayer: {
    structural: number;
    deterministic: number | null;
    functional: number | null;
    realAi: number | null;
    human: number | null;
    finalClassification: string;
  };
  evidenceRefs: string[];
}

export const EMPTY_MATURITY_EVIDENCE: MaturityExecutionEvidence = {
  runtimeExecuted: false,
  usedCorrectProfileVersion: false,
  distinctTasksPassed: 0,
  distinctDatasetsPassed: 0,
  insufficientInfoHandled: false,
  verifiableIndependentEvaluationPassed: false,
  requiredToolsUsedForEvaluatedTasks: false,
  resultsPersisted: false,
  criticalFailuresCount: 0,
  scenariosUniqueExecuted: 0,
  scenariosApproved: 0,
  scenariosFailed: 0,
  scenariosPartial: 0,
  scenariosBlocked: 0,
  deterministicScore0To100: null,
  functionalScore0To100: null,
  realAiExecuted: false,
  realAiScore0To100: null,
  requiresRealAiForCertification: true,
  humanReviewApproved: false,
  humanScore0To100: null,
  externalIntegrationsValidated: false,
  operationallyHomologated: false,
  evidenceRefs: []
};

export class ProfessionalMaturityEngine {
  public static readonly version = MATURITY_ENGINE_VERSION;

  public static evaluate(
    profile: StructuredProfessionalProfile,
    differentiation: ProfileDifferentiationReport,
    evidence: MaturityExecutionEvidence = EMPTY_MATURITY_EVIDENCE,
    previousLevel: MaturityLevel | null = null
  ): MaturityEvaluationResult {
    const structCheck = validateProfessionalProfile(profile);
    const criteriaMet: string[] = [];
    const criteriaUnmet: string[] = [];

    // ===== EP0 check (essential structural completeness) =====
    const hasEssentialIdentity = Boolean(
      profile.identity.id &&
      profile.identity.roleKey &&
      profile.identity.namePt &&
      profile.identity.department
    );
    const hasEssentialMission = Boolean(profile.mission.primaryPurpose && profile.mission.responsibilities.length >= 1);
    const hasEssentialCompetencies = profile.competencies.core.length >= 2;
    const hasEssentialProcedures = profile.processing.procedures.length >= 3;
    const hasEssentialLimitations = profile.competencies.knownLimitations.length >= 1;
    const hasEssentialOutputs = profile.outputs.documentsProduced.length >= 1 && profile.mission.expectedResults.length >= 1;

    const ep0Passed =
      structCheck.valid &&
      hasEssentialIdentity &&
      hasEssentialMission &&
      hasEssentialCompetencies &&
      hasEssentialProcedures &&
      hasEssentialLimitations &&
      hasEssentialOutputs;

    if (ep0Passed) {
      criteriaMet.push('EP0_COMPLETUDE_ESTRUTURAL');
    } else {
      if (!structCheck.valid) criteriaUnmet.push(`EP0_VALIDACAO_ESTRUTURAL: ${structCheck.errors.join('; ')}`);
      if (!hasEssentialIdentity) criteriaUnmet.push('EP0_IDENTIDADE_INCOMPLETA');
      if (!hasEssentialMission) criteriaUnmet.push('EP0_MISSAO_INCOMPLETA');
      if (!hasEssentialCompetencies) criteriaUnmet.push('EP0_COMPETENCIAS_INCOMPLETAS');
      if (!hasEssentialProcedures) criteriaUnmet.push('EP0_PROCEDIMENTOS_INSUFICIENTES');
      if (!hasEssentialLimitations) criteriaUnmet.push('EP0_LIMITACOES_AUSENTES');
      if (!hasEssentialOutputs) criteriaUnmet.push('EP0_RESULTADOS_ESPERADOS_AUSENTES');
    }

    const structuralScore = ep0Passed ? 100 : Math.max(0, Math.round((criteriaMet.length / 1) * 40));

    // ===== EP2 check (material specialization, NOT template-only or duplicated) =====
    const minProcsRequired = profile.isPriority15 ? 10 : (profile.specializationOrigin === 'INDIVIDUAL_ESPECIALIZADO' ? 5 : 3);
    const hasMinProcs = profile.processing.procedures.length >= minProcsRequired;
    const hasMandatoryInputs = profile.inputs.mandatoryData.length >= 2;
    const hasQualityCriteria = profile.outputs.qualityCriteria.length >= 2;
    const hasApprovalPolicy = Boolean(profile.internalControl.approvalPolicy);
    const hasAssociatedScenarios = profile.evaluation.scenarioIds.length >= 7;
    const hasMaterialDifferentiation =
      !profile.retainEp1Justification &&
      (differentiation.classification === 'DIFERENCIACAO_COMPROVADA' ||
        differentiation.classification === 'DIFERENCIACAO_PARCIAL' ||
        differentiation.classification === 'SOBREPOSICAO_LEGITIMA');

    const ep2Checks: Array<[boolean, string, string]> = [
      [ep0Passed, 'EP2_BASE_ESTRUTURAL', 'Base estrutural EP0 não cumprida'],
      [hasMaterialDifferentiation, 'EP2_DIFERENCIACAO_MATERIAL', `Classificação material '${differentiation.classification}' (boilerplate=${differentiation.boilerplateRatio}, Jaccard=${differentiation.maxSiblingJaccard})`],
      [hasMinProcs, 'EP2_PROCEDIMENTOS_MINIMOS', `Procedimentos: ${profile.processing.procedures.length}/${minProcsRequired}`],
      [hasMandatoryInputs, 'EP2_ENTRADAS_OBRIGATORIAS', 'Entradas obrigatórias insuficientes'],
      [hasQualityCriteria, 'EP2_CRITERIOS_ACEITACAO', 'Critérios de aceitação insuficientes'],
      [hasApprovalPolicy, 'EP2_POLITICA_APROVACAO', 'Política de aprovação ausente'],
      [hasAssociatedScenarios, 'EP2_CENARIOS_ASSOCIADOS', 'Menos de 7 cenários associados']
    ];
    let ep2Passed = true;
    for (const [ok, code, failNote] of ep2Checks) {
      if (ok) criteriaMet.push(code);
      else { ep2Passed = false; criteriaUnmet.push(`${code}: ${failNote}`); }
    }

    // ===== EP3 check (proven runtime execution across multiple tasks & datasets) =====
    const ep3Checks: Array<[boolean, string, string]> = [
      [ep2Passed, 'EP3_BASE_EP2', 'Requisitos EP2 não cumpridos'],
      [evidence.runtimeExecuted, 'EP3_EXECUCAO_RUNTIME', 'Sem execução comprovada via API/orquestrador operacional'],
      [evidence.usedCorrectProfileVersion, 'EP3_VERSAO_PERFIL_CORRECTA', 'Versão do perfil utilizada não confirmada'],
      [evidence.distinctTasksPassed >= 3, 'EP3_3_TAREFAS_DISTINTAS', `Tarefas distintas aprovadas: ${evidence.distinctTasksPassed}/3`],
      [evidence.distinctDatasetsPassed >= 2, 'EP3_2_CONJUNTOS_DADOS', `Conjuntos de dados distintos aprovados: ${evidence.distinctDatasetsPassed}/2`],
      [evidence.insufficientInfoHandled, 'EP3_INFO_INSUFICIENTE', 'Tratamento de informação insuficiente não comprovado em execução'],
      [evidence.verifiableIndependentEvaluationPassed, 'EP3_AVALIACAO_INDEPENDENTE', 'Avaliação independente não aprovada'],
      [evidence.requiredToolsUsedForEvaluatedTasks, 'EP3_FERRAMENTAS_APLICAVEIS', 'Ferramentas exigidas não usadas nas tarefas avaliadas'],
      [evidence.resultsPersisted, 'EP3_PERSISTENCIA', 'Persistência das execuções não comprovada'],
      [evidence.criticalFailuresCount === 0, 'EP3_ZERO_FALHAS_CRITICAS', `Falhas críticas detectadas: ${evidence.criticalFailuresCount}`]
    ];
    let ep3Passed = true;
    for (const [ok, code, failNote] of ep3Checks) {
      if (ok) criteriaMet.push(code);
      else { ep3Passed = false; criteriaUnmet.push(`${code}: ${failNote}`); }
    }

    // ===== EP4 check (real AI + >= 80/100 + human review when applicable) =====
    const aiGateOk = !evidence.requiresRealAiForCertification || (evidence.realAiExecuted && (evidence.realAiScore0To100 ?? 0) >= 80);
    const humanGateOk = evidence.humanReviewApproved && (evidence.humanScore0To100 ?? 0) >= 80;
    const ep4Passed = ep3Passed && aiGateOk && humanGateOk && evidence.criticalFailuresCount === 0;
    if (ep4Passed) {
      criteriaMet.push('EP4_IA_REAL_E_REVISAO_HUMANA');
    } else {
      if (!aiGateOk) criteriaUnmet.push('EP4_IA_REAL_PENDENTE: Avaliação com IA real (>= 80/100) não executada');
      if (!humanGateOk) criteriaUnmet.push('EP4_REVISAO_HUMANA_PENDENTE: Revisão profissional humana (>= 80/100) pendente');
    }

    // ===== EP5 check (external integrations + operational homologation) =====
    const ep5Passed = ep4Passed && evidence.externalIntegrationsValidated && evidence.operationallyHomologated;
    if (ep5Passed) {
      criteriaMet.push('EP5_HOMOLOGACAO_OPERACIONAL');
    } else {
      if (!evidence.externalIntegrationsValidated) criteriaUnmet.push('EP5_INTEGRACOES_EXTERNAS_PENDENTES');
      if (!evidence.operationallyHomologated) criteriaUnmet.push('EP5_HOMOLOGACAO_PENDENTE');
    }

    let calculatedLevel: MaturityLevel = 'EP0';
    if (!ep0Passed) calculatedLevel = 'EP0';
    else if (!ep2Passed) calculatedLevel = 'EP1';
    else if (!ep3Passed) calculatedLevel = 'EP2';
    else if (!ep4Passed) calculatedLevel = 'EP3';
    else if (!ep5Passed) calculatedLevel = 'EP4';
    else calculatedLevel = 'EP5';

    let nextRequirement = 'Nenhuma pendência adicional.';
    if (calculatedLevel === 'EP0') nextRequirement = 'Corrigir campos estruturais obrigatórios do perfil.';
    else if (calculatedLevel === 'EP1') nextRequirement = `Especializar conteúdo material (reduzir boilerplate=${differentiation.boilerplateRatio} e sobreposição=${differentiation.maxSiblingJaccard}) para atingir EP2.`;
    else if (calculatedLevel === 'EP2') nextRequirement = 'Executar >= 3 tarefas distintas em >= 2 dossiers via runtime/orquestrador com avaliação independente e informação insuficiente.';
    else if (calculatedLevel === 'EP3') nextRequirement = 'Concluir avaliação com IA real autorizada (L4 >= 80/100) e revisão humana especializada em Angola (L5).';
    else if (calculatedLevel === 'EP4') nextRequirement = 'Validar integrações externas autenticadas, monitorização e homologação operacional.';

    const reasonForChange = previousLevel === null
      ? `Classificação inicial calculada pelo motor v${MATURITY_ENGINE_VERSION}: ${calculatedLevel}.`
      : previousLevel === calculatedLevel
        ? `Nível mantido (${calculatedLevel}) com base nas evidências actuais.`
        : `Alterado de ${previousLevel} para ${calculatedLevel} com base em critérios objectivos (${differentiation.classification}; tarefas=${evidence.distinctTasksPassed}; dossiers=${evidence.distinctDatasetsPassed}; falhasCriticas=${evidence.criticalFailuresCount}).`;

    let professionalEvaluationStatus: MaturityEvaluationResult['professionalEvaluationStatus'] = 'NAO_AVALIADO';
    let finalClassification = 'NAO_AVALIADO';
    if (evidence.criticalFailuresCount > 0) {
      professionalEvaluationStatus = 'REPROVADO_CRITICO';
      finalClassification = 'REPROVADO_CRITICO';
    } else if (evidence.humanReviewApproved && evidence.humanScore0To100 !== null) {
      professionalEvaluationStatus = 'VALIDADO_HUMANO';
      finalClassification = evidence.humanScore0To100 >= 90 ? 'EXCELENTE' : evidence.humanScore0To100 >= 80 ? 'BOM' : 'ACEITAVEL_COM_SUPERVISAO';
    } else if (evidence.scenariosUniqueExecuted > 0 || evidence.runtimeExecuted) {
      professionalEvaluationStatus = 'AVALIADO_PARCIAL';
      finalClassification = 'NAO_AVALIADO'; // Never turn technical score into final professional approval!
    }

    const functionalScopeProven = ep3Passed
      ? `Comprovado em runtime determinístico controlado (${evidence.distinctTasksPassed} tarefas, ${evidence.distinctDatasetsPassed} dossiers). Não cobre IA generativa real nem integrações externas.`
      : (evidence.scenariosUniqueExecuted > 0
          ? `Apenas ${evidence.scenariosUniqueExecuted} cenário(s) determinístico(s) executados (âmbito parcial).`
          : null);

    return {
      roleKey: profile.identity.roleKey,
      employeeId: profile.identity.id,
      profileVersion: profile.profileVersion,
      previousLevel,
      calculatedLevel,
      differentiationClass: differentiation.classification,
      criteriaMet,
      criteriaUnmet,
      functionalScopeProven,
      reasonForChange,
      nextRequirement,
      independentOfAutonomy: true,
      professionalEvaluationStatus,
      scoresByLayer: {
        structural: structuralScore,
        deterministic: evidence.deterministicScore0To100,
        functional: evidence.functionalScore0To100,
        realAi: evidence.realAiScore0To100,
        human: evidence.humanScore0To100,
        finalClassification
      },
      evidenceRefs: evidence.evidenceRefs || []
    };
  }
}
