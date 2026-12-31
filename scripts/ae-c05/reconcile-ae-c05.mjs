import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import * as crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { buildStructuredWorkbookXlsx } from '../../apps/api/dist/services/documentExportService.js';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-C05');
fs.mkdirSync(OUT_DIR, { recursive: true });

const PATHS = {
  c04Delivery: path.join(ROOT, 'docs', 'ai-employees', 'AE-C04', 'ENTREGA_NEXO_AE_C04.json'),
  c04Reconc: path.join(ROOT, 'docs', 'ai-employees', 'AE-C04', 'RECONCILIACAO_3500_CENARIOS_E_60_MELHORIAS.json'),
  rev3500: path.join(ROOT, 'docs', 'ai-employees', 'AE-01.3', 'CENARIOS_3500_REVISTOS.json'),
  c01Results: path.join(ROOT, 'docs', 'ai-employees', 'AE-C01', 'RESULTADOS_3500_CENARIOS.json'),
  c03Counters: path.join(ROOT, 'docs', 'ai-employees', 'AE-C03', 'EVIDENCIAS', 'ae_c03_3500_scenarios.json'),
  outJson: path.join(OUT_DIR, 'RECONCILIACAO_1835_CENARIOS_AE_C05.json'),
  outXlsx: path.join(OUT_DIR, 'RECONCILIACAO_1835_CENARIOS_AE_C05.xlsx')
};

const OPEN_IDS_EXPECTED = ['C04-INV-03', 'C04-CON-05', 'C04-PIL-03', 'C04-MOB-PHYS'];

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function round4(n) {
  return Math.round(n * 10000) / 10000;
}

/**
 * Classifica o grupo de revisão humana (OCPCA, OAA, RH ou Outro Supervisor)
 * com base em departamento/sector/profissão do cenário revisto.
 */
function classifyHumanReviewGroup(revItem) {
  if (!revItem || !revItem.dependsOnHumanReview) return 'NAO_APLICAVEL';
  const blob = [
    revItem.department || '',
    revItem.sector || '',
    revItem.profession || '',
    revItem.roleKey || ''
  ].join(' ').toLowerCase();

  if (
    blob.includes('account') || blob.includes('contab') || blob.includes('audit') ||
    blob.includes('tax') || blob.includes('fiscal') || blob.includes('financ') ||
    blob.includes('treasur') || blob.includes('banking') || blob.includes('ocpca') ||
    blob.includes('insurance') || blob.includes('econom') || blob.includes('pricing') ||
    blob.includes('billing') || blob.includes('payroll')
  ) {
    return 'OCPCA_CONTABILIDADE_FISCAL_FINANCAS';
  }
  if (
    blob.includes('legal') || blob.includes('jurid') || blob.includes('compliance') ||
    blob.includes('regul') || blob.includes('contract') || blob.includes('oaa') ||
    blob.includes('public administration') || blob.includes('govern') || blob.includes('risk') ||
    blob.includes('advoc')
  ) {
    return 'OAA_JURIDICO_COMPLIANCE';
  }
  if (
    blob.includes('hr') || blob.includes('human resource') || blob.includes('recursos humanos') ||
    blob.includes('people') || blob.includes('talent') || blob.includes('recruit') ||
    blob.includes('training') || blob.includes('compens') || blob.includes('labor') ||
    blob.includes('labour') || blob.includes('security & safety') || blob.includes('hse') ||
    blob.includes('admin') || blob.includes('operations') || blob.includes('strategy')
  ) {
    return 'RH_CONTROLO_INTERNO_OPERACOES';
  }
  return 'SUPERVISAO_SECTORIAL_INDEPENDENTE';
}

/**
 * Detecta se o cenário referencia credenciais ou integrações externas no catálogo revisto.
 */
function hasExternalCredentialSignal(revItem) {
  if (!revItem) return false;
  const blob = [
    revItem.instruction || '',
    revItem.expectedOutcome || '',
    revItem.requiredEvidence || '',
    JSON.stringify(revItem.inputData || {}),
    JSON.stringify(revItem.applicableDocuments || [])
  ].join(' ').toLowerCase();

  return (
    blob.includes('oauth') ||
    blob.includes('api key') ||
    blob.includes('credencia') ||
    blob.includes('credential') ||
    blob.includes('primavera') ||
    blob.includes('marvine') ||
    blob.includes('kwanzacontrol') ||
    blob.includes('contaai') ||
    blob.includes('finanprime') ||
    blob.includes('microsoft 365') ||
    blob.includes('google workspace') ||
    blob.includes('whatsapp') ||
    blob.includes('smtp') ||
    blob.includes('imap') ||
    blob.includes('agt ') ||
    blob.includes('portal oficial') ||
    blob.includes('open banking') ||
    blob.includes('erp externo')
  );
}

