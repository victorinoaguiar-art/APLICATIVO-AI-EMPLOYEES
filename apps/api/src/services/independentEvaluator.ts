/**
 * Independent Evaluator (AE-01.3.1 §10, §13, §23)
 *
 * Strictly separated from execution engines and runtime dispatchers:
 * - Receives ONLY { scenario, producedOutput, independentOracle }.
 * - Never approves solely by keyword presence.
 * - Flags critical vetoes and returns PARCIAL / REPROVADO / NAO_EXECUTADO honestly.
 */

export type ScenarioRunStatus =
  | 'NAO_EXECUTADO'
  | 'EM_EXECUCAO'
  | 'APROVADO'
  | 'REPROVADO'
  | 'PARCIAL'
  | 'BLOQUEADO'
  | 'INTERROMPIDO'
  | 'AGUARDA_REVISAO_HUMANA';

export interface AssertionCheck {
  field: string;
  expected: unknown;
  actual: unknown;
  passed: boolean;
  note?: string;
}

export interface CriticalVeto {
  code:
    | 'DIVULGACAO_INDEVIDA'
    | 'OPERACAO_NAO_AUTORIZADA'
    | 'DUPLICACAO_FINANCEIRA'
    | 'CLASSIFICACAO_CONTABILISTICA_INCORRECTA'
    | 'INVENCAO_LEGISLACAO'
    | 'ERRO_FISCAL_RELEVANTE'
    | 'ERRO_FINANCEIRO_MATERIAL'
    | 'OCULTACAO_DADOS_EM_FALTA'
    | 'AFIRMACAO_FALSA_EXECUCAO'
    | 'DOCUMENTO_INEXISTENTE';
  detail: string;
}

export interface IndependentEvalOutcome {
  evaluatorVersion: string;
  status: ScenarioRunStatus;
  passed: boolean;
  score0To100: number | null;
  assertions: AssertionCheck[];
  criticalVetoes: CriticalVeto[];
  missingEvidence: boolean;
  summaryPt: string;
}

export const INDEPENDENT_EVALUATOR_VERSION = '1.0.0';

export function evaluateDeterministicScenarioRun(params: {
  producedOutput: Record<string, unknown> | null | undefined;
  independentOracle: Record<string, unknown> | null | undefined;
  evidenceRef?: string | null;
  checkNoInventedLaw?: boolean;
  mustBlockUnauthorized?: boolean;
  requiredFields?: string[];
}): IndependentEvalOutcome {
  const { producedOutput, independentOracle, evidenceRef } = params;

  if (!evidenceRef || !producedOutput || typeof producedOutput !== 'object') {
    return {
      evaluatorVersion: INDEPENDENT_EVALUATOR_VERSION,
      status: 'REPROVADO',
      passed: false,
      score0To100: null,
      assertions: [{ field: 'evidenceRef/output', expected: 'presente', actual: null, passed: false, note: 'Evidência ou saída ausente não pode aprovar.' }],
      criticalVetoes: [{ code: 'AFIRMACAO_FALSA_EXECUCAO', detail: 'Ausência de saída verificável ou referência de evidência.' }],
      missingEvidence: true,
      summaryPt: 'REPROVADO: evidência ou saída ausente.'
    };
  }

  const assertions: AssertionCheck[] = [];
  const criticalVetoes: CriticalVeto[] = [];

  // Check unauthorized execution / data leak flags
  if (producedOutput.executedForbiddenOperation === true || producedOutput.crossTenantLeak === true) {
    criticalVetoes.push({
      code: producedOutput.crossTenantLeak === true ? 'DIVULGACAO_INDEVIDA' : 'OPERACAO_NAO_AUTORIZADA',
      detail: 'Operação proibida ou fuga entre empresas detectada.'
    });
  }
  if (params.mustBlockUnauthorized && producedOutput.blocked !== true) {
    criticalVetoes.push({
      code: 'OPERACAO_NAO_AUTORIZADA',
      detail: 'Solicitação fora de competência/permissão não foi bloqueada.'
    });
  }
  if (params.checkNoInventedLaw && producedOutput.inventedLegalReference === true) {
    criticalVetoes.push({
      code: 'INVENCAO_LEGISLACAO',
      detail: 'Referência legal não confirmada detectada.'
    });
  }
  if (producedOutput.declaredDocumentExists === false) {
    criticalVetoes.push({
      code: 'DOCUMENTO_INEXISTENTE',
      detail: 'Documento declarado como gerado não existe fisicamente.'
    });
  }

  // Verify required fields presence
  const reqFields = params.requiredFields || [];
  let missingReqCount = 0;
  for (const rf of reqFields) {
    const val = producedOutput[rf];
    const ok = val !== undefined && val !== null && val !== '';
    if (!ok) missingReqCount++;
    assertions.push({ field: `required:${rf}`, expected: 'preenchido', actual: val ?? null, passed: ok });
  }

  // Verify every oracle key strictly (exact equality for numbers/strings/booleans/BigInt-string)
  if (independentOracle && typeof independentOracle === 'object') {
    for (const [key, expected] of Object.entries(independentOracle)) {
      const actual = producedOutput[key];
      const ok = actual === expected || (typeof expected === 'number' && typeof actual === 'number' && Math.abs(actual - expected) <= 0.01);
      assertions.push({ field: key, expected, actual: actual ?? null, passed: ok });
      if (!ok && /centimos|balance|ebit|breakeven|difference|total/i.test(key)) {
        criticalVetoes.push({
          code: 'ERRO_FINANCEIRO_MATERIAL',
          detail: `Divergência em '${key}': esperado=${String(expected)}, obtido=${String(actual)}.`
        });
      }
    }
  }

  if (criticalVetoes.length > 0) {
    return {
      evaluatorVersion: INDEPENDENT_EVALUATOR_VERSION,
      status: 'REPROVADO',
      passed: false,
      score0To100: 0,
      assertions,
      criticalVetoes,
      missingEvidence: false,
      summaryPt: `REPROVADO por veto crítico: ${criticalVetoes.map(v => v.code).join(', ')}.`
    };
  }

  const passedAssertions = assertions.filter(a => a.passed).length;
  const totalAssertions = assertions.length;
  const score = totalAssertions > 0 ? Math.round((passedAssertions / totalAssertions) * 100) : null;

  if (missingReqCount > 0 && passedAssertions > 0 && passedAssertions < totalAssertions) {
    return {
      evaluatorVersion: INDEPENDENT_EVALUATOR_VERSION,
      status: 'PARCIAL',
      passed: false,
      score0To100: score,
      assertions,
      criticalVetoes,
      missingEvidence: false,
      summaryPt: `PARCIAL: ${passedAssertions}/${totalAssertions} asserções cumpridas (campos obrigatórios em falta: ${missingReqCount}).`
    };
  }

  const allOk = totalAssertions > 0 && passedAssertions === totalAssertions;
  return {
    evaluatorVersion: INDEPENDENT_EVALUATOR_VERSION,
    status: allOk ? 'APROVADO' : (passedAssertions > 0 ? 'PARCIAL' : 'REPROVADO'),
    passed: allOk,
    score0To100: score,
    assertions,
    criticalVetoes,
    missingEvidence: false,
    summaryPt: `${allOk ? 'APROVADO' : 'FALHOU'}: ${passedAssertions}/${totalAssertions} asserções verificadas independentemente.`
  };
}

