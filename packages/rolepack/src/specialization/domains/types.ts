import { ProfessionalProcedure } from './../profileSchema.js';

export interface DomainRoleSpec {
  roleKey: string;
  specialtyPt: string;
  purposePt: string;
  responsibilities: string[];
  typicalActivities: string[];
  competencies: string[];
  mandatoryInputs: string[];
  documentsRequired: string[];
  documentsProduced: string[];
  calculationMethod: string;
  kpis: string[];
  peerRelations: string[];
  limitations: string[];
  jurisdiction?: string;
  verifiableSources: string[];
  /** Five genuinely role-specific procedures: [name, objective, output, keyCheck] */
  procedures: Array<[string, string, string, string]>;
  /** If set, role is intentionally kept at EP1 pending human consolidation/deepening */
  retainEp1Justification?: string;
}

export function materializeDomainProcedures(
  spec: DomainRoleSpec,
  humanOwner: string,
  version: string,
  requiresApprovalDefault: boolean,
  hasEngine: boolean
): ProfessionalProcedure[] {
  const upper = spec.roleKey.toUpperCase();
  return spec.procedures.map(([name, objective, expectedOutput, keyCheck], idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const isFinalGate = idx === spec.procedures.length - 1;
    const reqApproval = isFinalGate && requiresApprovalDefault;
    return {
      id: `PROC-${upper}-D${num}`,
      roleKey: spec.roleKey,
      name,
      description: `${objective} Verificação principal: ${keyCheck}.`,
      objective,
      startConditions: [
        'Contexto empresarial autorizado (RLS)',
        idx === 0 ? 'Inputs mínimos submetidos pelo utilizador ou equipa' : `Etapa anterior D${String(idx).padStart(2, '0')} concluída`
      ],
      requiredDocuments: spec.documentsRequired.slice(0, 2),
      requiredData: spec.mandatoryInputs.slice(0, 3),
      optionalData: ['Histórico comparativo', 'Notas de supervisão humana'],
      activitySequence: [
        spec.typicalActivities[idx % spec.typicalActivities.length] || objective,
        `Executar controlo técnico: ${keyCheck}`,
        `Consolidar entregável '${expectedOutput}' com fontes e limitações`
      ],
      validationRules: [
        keyCheck,
        'Distinguir facto documental, cálculo, pressuposto e recomendação'
      ],
      tools: ['T.DOCS.GENERATOR'],
      calculations: hasEngine ? [spec.calculationMethod] : [spec.calculationMethod],
      decisionCriteria: [spec.kpis[idx % spec.kpis.length] || 'Completude e rigor técnico'],
      errorHandling: [
        `Se falhar '${keyCheck}', assinalar lacuna ou divergência sem fabricar resultado`,
        'Escalar excepções materiais para revisão humana'
      ],
      expectedOutput,
      completionCriteria: [keyCheck, `Entregável '${expectedOutput}' gerado em PT-PT`],
      requiresApproval: reqApproval,
      humanOwner,
      status: reqApproval ? 'DEPENDENTE_REVISAO_HUMANA' : (hasEngine ? 'EXECUTAVEL' : 'CONFIGURADO'),
      version
    };
  });
}

export function mkSpec(
  roleKey: string,
  specialtyPt: string,
  purposePt: string,
  competencies: [string, string, string],
  mandatoryInputs: [string, string, string],
  documentsProduced: [string, string],
  calculationMethod: string,
  kpis: [string, string],
  peerRelations: [string, string],
  verifiableSources: string[],
  procedures: [
    [string, string, string, string],
    [string, string, string, string],
    [string, string, string, string],
    [string, string, string, string],
    [string, string, string, string]
  ],
  opts?: {
    documentsRequired?: string[];
    limitations?: string[];
    jurisdiction?: string;
    retainEp1Justification?: string;
  }
): DomainRoleSpec {
  return {
    roleKey,
    specialtyPt,
    purposePt,
    responsibilities: [
      procedures[0][1],
      procedures[1][1],
      procedures[2][1],
      procedures[3][1]
    ],
    typicalActivities: procedures.map(p => `${p[0]} — ${p[1]}`),
    competencies,
    mandatoryInputs,
    documentsRequired: opts?.documentsRequired || [`Suportes de ${specialtyPt}`, 'Registos do período'],
    documentsProduced,
    calculationMethod,
    kpis,
    peerRelations,
    limitations: opts?.limitations || [
      `Não substitui assinatura ou aprovação formal exigida para ${specialtyPt}`,
      'Parâmetros legais ou tarifários dinâmicos exigem confirmação humana'
    ],
    jurisdiction: opts?.jurisdiction || 'Angola (AO)',
    verifiableSources,
    procedures,
    ...(opts?.retainEp1Justification ? { retainEp1Justification: opts.retainEp1Justification } : {})
  };
}