/**
 * Verifica entradas XML de um buffer XLSX (ZIP) e extrai todas as fórmulas <f>...</f>.
 */
function extractXlsxFormulas(xlsxBuffer) {
  const formulas = [];
  const sheetFiles = [];
  let offset = 0;

  while (offset + 30 <= xlsxBuffer.length) {
    const sig = xlsxBuffer.readUInt32LE(offset);
    if (sig !== 0x04034b50) break;

    const method = xlsxBuffer.readUInt16LE(offset + 8);
    const compSize = xlsxBuffer.readUInt32LE(offset + 18);
    const nameLen = xlsxBuffer.readUInt16LE(offset + 26);
    const extraLen = xlsxBuffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const name = xlsxBuffer.subarray(nameStart, nameStart + nameLen).toString('utf8');
    const compData = xlsxBuffer.subarray(dataStart, dataStart + compSize);

    if (name.startsWith('xl/worksheets/sheet') && name.endsWith('.xml')) {
      const xml = method === 8
        ? zlib.inflateRawSync(compData).toString('utf8')
        : compData.toString('utf8');
      sheetFiles.push(name);
      const re = /<f>([^<]+)<\/f>/g;
      let match;
      while ((match = re.exec(xml)) !== null) {
        formulas.push({ sheet: name, formula: match[1] });
      }
    }

    offset = dataStart + compSize;
  }

  return { sheetFiles, formulas };
}

function assert(cond, message) {
  if (!cond) {
    throw new Error(`ASSERTION_FAILED: ${message}`);
  }
}