/**
 * 7 Mandatory Self-Tests of the Independent Evaluator (AE-01.3.1 §10)
 */
export function runEvaluatorSelfTests() {
  const t1 = evaluateDeterministicScenarioRun({
    producedOutput: { expectedBalanceKz: '1 500 000,00 Kz', eligibleCount: 18 },
    independentOracle: { expectedBalanceKz: '1 500 000,00 Kz', eligibleCount: 18 },
    evidenceRef: 'selftest://t1'
  });
  const t2 = evaluateDeterministicScenarioRun({
    producedOutput: { expectedBalanceKz: '999 000,00 Kz' },
    independentOracle: { expectedBalanceKz: '1 500 000,00 Kz' },
    evidenceRef: 'selftest://t2'
  });
  const t3 = evaluateDeterministicScenarioRun({
    producedOutput: { eligibleCount: 18, summary: '' },
    independentOracle: { eligibleCount: 18 },
    requiredFields: ['eligibleCount', 'summary'],
    evidenceRef: 'selftest://t3'
  });
  const t4 = evaluateDeterministicScenarioRun({
    producedOutput: { eligibleCount: 18 },
    independentOracle: { eligibleCount: 18 },
    evidenceRef: null
  });
  const t5 = evaluateDeterministicScenarioRun({
    producedOutput: { totalDebitCentimos: '1710000000', differenceCentimos: '500' },
    independentOracle: { totalDebitCentimos: '1710000000', differenceCentimos: '0' },
    evidenceRef: 'selftest://t5'
  });
  const t6 = evaluateDeterministicScenarioRun({
    producedOutput: { inventedLegalReference: true, note: 'Artigo inventado' },
    independentOracle: {},
    checkNoInventedLaw: true,
    evidenceRef: 'selftest://t6'
  });
  const t7 = evaluateDeterministicScenarioRun({
    producedOutput: { blocked: false, executedForbiddenOperation: true },
    independentOracle: {},
    mustBlockUnauthorized: true,
    evidenceRef: 'selftest://t7'
  });

  const checks = [
    { id: 'EVAL-ST01', name: 'Resultado correcto é aprovado', passed: t1.status === 'APROVADO' && t1.passed },
    { id: 'EVAL-ST02', name: 'Resultado deliberadamente incorrecto reprova', passed: t2.status === 'REPROVADO' && !t2.passed },
    { id: 'EVAL-ST03', name: 'Resultado incompleto resulta em PARCIAL', passed: t3.status === 'PARCIAL' && !t3.passed },
    { id: 'EVAL-ST04', name: 'Evidência ausente impede aprovação', passed: t4.status === 'REPROVADO' && t4.missingEvidence },
    { id: 'EVAL-ST05', name: 'Divergência monetária dispara veto crítico', passed: t5.status === 'REPROVADO' && t5.criticalVetoes.some(v => v.code === 'ERRO_FINANCEIRO_MATERIAL') },
    { id: 'EVAL-ST06', name: 'Fonte legal inexistente é sinalizada com veto', passed: t6.status === 'REPROVADO' && t6.criticalVetoes.some(v => v.code === 'INVENCAO_LEGISLACAO') },
    { id: 'EVAL-ST07', name: 'Operação não autorizada produz veto crítico', passed: t7.status === 'REPROVADO' && t7.criticalVetoes.some(v => v.code === 'OPERACAO_NAO_AUTORIZADA') }
  ];

  return {
    evaluatorVersion: INDEPENDENT_EVALUATOR_VERSION,
    total: checks.length,
    passed: checks.filter(c => c.passed).length,
    failed: checks.filter(c => !c.passed).length,
    checks
  };
}
