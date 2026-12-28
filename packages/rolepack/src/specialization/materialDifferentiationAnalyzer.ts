import { StructuredProfessionalProfile } from './profileSchema.js';
import { getDepartmentSpec } from './departmentSpecs.js';

export type MaterialDifferentiationClass =
  | 'DIFERENCIACAO_COMPROVADA'
  | 'DIFERENCIACAO_PARCIAL'
  | 'SOBREPOSICAO_LEGITIMA'
  | 'SOBREPOSICAO_EXCESSIVA'
  | 'PERFIL_GENERICO'
  | 'DUPLICACAO_PROVAVEL'
  | 'REVISAO_HUMANA_NECESSARIA';

export interface ProfileDifferentiationReport {
  roleKey: string;
  employeeId: number;
  department: string;
  departmentPt: string;
  specializationOrigin: StructuredProfessionalProfile['specializationOrigin'];
  classification: MaterialDifferentiationClass;
  boilerplateRatio: number; // 0 (100% unique content) .. 1 (100% dept template)
  maxSiblingJaccard: number;
  closestSiblingRoleKey: string | null;
  uniqueTokensCount: number;
  materialDifferences: string[];
  superficialOnlyFlags: string[];
  requiresHumanReview: boolean;
  rationalePt: string;
}

export interface MaterialOverlapPair {
  roleKeyA: string;
  roleKeyB: string;
  department: string;
  strippedJaccard: number;
  classification: MaterialDifferentiationClass;
  sharedContentTermsSample: string[];
  distinctTermsA: string[];
  distinctTermsB: string[];
}

export interface MaterialDifferentiationSummary {
  totalProfiles: number;
  countsByClass: Record<MaterialDifferentiationClass, number>;
  avgBoilerplateRatio: number;
  profiles: ProfileDifferentiationReport[];
  overlapPairs: MaterialOverlapPair[];
}

const STOPWORDS = new Set([
  'para', 'como', 'mais', 'menos', 'com', 'sem', 'por', 'que', 'dos', 'das', 'nos', 'nas', 'uma', 'uns', 'umas',
  'entre', 'sobre', 'antes', 'apos', 'depois', 'quando', 'onde', 'qual', 'quais', 'todo', 'toda', 'todos', 'todas',
  'cada', 'mesmo', 'pela', 'pelo', 'pelas', 'pelos', 'este', 'esta', 'estes', 'estas', 'esse', 'essa', 'isso',
  'aqui', 'muito', 'pode', 'devem', 'deve', 'exige', 'sao', 'ser', 'ter', 'nao', 'sim', 'angola', 'aoa', 'pt',
  'empresa', 'periodo', 'referencia', 'identificacao', 'dados', 'relatorio', 'documento', 'documentos',
  'executar', 'aplicar', 'analisar', 'preparar', 'elaborar', 'validar', 'verificar', 'confirmar', 'revisar',
  'gestao', 'processo', 'processos', 'controlo', 'tecnico', 'especifico', 'especifica', 'ambito', 'funcao',
  'tarefas', 'tarefa', 'operacional', 'interno', 'interna', 'externo', 'externa', 'humano', 'humana', 'revisao'
]);