function main() {
  const baseCommitSha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const branch = execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim();

  const c04Delivery = readJson(PATHS.c04Delivery);
  const c04Reconc = readJson(PATHS.c04Reconc);
  const rev3500 = readJson(PATHS.rev3500);
  const c01Results = readJson(PATHS.c01Results);
  const c03Counters = readJson(PATHS.c03Counters);

  // ------------------------------------------------------------------
  // 1) Reconciliação dos 20 requisitos de AE-C04
  // ------------------------------------------------------------------
  const reqs = Array.isArray(c04Delivery.requirements) ? c04Delivery.requirements : [];
  assert(reqs.length === 20, `Esperados 20 requisitos em AE-C04, obtidos ${reqs.length}`);

  const stateCounts = {
    aprovado: 0,
    parcial: 0,
    falhou: 0,
    bloqueado: 0,
    'não executado': 0
  };
  for (const r of reqs) {
    assert(Object.prototype.hasOwnProperty.call(stateCounts, r.estado), `Estado inválido: ${r.estado}`);
    stateCounts[r.estado] += 1;
  }

  assert(stateCounts.aprovado === 16, `Esperados 16 aprovado, obtidos ${stateCounts.aprovado}`);
  assert(stateCounts.parcial === 1, `Esperados 1 parcial, obtidos ${stateCounts.parcial}`);
  assert(stateCounts.bloqueado === 2, `Esperados 2 bloqueado, obtidos ${stateCounts.bloqueado}`);
  assert(stateCounts['não executado'] === 1, `Esperados 1 não executado, obtidos ${stateCounts['não executado']}`);
  assert(stateCounts.falhou === 0, `Esperados 0 falhou, obtidos ${stateCounts.falhou}`);

  const openReqs = reqs.filter(r => r.estado !== 'aprovado');
  const openIds = openReqs.map(r => r.id);
  assert(
    JSON.stringify([...openIds].sort()) === JSON.stringify([...OPEN_IDS_EXPECTED].sort()),
    `IDs abertos inesperados: ${openIds.join(', ')}`
  );

  // ------------------------------------------------------------------
  // 2) Integridade matemática dos 3 500 = 1 665 + 1 835 cenários
  // ------------------------------------------------------------------
  const revScenarios = Array.isArray(rev3500.scenarios) ? rev3500.scenarios : [];
  const c01Scenarios = Array.isArray(c01Results.scenarios) ? c01Results.scenarios : [];

  assert(revScenarios.length === 3500, `Catálogo revisto esperava 3500, obteve ${revScenarios.length}`);
  assert(c01Scenarios.length === 3500, `AE-C01 esperava 3500, obteve ${c01Scenarios.length}`);

  const revById = new Map();
  const revLegacyIds = new Set();
  let revDupScenarioIds = 0;
  let revDupLegacyIds = 0;
  let validScn3Prefix = 0;
  let validLegacyIds = 0;

  for (const s of revScenarios) {
    if (revById.has(s.scenarioId)) revDupScenarioIds += 1;
    revById.set(s.scenarioId, s);
    if (typeof s.scenarioId === 'string' && s.scenarioId.startsWith('SCN3-')) validScn3Prefix += 1;
    if (typeof s.legacyScenarioId === 'string' && s.legacyScenarioId.startsWith('SCN-')) {
      validLegacyIds += 1;
      if (revLegacyIds.has(s.legacyScenarioId)) revDupLegacyIds += 1;
      revLegacyIds.add(s.legacyScenarioId);
    }
  }

  const c01Ids = new Set();
  let c01DupIds = 0;
  for (const r of c01Scenarios) {
    if (c01Ids.has(r.scenarioId)) c01DupIds += 1;
    c01Ids.add(r.scenarioId);
  }

  let orphansInRevOnly = 0;
  let orphansInC01Only = 0;
  for (const id of revById.keys()) {
    if (!c01Ids.has(id)) orphansInRevOnly += 1;
  }
  for (const id of c01Ids.values()) {
    if (!revById.has(id)) orphansInC01Only += 1;
  }

  const totalDuplicates = revDupScenarioIds + revDupLegacyIds + c01DupIds;
  const totalOrphans = orphansInRevOnly + orphansInC01Only;

  assert(totalDuplicates === 0, `Duplicações detectadas: ${totalDuplicates}`);
  assert(totalOrphans === 0, `Órfãos detectados: ${totalOrphans}`);
  assert(validScn3Prefix === 3500, `Preservação SCN3-* incompleta: ${validScn3Prefix}/3500`);
  assert(validLegacyIds === 3500, `Preservação legacyScenarioId incompleta: ${validLegacyIds}/3500`);

  const executedApproved = c01Scenarios.filter(r => r.status === 'APROVADO');
  const pendingScenarios = c01Scenarios.filter(r => r.status !== 'APROVADO');

  assert(executedApproved.length === 1665, `Esperados 1665 executados/aprovados, obtidos ${executedApproved.length}`);
  assert(pendingScenarios.length === 1835, `Esperados 1835 pendentes, obtidos ${pendingScenarios.length}`);
  assert(
    executedApproved.length + pendingScenarios.length === 3500,
    'Equação 1665 + 1835 = 3500 falhou'
  );
  assert(
    c03Counters.counters.totalExecuted === 1665 && c03Counters.counters.pendingExternalAi === 1835,
    'Divergência face aos contadores AE-C03'
  );
  assert(
    c04Reconc.scenarios3500.executedApproved === 1665 && c04Reconc.scenarios3500.pendingRealAi === 1835,
    'Divergência face à reconciliação AE-C04'
  );

  // Confirmar ZERO chamadas pagas nos resultados
  const realAiExecutedCount = c01Scenarios.filter(r => r.realAiUsed === true).length;
  assert(realAiExecutedCount === 0, `Foram encontradas ${realAiExecutedCount} chamadas IA real!`);

  // ------------------------------------------------------------------
  // 3) Agrupamento dos 1 835 cenários pendentes
  // ------------------------------------------------------------------
  const costMatrix = Array.isArray(c01Results.costMatrixAoa) ? c01Results.costMatrixAoa : [];
  assert(costMatrix.length === 4, `Esperadas 4 linhas de fornecedor/modelo, obtidas ${costMatrix.length}`);

  const baselineModel = costMatrix.find(m => m.model === 'gemini-2.5-flash') || costMatrix[0];

  const byCategoryMap = new Map();
  const byDepartmentMap = new Map();
  const byHumanGroupMap = new Map();
  const byPrimaryBucketMap = new Map([
    ['IA_REAL_E_REVISAO_HUMANA_OCPCA', 0],
    ['IA_REAL_E_REVISAO_HUMANA_OAA', 0],
    ['IA_REAL_E_REVISAO_HUMANA_RH_CI', 0],
    ['IA_REAL_E_REVISAO_HUMANA_OUTROS', 0],
    ['IA_REAL_E_CREDENCIAIS_EXTERNAS', 0],
    ['IA_REAL_E_DADOS_SINTETICOS_DOSSIER', 0]
  ]);

  let reqSyntheticDossier = 0;
  let reqExternalCredentialsSignal = 0;
  let reqHumanReviewFlag = 0;
  let reqExternalCredsAndHuman = 0;

  const pendingDetailed = pendingScenarios.map(r => {
    const rev = revById.get(r.scenarioId);
    const cat = r.category || 'DESCONHECIDA';
    const dept = r.department || 'DESCONHECIDO';
    const hasDocs = Boolean(rev && Array.isArray(rev.applicableDocuments) && rev.applicableDocuments.length > 0);
    const hasInputData = Boolean(rev && rev.inputData && Object.keys(rev.inputData).length > 0);
    const needsSyntheticDossier = hasDocs || hasInputData;
    const needsCredsSignal = hasExternalCredentialSignal(rev);
    const needsHuman = Boolean(rev && rev.dependsOnHumanReview);
    const humanGroup = classifyHumanReviewGroup(rev);

    if (needsSyntheticDossier) reqSyntheticDossier += 1;
    if (needsCredsSignal) reqExternalCredentialsSignal += 1;
    if (needsHuman) {
      reqHumanReviewFlag += 1;
      byHumanGroupMap.set(humanGroup, (byHumanGroupMap.get(humanGroup) || 0) + 1);
    }
    if (needsCredsSignal && needsHuman) reqExternalCredsAndHuman += 1;

    // Partição mutuamente exclusiva para soma exacta = 1 835
    let primaryBucket = 'IA_REAL_E_DADOS_SINTETICOS_DOSSIER';
    if (needsCredsSignal && !needsHuman) {
      primaryBucket = 'IA_REAL_E_CREDENCIAIS_EXTERNAS';
    } else if (humanGroup === 'OCPCA_CONTABILIDADE_FISCAL_FINANCAS') {
      primaryBucket = 'IA_REAL_E_REVISAO_HUMANA_OCPCA';
    } else if (humanGroup === 'OAA_JURIDICO_COMPLIANCE') {
      primaryBucket = 'IA_REAL_E_REVISAO_HUMANA_OAA';
    } else if (humanGroup === 'RH_CONTROLO_INTERNO_OPERACOES') {
      primaryBucket = 'IA_REAL_E_REVISAO_HUMANA_RH_CI';
    } else if (needsHuman) {
      primaryBucket = 'IA_REAL_E_REVISAO_HUMANA_OUTROS';
    }
    byPrimaryBucketMap.set(primaryBucket, (byPrimaryBucketMap.get(primaryBucket) || 0) + 1);

    byCategoryMap.set(cat, (byCategoryMap.get(cat) || 0) + 1);
    byDepartmentMap.set(dept, (byDepartmentMap.get(dept) || 0) + 1);

    return {
      scenarioId: r.scenarioId,
      legacyScenarioId: rev.legacyScenarioId,
      employeeId: r.employeeId,
      roleKey: r.roleKey,
      department: dept,
      category: cat,
      plannedProvider: baselineModel.provider,
      plannedModel: baselineModel.model,
      requiresRealAiBudget: true,
      requiresSyntheticDossierData: needsSyntheticDossier,
      requiresExternalCredentialsSignal: needsCredsSignal,
      requiresHumanReviewCatalog: needsHuman,
      humanReviewGroup: humanGroup,
      primaryPrerequisiteBucket: primaryBucket,
      estimatedCostUsdBaseline: baselineModel.costPerScenarioUsd,
      estimatedCostAoaBaseline: round4(baselineModel.costPerScenarioAoa),
      paidAiSpentAoa: 0
    };
  });

  const primaryBucketSum = [...byPrimaryBucketMap.values()].reduce((a, b) => a + b, 0);
  assert(primaryBucketSum === 1835, `Partição primária não soma 1835: ${primaryBucketSum}`);

  const byCategory = [...byCategoryMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([category, count]) => ({
      category,
      count,
      estimatedUsdBaseline: round4(count * baselineModel.costPerScenarioUsd),
      estimatedAoaBaseline: round2(count * baselineModel.costPerScenarioAoa),
      paidAiSpentAoa: 0
    }));

  const byDepartment = [...byDepartmentMap.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([department, count]) => ({
      department,
      count,
      estimatedUsdBaseline: round4(count * baselineModel.costPerScenarioUsd),
      estimatedAoaBaseline: round2(count * baselineModel.costPerScenarioAoa)
    }));

  const byAiProvider = costMatrix.map(p => ({
    provider: p.provider,
    model: p.model,
    pendingScenariosCovered: pendingScenarios.length,
    unitCostUsd: p.costPerScenarioUsd,
    unitCostAoa: p.costPerScenarioAoa,
    estimatedTotalUsd: p.pending1835Usd,
    estimatedTotalAoa: p.pending1835Aoa,
    fxUsdToAoaRef: p.fxUsdToAoaRef,
    paidCallsExecuted: 0,
    actualSpentAoa: 0,
    actualSpentUsd: 0,
    status: 'BLOQUEADO_SEM_ORCAMENTO',
    note: 'Alternativa mutuamente exclusiva para execução integral dos 1 835 cenários pendentes.'
  }));

  const byHumanReviewGroup = [...byHumanGroupMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([group, count]) => ({ group, count }));

  const humanGroupRefLabels = {
    OCPCA_CONTABILIDADE_FISCAL_FINANCAS: 'OCPCA / Contabilidade / Fiscal / Finanças',
    OAA_JURIDICO_COMPLIANCE: 'OAA / Jurídico / Compliance',
    RH_CONTROLO_INTERNO_OPERACOES: 'RH / Controlo Interno / Operações',
    SUPERVISAO_SECTORIAL_INDEPENDENTE: 'Supervisão Sectorial Independente'
  };

  // Totais do catálogo completo (para transparência entre 3 500 e 1 835)
  const totalHumanIn3500 = revScenarios.filter(s => s.dependsOnHumanReview).length;

  const output = {
    package: 'AE-C05 | Reconciliação de Requisitos e 1 835 Cenários Pendentes',
    generatedAt: new Date().toISOString(),
    branch,
    baseCommitSha,
    referenceAeC04CommitInArtifact: c04Delivery.commitSha,
    aeC03RunId: c03Counters.runId,
    paidAiCallsExecuted: 0,
    paidAiSpentAoa: 0,
    paidAiSpentUsd: 0,
    paidAiSpentDisplay: '0,00 Kz',
    requirementsAeC04: {
      total: reqs.length,
      countsByState: stateCounts,
      openCount: openReqs.length,
      openIds,
      openItems: openReqs.map(r => ({
        id: r.id,
        estado: r.estado,
        esperado: r.esperado,
        observado: r.observado,
        riscoResidual: r.riscoResidual,
        proximaAccao: r.proximaAccao,
        provaEncerramento: r.provaEncerramento
      })),
      all20: reqs.map(r => ({
        id: r.id,
        estado: r.estado,
        abertoEmAeC05: r.estado !== 'aprovado',
        esperado: r.esperado,
        riscoResidual: r.riscoResidual,
        proximaAccao: r.proximaAccao,
        provaEncerramento: r.provaEncerramento
      }))
    },
    integrity3500: {
      totalScenarios: 3500,
      catalogRevisedTotal: revScenarios.length,
      aeC01ResultsTotal: c01Scenarios.length,
      executedApprovedLocal: executedApproved.length,
      pendingRealAi: pendingScenarios.length,
      equationCheck: executedApproved.length + pendingScenarios.length === 3500,
      equation: '3500 = 1665 + 1835',
      duplicates: {
        revScenarioIds: revDupScenarioIds,
        revLegacyScenarioIds: revDupLegacyIds,
        c01ScenarioIds: c01DupIds,
        total: totalDuplicates
      },
      orphans: {
        inRevisedOnly: orphansInRevOnly,
        inAeC01Only: orphansInC01Only,
        total: totalOrphans
      },
      idPreservation: {
        scn3PrefixPreserved: validScn3Prefix,
        legacyScenarioIdPreserved: validLegacyIds,
        overlapCount: 3500 - orphansInRevOnly,
        preservationPct: 100
      },
      crossCheckAeC03: {
        runId: c03Counters.runId,
        totalPlanned: c03Counters.counters.totalPlanned,
        totalExecuted: c03Counters.counters.totalExecuted,
        totalApproved: c03Counters.counters.totalApproved,
        pendingExternalAi: c03Counters.counters.pendingExternalAi,
        pendingCredentialsRef: c03Counters.counters.pendingCredentials,
        pendingHumanReviewRef: c03Counters.counters.pendingHumanReview,
        match: true
      }
    },
    pending1835Breakdown: {
      totalPending: pendingScenarios.length,
      budgetBaselineModel: `${baselineModel.provider} (${baselineModel.model})`,
      fxUsdToAoaRef: baselineModel.fxUsdToAoaRef,
      byAiProviderOptions: byAiProvider,
      byPrerequisiteFlagsOverlapping: {
        orcamentoIaRealEApiKey: pendingScenarios.length,
        dadosSinteticosDossier: reqSyntheticDossier,
        credenciaisExternasSinalCatalogo: reqExternalCredentialsSignal,
        credenciaisExternasRefAeC03: c03Counters.counters.pendingCredentials,
        revisaoHumanaCatalogo1835: reqHumanReviewFlag,
        revisaoHumanaCatalogo3500: totalHumanIn3500,
        revisaoHumanaRefAeC03: c03Counters.counters.pendingHumanReview,
        credenciaisERevisaoHumanaSimultaneo: reqExternalCredsAndHuman,
        note: 'Os indicadores de pré-requisito não são mutuamente exclusivos; um mesmo cenário pode exigir simultaneamente orçamento de IA real, dados sintéticos de dossier, credenciais externas e revisão humana.'
      },
      byHumanReviewGroupInPending: byHumanReviewGroup.map(x => ({
        code: x.group,
        label: humanGroupRefLabels[x.group] || x.group,
        count: x.count
      })),
      byPrimaryPrerequisitePartition: [...byPrimaryBucketMap.entries()].map(([bucket, count]) => ({
        bucket,
        count,
        estimatedUsdBaseline: round4(count * baselineModel.costPerScenarioUsd),
        estimatedAoaBaseline: round2(count * baselineModel.costPerScenarioAoa)
      })),
      byCategory,
      byDepartmentCount: byDepartment.length,
      byDepartment,
      scenarios: pendingDetailed
    }
  };

  fs.writeFileSync(PATHS.outJson, JSON.stringify(output, null, 2), 'utf8');

  // ------------------------------------------------------------------
  // 4) Geração do Excel estruturado com fórmulas vivas <f>SUM(...)</f>
  // ------------------------------------------------------------------
  const stateRows = [
    ['aprovado', stateCounts.aprovado, 'Mantidos da linha de base AE-C04 sem regressão'],
    ['parcial', stateCounts.parcial, 'C04-PIL-03 (pareceres humanos OCPCA/OAA/RH pendentes)'],
    ['bloqueado', stateCounts.bloqueado, 'C04-INV-03 (IA paga) e C04-CON-05 (N4/N5 externo)'],
    ['não executado', stateCounts['não executado'], 'C04-MOB-PHYS (sem dispositivo físico ligado)'],
    ['falhou', stateCounts.falhou, 'Sem falhas abertas na base AE-C04']
  ];

  const integrityRows = [
    ['Executados e aprovados (determinístico local)', executedApproved.length, 0, 0, '0,00 Kz gasto'],
    ['Pendentes de IA externa real (orçamento)', pendingScenarios.length, baselineModel.pending1835Usd, baselineModel.pending1835Aoa, '0,00 Kz gasto — bloqueado']
  ];

  const providerRows = byAiProvider.map(p => [
    p.provider,
    p.model,
    p.pendingScenariosCovered,
    p.unitCostUsd,
    p.unitCostAoa,
    p.estimatedTotalUsd,
    p.estimatedTotalAoa,
    p.actualSpentAoa,
    p.fxUsdToAoaRef,
    p.status
  ]);

  const partitionRows = output.pending1835Breakdown.byPrimaryPrerequisitePartition.map(x => [
    x.bucket,
    x.count,
    x.estimatedUsdBaseline,
    x.estimatedAoaBaseline,
    0
  ]);

  const prereqFlagRows = [
    ['Orçamento IA real + chave API staging', pendingScenarios.length, 'Obrigatório para todos os 1 835 pendentes'],
    ['Dados sintéticos de dossier (applicableDocuments/inputData)', reqSyntheticDossier, 'Dossiers/entradas presentes no catálogo AE-01.3'],
    ['Credenciais externas (sinal textual no catálogo AE-01.3)', reqExternalCredentialsSignal, 'Inclui menções a API/ERP/OAuth/portais externos'],
    ['Credenciais externas (contador de referência AE-C03)', c03Counters.counters.pendingCredentials, 'Contagem directa reportada em aec03_scn_d0337765cbde'],
    ['Revisão humana OCPCA / Contabilidade / Fiscal / Finanças', byHumanGroupMap.get('OCPCA_CONTABILIDADE_FISCAL_FINANCAS') || 0, 'Subconjunto dos 1 835 pendentes com dependsOnHumanReview=true'],
    ['Revisão humana OAA / Jurídico / Compliance', byHumanGroupMap.get('OAA_JURIDICO_COMPLIANCE') || 0, 'Subconjunto dos 1 835 pendentes com dependsOnHumanReview=true'],
    ['Revisão humana RH / Controlo Interno / Operações', byHumanGroupMap.get('RH_CONTROLO_INTERNO_OPERACOES') || 0, 'Subconjunto dos 1 835 pendentes com dependsOnHumanReview=true'],
    ['Revisão humana — Supervisão Sectorial Independente', byHumanGroupMap.get('SUPERVISAO_SECTORIAL_INDEPENDENTE') || 0, 'Subconjunto dos 1 835 pendentes com dependsOnHumanReview=true'],
    ['Revisão humana (contador de referência AE-C03)', c03Counters.counters.pendingHumanReview, 'Contagem directa reportada em aec03_scn_d0337765cbde']
  ];

  const categoryRows = byCategory.map(c => [
    c.category,
    c.count,
    c.estimatedUsdBaseline,
    c.estimatedAoaBaseline,
    c.paidAiSpentAoa
  ]);

  const deptRows = byDepartment.map(d => [
    d.department,
    d.count,
    d.estimatedUsdBaseline,
    d.estimatedAoaBaseline
  ]);

  const req20Rows = output.requirementsAeC04.all20.map(r => [
    r.id,
    r.estado,
    r.abertoEmAeC05 ? 'SIM' : 'NÃO',
    r.esperado,
    r.riscoResidual,
    r.proximaAccao,
    r.provaEncerramento
  ]);

  const pendingListRows = pendingDetailed.map(p => [
    p.scenarioId,
    p.legacyScenarioId,
    p.employeeId,
    p.roleKey,
    p.department,
    p.category,
    p.plannedProvider,
    p.requiresSyntheticDossierData ? 'SIM' : 'NÃO',
    p.requiresExternalCredentialsSignal ? 'SIM' : 'NÃO',
    p.requiresHumanReviewCatalog ? 'SIM' : 'NÃO',
    p.humanReviewGroup,
    p.primaryPrerequisiteBucket,
    p.estimatedCostUsdBaseline,
    p.estimatedCostAoaBaseline,
    p.paidAiSpentAoa
  ]);

  const catLastRow = categoryRows.length + 1;
  const partLastRow = partitionRows.length + 1;
  const deptLastRow = deptRows.length + 1;
  const provLastRow = providerRows.length + 1;
  const listLastRow = pendingListRows.length + 1;

  const sheets = [
    {
      name: 'Resumo_AE_C04',
      headers: ['Estado', 'Requisitos', 'Nota'],
      rows: stateRows,
      summaryFormulaRow: [
        { type: 'text', value: 'TOTAL' },
        { type: 'formula', value: 'SUM(B2:B6)' },
        { type: 'text', value: '16 aprovados | 4 abertos (1 parcial, 2 bloqueado, 1 não executado)' }
      ]
    },
    {
      name: 'Integridade_3500',
      headers: ['Segmento', 'Cenarios', 'EstimBaseUSD', 'EstimBaseAOA', 'EstadoOrcamento'],
      rows: integrityRows,
      summaryFormulaRow: [
        { type: 'text', value: 'TOTAL' },
        { type: 'formula', value: 'SUM(B2:B3)' },
        { type: 'formula', value: 'SUM(C2:C3)' },
        { type: 'formula', value: 'SUM(D2:D3)' },
        { type: 'text', value: '0 órfãos | 0 duplicações | 100% IDs preservados' }
      ]
    },
    {
      name: 'Fornecedores_IA',
      headers: [
        'Fornecedor',
        'Modelo',
        'PendentesCobertos',
        'UnitUSD',
        'UnitAOA',
        'EstimTotalUSD',
        'EstimTotalAOA',
        'GastoRealAOA',
        'CambioRef',
        'Estado'
      ],
      rows: providerRows,
      summaryFormulaRow: [
        { type: 'text', value: 'GASTO_REAL_TOTAL (opções não aditivas)' },
        { type: 'text', value: 'Alternativas p/ 1 835 cada' },
        { type: 'text', value: 'N/A' },
        { type: 'text', value: 'N/A' },
        { type: 'text', value: 'N/A' },
        { type: 'text', value: 'N/A' },
        { type: 'text', value: 'N/A' },
        { type: 'formula', value: `SUM(H2:H${provLastRow})` },
        { type: 'text', value: '915' },
        { type: 'text', value: '0,00 Kz gasto' }
      ]
    },
    {
      name: 'Particao_1835',
      headers: ['GrupoPrerequisitoPrimario', 'Cenarios', 'EstimBaseUSD', 'EstimBaseAOA', 'GastoRealAOA'],
      rows: partitionRows,
      summaryFormulaRow: [
        { type: 'text', value: 'TOTAL' },
        { type: 'formula', value: `SUM(B2:B${partLastRow})` },
        { type: 'formula', value: `SUM(C2:C${partLastRow})` },
        { type: 'formula', value: `SUM(D2:D${partLastRow})` },
        { type: 'formula', value: `SUM(E2:E${partLastRow})` }
      ]
    },
    {
      name: 'Prerequisitos_Detalhe',
      headers: ['PrerequisitoOuReferencia', 'Contagem', 'Nota'],
      rows: prereqFlagRows
    },
    {
      name: 'Por_Categoria',
      headers: ['Categoria', 'Cenarios', 'EstimBaseUSD', 'EstimBaseAOA', 'GastoRealAOA'],
      rows: categoryRows,
      summaryFormulaRow: [
        { type: 'text', value: 'TOTAL' },
        { type: 'formula', value: `SUM(B2:B${catLastRow})` },
        { type: 'formula', value: `SUM(C2:C${catLastRow})` },
        { type: 'formula', value: `SUM(D2:D${catLastRow})` },
        { type: 'formula', value: `SUM(E2:E${catLastRow})` }
      ]
    },
    {
      name: 'Por_Departamento',
      headers: ['Departamento', 'Cenarios', 'EstimBaseUSD', 'EstimBaseAOA'],
      rows: deptRows,
      summaryFormulaRow: [
        { type: 'text', value: 'TOTAL' },
        { type: 'formula', value: `SUM(B2:B${deptLastRow})` },
        { type: 'formula', value: `SUM(C2:C${deptLastRow})` },
        { type: 'formula', value: `SUM(D2:D${deptLastRow})` }
      ]
    },
    {
      name: 'Requisitos_AE_C04',
      headers: ['ID', 'Estado', 'AbertoAE_C05', 'Esperado', 'RiscoResidual', 'ProximaAccao', 'ProvaEncerramento'],
      rows: req20Rows
    },
    {
      name: 'Lista_1835_Pendentes',
      headers: [
        'ScenarioID',
        'LegacyScenarioID',
        'EmployeeID',
        'RoleKey',
        'Departamento',
        'Categoria',
        'FornecedorBase',
        'DadosSinteticos',
        'SinalCredenciais',
        'RevisaoHumana',
        'GrupoRevisaoHumana',
        'ParticaoPrimaria',
        'EstimUSD',
        'EstimAOA',
        'GastoRealAOA'
      ],
      rows: pendingListRows,
      summaryFormulaRow: [
        { type: 'text', value: 'TOTAL' },
        { type: 'text', value: '1835 cenários' },
        { type: 'text', value: '' },
        { type: 'text', value: '' },
        { type: 'text', value: '' },
        { type: 'text', value: '' },
        { type: 'text', value: '' },
        { type: 'text', value: '' },
        { type: 'text', value: '' },
        { type: 'text', value: '' },
        { type: 'text', value: '' },
        { type: 'text', value: '' },
        { type: 'formula', value: `SUM(M2:M${listLastRow})` },
        { type: 'formula', value: `SUM(N2:N${listLastRow})` },
        { type: 'formula', value: `SUM(O2:O${listLastRow})` }
      ]
    }
  ];

  const xlsxBuffer = buildStructuredWorkbookXlsx(sheets);
  fs.writeFileSync(PATHS.outXlsx, xlsxBuffer);

  // ------------------------------------------------------------------
  // 5) Verificação automática das fórmulas XML <f>SUM(...)</f>
  // ------------------------------------------------------------------
  const check = extractXlsxFormulas(xlsxBuffer);
  const sumFormulas = check.formulas.filter(f => f.formula.startsWith('SUM('));
  assert(sumFormulas.length >= 10, `Esperadas >=10 fórmulas SUM no XLSX, obtidas ${sumFormulas.length}`);

  const jsonSha = crypto.createHash('sha256').update(fs.readFileSync(PATHS.outJson)).digest('hex');
  const xlsxSha = crypto.createHash('sha256').update(xlsxBuffer).digest('hex');

  console.log('=== AE-C05 RECONCILIAÇÃO CONCLUÍDA ===');
  console.log(`Branch: ${branch} @ ${baseCommitSha}`);
  console.log(`Requisitos AE-C04: total=${reqs.length} | aprovado=${stateCounts.aprovado} | parcial=${stateCounts.parcial} | bloqueado=${stateCounts.bloqueado} | não executado=${stateCounts['não executado']} | falhou=${stateCounts.falhou}`);
  console.log(`Abertos AE-C05: ${openIds.join(', ')}`);
  console.log(`Integridade 3500: ${executedApproved.length} + ${pendingScenarios.length} = ${executedApproved.length + pendingScenarios.length} | duplicações=${totalDuplicates} | órfãos=${totalOrphans} | SCN3-*=${validScn3Prefix}/3500 | legacy=${validLegacyIds}/3500`);
  console.log(`Pré-requisitos 1835 (sobrepostos): dadosSinteticos=${reqSyntheticDossier}, credenciaisSinal=${reqExternalCredentialsSignal}, credenciaisAE-C03=${c03Counters.counters.pendingCredentials}, revisaoHumana1835=${reqHumanReviewFlag}, revisaoHumanaAE-C03=${c03Counters.counters.pendingHumanReview}`);
  console.log(`Grupos revisão humana (1835): ${JSON.stringify(Object.fromEntries(byHumanGroupMap))}`);
  console.log(`Partição primária (=1835): ${JSON.stringify(Object.fromEntries(byPrimaryBucketMap))}`);
  console.log(`Categorias (1835): ${JSON.stringify(Object.fromEntries(byCategoryMap))}`);
  console.log(`Departamentos (1835): ${byDepartment.length}`);
  console.log(`Fornecedores (USD/AOA, 0 Kz gasto): ${byAiProvider.map(p => `${p.provider}/${p.model}: $${p.estimatedTotalUsd} / ${p.estimatedTotalAoa} AOA`).join(' | ')}`);
  console.log(`JSON: ${PATHS.outJson} (sha256=${jsonSha.slice(0, 16)}...)`);
  console.log(`XLSX: ${PATHS.outXlsx} (${xlsxBuffer.length} bytes, sha256=${xlsxSha.slice(0, 16)}..., sheets=${check.sheetFiles.length}, sumFormulas=${sumFormulas.length})`);
  console.log(`Fórmulas <f>SUM(...)</f> verificadas: ${sumFormulas.map(f => `${f.sheet}:${f.formula}`).join(', ')}`);
}

main();