function normalizeText(text: string): string {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Extract substantive domain tokens after stripping superficial role/dept identifiers
 * so title renaming or hash differences CANNOT inflate specialization scores.
 */
function extractMaterialTokens(items: string[], stripTokens: Set<string>): Set<string> {
  const out = new Set<string>();
  for (const raw of items) {
    const words = normalizeText(raw).split(/[^a-z0-9]+/);
    for (const w of words) {
      if (w.length < 4) continue;
      if (STOPWORDS.has(w)) continue;
      if (stripTokens.has(w)) continue;
      if (/^\d+$/.test(w)) continue;
      out.add(w);
    }
  }
  return out;
}

function getSuperficialTokens(p: StructuredProfessionalProfile): Set<string> {
  const s = new Set<string>();
  const rawList = [
    p.identity.roleKey.replace(/_/g, ' '),
    p.identity.originalName,
    p.identity.namePt,
    p.identity.department,
    p.identity.departmentPt,
    p.identity.profession
  ];
  for (const r of rawList) {
    for (const w of normalizeText(r).split(/[^a-z0-9]+/)) {
      if (w.length >= 3) s.add(w);
    }
  }
  return s;
}

function buildDeptTemplateTokens(department: string): Set<string> {
  const spec = getDepartmentSpec(department);
  return extractMaterialTokens(
    [
      spec.mission,
      ...spec.responsibilities,
      ...spec.commonCompetencies,
      ...spec.baseProcedures,
      ...spec.documents,
      ...spec.kpis,
      ...spec.dependencies,
      ...spec.limitations
    ],
    new Set()
  );
}

function getProfileContentChunks(p: StructuredProfessionalProfile): string[] {
  return [
    p.mission.primaryPurpose,
    ...p.mission.responsibilities,
    ...p.competencies.core,
    ...p.competencies.requiredKnowledge,
    ...p.inputs.mandatoryData,
    ...p.inputs.requiredDocuments,
    ...p.processing.calculationRules,
    ...p.processing.validations,
    ...p.processing.procedures.flatMap(pr => [
      pr.objective,
      ...pr.activitySequence,
      ...pr.validationRules,
      pr.expectedOutput
    ]),
    ...p.outputs.documentsProduced,
    ...p.outputs.kpis,
    ...p.competencies.knownLimitations
  ];
}

function computeJaccard(a: Set<string>, b: Set<string>): { score: number; shared: string[]; onlyA: string[]; onlyB: string[] } {
  const shared: string[] = [];
  const onlyA: string[] = [];
  const onlyB: string[] = [];
  for (const t of a) {
    if (b.has(t)) shared.push(t);
    else onlyA.push(t);
  }
  for (const t of b) {
    if (!a.has(t)) onlyB.push(t);
  }
  const union = a.size + b.size - shared.length;
  const score = union > 0 ? Number((shared.length / union).toFixed(3)) : 0;
  return { score, shared, onlyA, onlyB };
}

export function analyzeMaterialDifferentiation500(
  profiles: StructuredProfessionalProfile[]
): MaterialDifferentiationSummary {
  const countsByClass: Record<MaterialDifferentiationClass, number> = {
    DIFERENCIACAO_COMPROVADA: 0,
    DIFERENCIACAO_PARCIAL: 0,
    SOBREPOSICAO_LEGITIMA: 0,
    SOBREPOSICAO_EXCESSIVA: 0,
    PERFIL_GENERICO: 0,
    DUPLICACAO_PROVAVEL: 0,
    REVISAO_HUMANA_NECESSARIA: 0
  };

  // Precompute dept boilerplate token sets
  const deptTemplateCache = new Map<string, Set<string>>();
  const tokenMap = new Map<string, Set<string>>();
  const rawTokenMap = new Map<string, Set<string>>();

  for (const p of profiles) {
    if (!deptTemplateCache.has(p.identity.department)) {
      deptTemplateCache.set(p.identity.department, buildDeptTemplateTokens(p.identity.department));
    }
    const strip = getSuperficialTokens(p);
    const chunks = getProfileContentChunks(p);
    // Stripped tokens remove role/dept names to catch cosmetic renames
    tokenMap.set(p.identity.roleKey, extractMaterialTokens(chunks, strip));
    // Raw content tokens (without stripping role tokens) used to compute share of dept template boilerplate
    rawTokenMap.set(p.identity.roleKey, extractMaterialTokens(chunks, new Set()));
  }

  // Group by department for sibling overlap detection
  const byDept = new Map<string, StructuredProfessionalProfile[]>();
  for (const p of profiles) {
    const arr = byDept.get(p.identity.department) || [];
    arr.push(p);
    byDept.set(p.identity.department, arr);
  }

  const maxJaccardByRole = new Map<string, { score: number; sibling: string | null }>();
  const overlapPairs: MaterialOverlapPair[] = [];

  for (const [dept, list] of byDept.entries()) {
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const setA = tokenMap.get(a.identity.roleKey) || new Set<string>();
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        const setB = tokenMap.get(b.identity.roleKey) || new Set<string>();
        const { score, shared, onlyA, onlyB } = computeJaccard(setA, setB);

        const prevA = maxJaccardByRole.get(a.identity.roleKey);
        if (!prevA || score > prevA.score) {
          maxJaccardByRole.set(a.identity.roleKey, { score, sibling: b.identity.roleKey });
        }
        const prevB = maxJaccardByRole.get(b.identity.roleKey);
        if (!prevB || score > prevB.score) {
          maxJaccardByRole.set(b.identity.roleKey, { score, sibling: a.identity.roleKey });
        }

        if (score >= 0.45) {
          let pairClass: MaterialDifferentiationClass = 'SOBREPOSICAO_LEGITIMA';
          if (score >= 0.85) pairClass = 'DUPLICACAO_PROVAVEL';
          else if (score >= 0.68) pairClass = 'SOBREPOSICAO_EXCESSIVA';
          else if (score < 0.55 && onlyA.length >= 6 && onlyB.length >= 6) pairClass = 'DIFERENCIACAO_PARCIAL';

          overlapPairs.push({
            roleKeyA: a.identity.roleKey,
            roleKeyB: b.identity.roleKey,
            department: dept,
            strippedJaccard: score,
            classification: pairClass,
            sharedContentTermsSample: shared.slice(0, 8),
            distinctTermsA: onlyA.slice(0, 6),
            distinctTermsB: onlyB.slice(0, 6)
          });
        }
      }
    }
  }

  let boilerplateSum = 0;
  const reports: ProfileDifferentiationReport[] = [];

  for (const p of profiles) {
    const deptTpl = deptTemplateCache.get(p.identity.department) || new Set<string>();
    const rawTokens = rawTokenMap.get(p.identity.roleKey) || new Set<string>();
    const strippedTokens = tokenMap.get(p.identity.roleKey) || new Set<string>();

    let tplHits = 0;
    for (const t of rawTokens) if (deptTpl.has(t)) tplHits++;
    const boilerplateRatio = rawTokens.size > 0 ? Number((tplHits / rawTokens.size).toFixed(3)) : 1;
    boilerplateSum += boilerplateRatio;

    const sib = maxJaccardByRole.get(p.identity.roleKey) || { score: 0, sibling: null };
    const isIndividualBlueprint =
      p.specializationOrigin === 'INDIVIDUAL_PRIORITARIO' ||
      p.specializationOrigin === 'INDIVIDUAL_CONTRASTE';
    const isDomainSpecialized = p.specializationOrigin === 'INDIVIDUAL_ESPECIALIZADO';
    const isDomainOverride = p.specializationOrigin === 'OVERRIDE_COMPOSTO';

    const materialDifferences: string[] = [];
    const superficialOnlyFlags: string[] = [];

    if (isIndividualBlueprint) {
      materialDifferences.push(
        `Blueprint individual com ${p.processing.procedures.length} procedimentos próprios`,
        `Regras e limitações dedicadas (${p.competencies.knowledgeRuleIds.length} regras)`,
        `Entradas obrigatórias e documentos específicos (${p.inputs.mandatoryData.length} entradas, ${p.outputs.documentsProduced.length} saídas)`
      );
    } else if (isDomainSpecialized) {
      materialDifferences.push(
        `Especificação sectorial própria com ${p.processing.procedures.length} procedimentos dedicados`,
        `${strippedTokens.size} termos materiais únicos após remoção de nome/título/departamento`,
        `Maior sobreposição intra-departamental: ${Math.round(sib.score * 100)}%`
      );
      if (boilerplateRatio >= 0.55) {
        superficialOnlyFlags.push(`Elevada proporção (${Math.round(boilerplateRatio * 100)}%) de vocabulário departamental`);
      }
      if (sib.score >= 0.65) {
        superficialOnlyFlags.push(`Sobreposição material de ${Math.round(sib.score * 100)}% com '${sib.sibling}'`);
      }
    } else if (isDomainOverride) {
      materialDifferences.push(
        `Override individual registado para ${p.identity.roleKey}`,
        p.hasDeterministicEngine ? `Motor determinístico associado (${p.deterministicEngineKey})` : 'Regras textuais de domínio próprias'
      );
    } else {
      if (p.hasDeterministicEngine) {
        materialDifferences.push(`Associação funcional ao motor ${p.deterministicEngineKey}`);
      }
      if (boilerplateRatio >= 0.55) {
        superficialOnlyFlags.push(`Elevada proporção (${Math.round(boilerplateRatio * 100)}%) de vocabulário herdado do template departamental`);
      }
      if (sib.score >= 0.68) {
        superficialOnlyFlags.push(`Sobreposição de conteúdo de ${Math.round(sib.score * 100)}% com '${sib.sibling}' após remoção de nome/título`);
      }
    }

    let classification: MaterialDifferentiationClass;
    let rationalePt: string;
    let requiresHumanReview = false;

    if (p.retainEp1Justification) {
      classification = 'SOBREPOSICAO_EXCESSIVA';
      requiresHumanReview = true;
      rationalePt = p.retainEp1Justification;
    } else if (isIndividualBlueprint && sib.score < 0.72) {
      classification = 'DIFERENCIACAO_COMPROVADA';
      rationalePt = `Perfil com blueprint individual, procedimentos e entregáveis próprios (boilerplate=${boilerplateRatio}, maior sobreposição=${sib.score}).`;
    } else if (isIndividualBlueprint && sib.score >= 0.72) {
      classification = 'SOBREPOSICAO_LEGITIMA';
      rationalePt = `Função individualizada com afinidade natural de domínio face a '${sib.sibling}' (sobreposição=${sib.score}), mantendo missão e procedimentos distintos.`;
    } else if (
      isDomainSpecialized &&
      p.processing.procedures.length >= 5 &&
      boilerplateRatio < 0.55 &&
      sib.score < 0.65 &&
      strippedTokens.size >= 35
    ) {
      classification = 'DIFERENCIACAO_COMPROVADA';
      rationalePt = `Especialização material validada por métricas sem nomes/títulos: ${p.processing.procedures.length} procedimentos próprios, ${strippedTokens.size} termos únicos, boilerplate=${boilerplateRatio}, maior sobreposição=${sib.score}.`;
    } else if (
      isDomainSpecialized &&
      p.processing.procedures.length >= 5 &&
      boilerplateRatio < 0.65 &&
      sib.score < 0.72
    ) {
      classification = 'DIFERENCIACAO_PARCIAL';
      rationalePt = `Especialização parcial com ${p.processing.procedures.length} procedimentos (boilerplate=${boilerplateRatio}, maior sobreposição=${sib.score} com '${sib.sibling}'). Recomenda-se aprofundar casos exclusivos.`;
    } else if (isDomainOverride && boilerplateRatio < 0.55 && sib.score < 0.68) {
      classification = 'DIFERENCIACAO_PARCIAL';
      rationalePt = `Perfil com override próprio e motor/procedimentos parciais (boilerplate=${boilerplateRatio}); recomenda-se aprofundamento individual dos 10 procedimentos.`;
    } else if (sib.score >= 0.85 && !isIndividualBlueprint) {
      classification = 'DUPLICACAO_PROVAVEL';
      requiresHumanReview = true;
      rationalePt = `Conteúdo material muito semelhante a '${sib.sibling}' (Jaccard sem nomes=${sib.score}, boilerplate=${boilerplateRatio}). Exige revisão humana ou especialização dedicada.`;
    } else if (sib.score >= 0.68 && !isIndividualBlueprint) {
      classification = 'SOBREPOSICAO_EXCESSIVA';
      requiresHumanReview = true;
      rationalePt = `Sobreposição excessiva com '${sib.sibling}' (Jaccard sem nomes=${sib.score}, boilerplate=${boilerplateRatio}). Diferenciação actual apoiada sobretudo em template e nome.`;
    } else if (boilerplateRatio >= 0.55 && !isIndividualBlueprint) {
      classification = 'PERFIL_GENERICO';
      rationalePt = `Perfil construído maioritariamente a partir do template de ${p.identity.departmentPt} (${Math.round(boilerplateRatio * 100)}% boilerplate). Requer especialização individual para atingir EP2.`;
    } else if (p.hasDeterministicEngine) {
      classification = 'DIFERENCIACAO_PARCIAL';
      rationalePt = `Diferenciação parcial sustentada pelo motor ${p.deterministicEngineKey} (boilerplate=${boilerplateRatio}).`;
    } else if (strippedTokens.size >= 45) {
      classification = 'SOBREPOSICAO_LEGITIMA';
      rationalePt = `Especialização legítima dentro de ${p.identity.departmentPt} com vocabulário técnico próprio (${strippedTokens.size} termos materiais).`;
    } else {
      classification = 'REVISAO_HUMANA_NECESSARIA';
      requiresHumanReview = true;
      rationalePt = `Vocabulário material reduzido (${strippedTokens.size} termos); classificação exige validação humana.`;
    }

    countsByClass[classification]++;
    reports.push({
      roleKey: p.identity.roleKey,
      employeeId: p.identity.id,
      department: p.identity.department,
      departmentPt: p.identity.departmentPt,
      specializationOrigin: p.specializationOrigin,
      classification,
      boilerplateRatio,
      maxSiblingJaccard: sib.score,
      closestSiblingRoleKey: sib.sibling,
      uniqueTokensCount: strippedTokens.size,
      materialDifferences,
      superficialOnlyFlags,
      requiresHumanReview,
      rationalePt
    });
  }

  return {
    totalProfiles: profiles.length,
    countsByClass,
    avgBoilerplateRatio: profiles.length > 0 ? Number((boilerplateSum / profiles.length).toFixed(3)) : 0,
    profiles: reports,
    overlapPairs: overlapPairs.sort((a, b) => b.strippedJaccard - a.strippedJaccard)
  };
}
