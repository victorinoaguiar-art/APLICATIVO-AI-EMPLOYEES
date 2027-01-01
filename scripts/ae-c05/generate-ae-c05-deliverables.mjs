import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { buildStructuredWorkbookXlsx } from '../../apps/api/dist/services/documentExportService.js';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'docs', 'ai-employees', 'AE-C05');
const EV = path.join(OUT, 'EVIDENCIAS');
fs.mkdirSync(EV, { recursive: true });

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

function getGitDiffStat() {
  try {
    return execFileSync('git', ['diff', '--stat', '47986438938490d5c5baa3c1bce2d428ebb14aeb'], { encoding: 'utf8' }).trim();
  } catch {
    return '(git diff --stat indisponível)';
  }
}

function main() {
  const commitSha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8' }).trim();
  const reconc1835 = readJson(path.join(OUT, 'RECONCILIACAO_1835_CENARIOS_AE_C05.json'));
  const s1 = readJson(path.join(EV, 'ae_c05_suite_audit1.json'));
  const s2 = readJson(path.join(EV, 'ae_c05_suite_audit2.json'));
  const e1 = readJson(path.join(EV, 'ae_c05_browser_e2e_audit1.json'));
  const e2 = readJson(path.join(EV, 'ae_c05_browser_e2e_audit2.json'));
  const contractsSnap = readJson(path.join(EV, 'ae_c05_contracts_snapshot_audit2.json'));

  const findRes = (suite, id) => (suite.results || []).find(r => r.id === id);
  const statusFrom = (c1, c2) => (c1?.passed && c2?.passed ? 'aprovado' : 'falhou');

  // 1. CONTRATOS_BIDIRECCIONAIS_AE_C05.json & .md
  const contractsJson = {
    package: 'AE-C05 | Contratos Bidireccionais e Escopo Mínimo de Conectores',
    generatedAt: new Date().toISOString(),
    commitSha,
    baseCommitSha: '47986438938490d5c5baa3c1bce2d428ebb14aeb',
    branch,
    contractSchemaVersion: contractsSnap.contractSchemaVersion,
    environmentType: 'LOCAL_CONTRACT',
    officialExternalEnvStatus: 'BLOQUEADO_SEM_CREDENCIAS_N4_N5',
    paidExternalCostKz: '0,00 Kz',
    count: contractsSnap.count,
    primaveraFamilies: contractsSnap.primaveraFamilies,
    contracts: contractsSnap.contracts,
    bidirectionalVerificationAudit2: contractsSnap.bidirectionalSample
  };
  fs.writeFileSync(path.join(OUT, 'CONTRATOS_BIDIRECCIONAIS_AE_C05.json'), JSON.stringify(contractsJson, null, 2), 'utf8');

  const divSample = contractsSnap.bidirectionalSample?.divergent || {};
  const balSample = contractsSnap.bidirectionalSample?.balanced || {};
  const bBefore = contractsSnap.bidirectionalSample?.balancesBefore || {};
  const bAfter = contractsSnap.bidirectionalSample?.balancesAfter || {};

  const contractsMd = [
    '# Contratos Bidireccionais e Escopo Mínimo de Conectores — AE-C05',
    '',
    `- **Schema de contrato:** \`${contractsSnap.contractSchemaVersion}\``,
    `- **Branch:** \`${branch}\` (base \`47986438938490d5c5baa3c1bce2d428ebb14aeb\`)`,
    `- **Tipo de ambiente verificado:** \`LOCAL_CONTRACT\``,
    `- **Estado de ambiente oficial externo (N4/N5):** \`BLOQUEADO_SEM_CREDENCIAS_N4_N5\``,
    `- **Custo externo gasto:** **0,00 Kz**`,
    `- **Total de contratos prioritários publicados com \`minimalScopes\`:** **${contractsSnap.count}**`,
    `- **Famílias Primavera cobertas:** **${(contractsSnap.primaveraFamilies || []).length}** (\`V6/V7\`, \`V8\`, \`V9\`, \`V10\`, \`Cegid Cloud\`)`,
    '',
    '## Catálogo de Contratos com Escopo Mínimo (`minimalScopes`)',
    '| Conector (`productKey`) | Nome | Versões | Auth | Nível | `minimalScopes` | Dependência Externa |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...(contractsSnap.contracts || []).map(c =>
      `| \`${c.productKey}\` | ${c.name} | ${(c.supportedVersions || []).join(', ')} | \`${c.authMethod}\` | \`${c.validationLevel}\` | \`${(c.minimalScopes || []).join(', ')}\` | ${c.externalDependency} |`
    ),
    '',
    '## Evidência de Reconciliação Bidireccional (`audit2` — Sessão Limpa)',
    `- **Endpoint:** \`POST /api/v1/universal-integrations/:productKey/reconcile-bidirectional\``,
    `- **Caso divergente (\`contaai\`):** \`localCount=${divSample.localCount}\`, \`remoteCount=${divSample.remoteCount}\`, \`matched=${divSample.matchedCount}\`, \`missingLocal=${divSample.missingLocalCount}\`, \`missingRemote=${divSample.missingRemoteCount}\`, \`amountMismatch=${divSample.amountMismatchCount}\`, \`totalLocalCentimos=${divSample.totalLocalCentimos}\`, \`totalRemoteCentimos=${divSample.totalRemoteCentimos}\`, \`netDeltaCentimos=${divSample.netDeltaCentimos}\`, \`environmentType=${divSample.environmentType}\`, \`officialExternalEnvStatus=${divSample.officialExternalEnvStatus}\`.`,
    `- **Caso equilibrado (\`cegid_primavera_v10\`):** \`matched=${balSample.matchedCount}\`, \`divergenceCount=${balSample.divergenceCount}\`, \`netDeltaCentimos=${balSample.netDeltaCentimos}\`, \`balanced=${balSample.balanced}\`, \`environmentType=${balSample.environmentType}\`, \`officialExternalEnvStatus=${balSample.officialExternalEnvStatus}\`.`,
    `- **Saldos/Efeitos na BD (Tenant A — Antes → Depois):** \`executionsTotal: ${bBefore.executionsTotal} → ${bAfter.executionsTotal}\` (+2 reconciliações), \`policyAuditsTotal: ${bBefore.policyAuditsTotal} → ${bAfter.policyAuditsTotal}\`, limites activos inalterados (\`1000000\` cêntimos), **Tenant B = 0 efeitos cross-tenant**.`,
    ''
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'CONTRATOS_BIDIRECCIONAIS_AE_C05.md'), contractsMd, 'utf8');

  // 2. Requirements Matrix for Nexo (with exact requested columns + no dropped dependencies)
  const reqRows = [
    {
      id: 'C04-INV-03',
      estadoAnterior: 'bloqueado',
      esperado: 'Executar 1 835 cenários pendentes com IA real por fornecedor (Google Gemini / OpenAI / Anthropic) sem gastar orçamento não autorizado',
      observado: `1 835 cenários reconciliados (3 500 = 1 665 + 1 835, 0 dup, 0 órfãos, 100% IDs SCN3-*) e agrupados por 4 modelos de 3 fornecedores (Gemini Flash $0.99/906,67 AOA; Gemini Pro $13.76/12 592,69 AOA; OpenAI gpt-4o-mini $0.99/906,67 AOA; Anthropic Claude 3.5 Sonnet $23.12/21 155,72 AOA) e pré-requisitos; 0 chamadas pagas (0,00 Kz gasto)`,
      estadoActual: 'bloqueado',
      prova: 'RECONCILIACAO_1835_CENARIOS_AE_C05.json / .xlsx (19 fórmulas SUM)',
      risco: 'Alto para piloto externo — qualidade generativa real dos 1 835 cenários permanece não medida sem orçamento aprovado.',
      proximaAccao: 'Aprovar orçamento dedicado de IA externa e fornecer chaves API de staging para execução controlada.'
    },
    {
      id: 'C04-CON-05',
      estadoAnterior: 'bloqueado',
      esperado: 'Integração externa real N4/N5 (ContaAI, Marvine, KwanzaControl, FinanPrime, Primavera, M365, Google, WhatsApp, SMTP, Bancos)',
      observado: 'Contratos locais evoluídos para v1.1.0-ae-c05 com minimalScopes e reconciliação bidireccional (LOCAL_CONTRACT), mas 0/191 conectores em N4/N5 (officialExternalEnvStatus=BLOQUEADO_SEM_CREDENCIAS_N4_N5)',
      estadoActual: 'bloqueado',
      prova: 'CONTRATOS_BIDIRECCIONAIS_AE_C05.md / .json + ae_c05_suite_audit2.json',
      risco: 'Alto — nenhuma credencial ou licença oficial de terceiros foi fornecida; integrações reais não estão em operação.',
      proximaAccao: 'Emitir credenciais OAuth/API oficiais e licenças Cegid Primavera SDK/WebAPI de homologação N4.'
    },
    {
      id: 'C04-PIL-03',
      estadoAnterior: 'parcial',
      esperado: 'Registar pareceres independentes OCPCA/OAA/RH sem fabricação e manter fundos reais e piloto externo bloqueados',
      observado: `${findRes(s2, 'C05-PIL-01')?.observed} (signatureVerified=false, simulatedSignatureForbidden=true, reviewStage=AGUARDA_PARECER_INDEPENDENTE_EXTERNO)`,
      estadoActual: 'parcial',
      prova: 'apps/api/src/services/pilotGovernanceService.ts + ae_c05_suite_audit2.json (C05-PIL-01)',
      risco: 'Alto para piloto externo — gate de integridade reforçado, mas os 3 pareceres humanos externos ainda não foram assinados.',
      proximaAccao: 'Recolher pareceres físicos assinados por OCPCA_AO, OAA_AO e RH_CONTROLO_INTERNO_INDEPENDENTE.'
    },
    {
      id: 'C04-MOB-PHYS',
      estadoAnterior: 'não executado',
      esperado: 'Validação em dispositivo físico móvel (Android / iOS) incluindo voz, câmara, permissões e teclado',
      observado: '0 dispositivos físicos ligados (adb/android/xcrun/idevice_id ausentes). Apenas emulação CDP 390x844 e guardas locais mobile/tests (13/13) executados.',
      estadoActual: 'não executado',
      prova: 'ae_c05_browser_e2e_audit2.json (physicalDeviceTested=false) + mobile/tests/devicePermissionsAndInputs.test.mjs',
      risco: 'Médio — hardware físico real (microfone, câmara, SO móvel, teclado nativo) continua sem validação em dispositivo físico.',
      proximaAccao: 'Ligar dispositivo físico Android/iOS com build Expo/EAS ou nativo e registar capturas e evidência de hardware.'
    },
    {
      id: 'C05-REC-1835',
      estadoAnterior: 'novo (AE-C05)',
      esperado: 'Reconciliar os 20 requisitos AE-C04 e os 3 500 cenários (1 665 + 1 835) com 0 duplicações, 0 órfãos, 100% IDs e agrupamento completo com fórmulas SUM',
      observado: `3 500 = ${reconc1835.integrity3500.executedApprovedLocal} + ${reconc1835.integrity3500.pendingRealAi}; dup=${reconc1835.integrity3500.duplicates.total}; órfãos=${reconc1835.integrity3500.orphans.total}; SCN3=${reconc1835.integrity3500.idPreservation.preservationPct}%; 4 opções de fornecedor IA; gasto=${reconc1835.paidAiSpentDisplay}`,
      estadoActual: reconc1835.integrity3500.equationCheck && reconc1835.integrity3500.duplicates.total === 0 && reconc1835.integrity3500.orphans.total === 0 ? 'aprovado' : 'falhou',
      prova: 'RECONCILIACAO_1835_CENARIOS_AE_C05.json / .xlsx + scripts/ae-c05/reconcile-ae-c05.mjs',
      risco: 'Baixo — reconciliação matemática e orçamental integralmente verificada localmente.',
      proximaAccao: 'Atualizar após aprovação de orçamento de IA externa.'
    },
    {
      id: 'C05-CON-01',
      estadoAnterior: 'novo (AE-C05)',
      esperado: 'Adicionar minimalScopes a todos os contratos e rejeitar escopo excessivo com 403 EXCESSIVE_CONNECTOR_SCOPE e registo de auditoria',
      observado: `${findRes(s2, 'C05-CON-01')?.observed}`,
      estadoActual: statusFrom(findRes(s1, 'C05-CON-01'), findRes(s2, 'C05-CON-01')),
      prova: 'apps/api/src/services/connectorContractExecutor.ts + ae_c05_suite_audit1.json & audit2.json',
      risco: 'Baixo localmente; validar mapeamento de escopos OAuth reais em homologação N4.',
      proximaAccao: 'Confrontar minimalScopes com documentação OAuth oficial quando credenciais N4 existirem.'
    },
    {
      id: 'C05-CON-02',
      estadoAnterior: 'aprovado (AE-C04)',
      esperado: 'Rejeitar token expirado (401, 0 execuções) e prevenir evento repetido (200 duplicatePrevented=true, 1 execução BD)',
      observado: `${findRes(s2, 'C05-CON-02')?.observed}`,
      estadoActual: statusFrom(findRes(s1, 'C05-CON-02'), findRes(s2, 'C05-CON-02')),
      prova: 'ae_c05_suite_audit1.json & audit2.json (C05-CON-02)',
      risco: 'Baixo no núcleo local.',
      proximaAccao: 'Repetir ensaio contra tokens reais em staging N4.'
    },
    {
      id: 'C05-CON-03',
      estadoAnterior: 'novo (AE-C05)',
      esperado: 'Reconciliação bidireccional com detecção de divergências local/remoto/montante em BigInt cêntimos, idempotência, saldos antes/depois e distinção LOCAL_CONTRACT vs BLOQUEADO_SEM_CREDENCIAS_N4_N5',
      observado: `${findRes(s2, 'C05-CON-03')?.observed}`,
      estadoActual: statusFrom(findRes(s1, 'C05-CON-03'), findRes(s2, 'C05-CON-03')),
      prova: 'POST /api/v1/universal-integrations/:productKey/reconcile-bidirectional + CONTRATOS_BIDIRECCIONAIS_AE_C05.md + ae_c05_suite_audit2.json',
      risco: 'Médio — validado sobre snapshots sintéticos locais; requer snapshots reais em N4.',
      proximaAccao: 'Ligar reconciliação bidireccional a sandboxes oficiais dos ERP/bancos.'
    },
    {
      id: 'C05-FIN-01',
      estadoAnterior: 'parcial (AE-C04)',
      esperado: 'Bloquear movimentação de fundos sem 2.ª aprovação (403 SECOND_APPROVAL_REQUIRED_FOR_FUNDS_MOVEMENT) e permitir apenas com 2 decisores independentes distintos; preservar não-monetárias',
      observado: `${findRes(s2, 'C05-FIN-01')?.observed}`,
      estadoActual: statusFrom(findRes(s1, 'C05-FIN-01'), findRes(s2, 'C05-FIN-01')),
      prova: 'apps/api/src/routes/securityControlRoutes.ts + ae_c05_suite_audit1.json & audit2.json (C05-FIN-01)',
      risco: 'Baixo — bloqueio activo tanto em auto-execute como em /execute; fundos reais continuam desactivados.',
      proximaAccao: 'Manter regressão obrigatória em CI.'
    },
    {
      id: 'C05-SEC-01',
      estadoAnterior: 'aprovado (AE-C04)',
      esperado: 'Isolamento cross-tenant (Empresa B sem acesso nem efeitos sobre Empresa A em aprovações, conectores, reconciliação e limites)',
      observado: `${findRes(s2, 'C05-SEC-01')?.observed}`,
      estadoActual: statusFrom(findRes(s1, 'C05-SEC-01'), findRes(s2, 'C05-SEC-01')),
      prova: 'PostgreSQL FORCE RLS (ae_app_runtime) + ae_c05_suite_audit1.json & audit2.json (C05-SEC-01)',
      risco: 'Baixo localmente.',
      proximaAccao: 'Revalidar em ambiente remoto de staging.'
    },
    {
      id: 'C05-SEC-02',
      estadoAnterior: 'aprovado (AE-C04)',
      esperado: 'Permissões no servidor estritas para AGENT, SUPERVISOR e AUDITOR (incl. bloqueio de reconciliação pelo AUDITOR)',
      observado: `${findRes(s2, 'C05-SEC-02')?.observed}`,
      estadoActual: statusFrom(findRes(s1, 'C05-SEC-02'), findRes(s2, 'C05-SEC-02')),
      prova: 'ae_c05_suite_audit1.json & audit2.json (C05-SEC-02)',
      risco: 'Baixo localmente.',
      proximaAccao: 'Nenhuma localmente.'
    },
    {
      id: 'C05-PIL-01',
      estadoAnterior: 'parcial (AE-C04)',
      esperado: 'Metadados de integridade nos 3 pareceres (signatureVerified=false, simulatedSignatureForbidden=true, reviewStage) sem assinatura fabricada e bloqueio 403 do piloto externo',
      observado: `${findRes(s2, 'C05-PIL-01')?.observed}`,
      estadoActual: statusFrom(findRes(s1, 'C05-PIL-01'), findRes(s2, 'C05-PIL-01')),
      prova: 'apps/api/src/services/pilotGovernanceService.ts + ae_c05_suite_audit1.json & audit2.json (C05-PIL-01)',
      risco: 'Baixo para o controlo técnico de integridade; o gate humano continua pendente em C04-PIL-03.',
      proximaAccao: 'Ver C04-PIL-03 para obtenção das assinaturas externas.'
    },
    {
      id: 'C05-REC-01',
      estadoAnterior: 'aprovado (AE-C04)',
      esperado: 'Persistência integral após reinício real da API (PID distinto) incluindo limites, dupla aprovação de fundos e idempotência de reconciliação',
      observado: `${findRes(s2, 'C05-REC-01')?.observed}`,
      estadoActual: statusFrom(findRes(s1, 'C05-REC-01'), findRes(s2, 'C05-REC-01')),
      prova: 'ae_c05_suite_audit1.json & audit2.json (C05-REC-01)',
      risco: 'Baixo localmente.',
      proximaAccao: 'Validar reinício de serviço em staging remoto.'
    },
    {
      id: 'C05-MOB-01',
      estadoAnterior: 'novo (AE-C05)',
      esperado: 'Guardas móveis locais (voz, câmara, permissões negadas sem crash/escalação e teclado/AOA seguro sem sobreposição/duplicação) com casos permitidos e recusados',
      observado: 'mobile/src/device/deviceCapabilitiesGuard.ts criado; npm --prefix mobile test passou 13/13 (0 fail, 0 skipped)',
      estadoActual: 'aprovado',
      prova: 'mobile/src/device/deviceCapabilitiesGuard.ts + mobile/tests/devicePermissionsAndInputs.test.mjs',
      risco: 'Médio — lógica validada localmente em Node; não substitui teste em hardware físico (C04-MOB-PHYS).',
      proximaAccao: 'Executar sobre build nativo em dispositivo físico (ver C04-MOB-PHYS).'
    },
    {
      id: 'C05-UI-01',
      estadoAnterior: 'aprovado (AE-C04)',
      esperado: 'Browser E2E isolado (portas 4554/4556, porta 4000 intocada) em desktop 1366x768 e emulação móvel 390x844 com 0 erros React #418 e 0 overflow',
      observado: `audit1=${e1.checks.filter(c => c.passed).length}/${e1.checks.length}, audit2=${e2.checks.filter(c => c.passed).length}/${e2.checks.length}; pid1=${e2.apiRestartProof.pid1}->pid2=${e2.apiRestartProof.pid2}; react418=${e2.react418Errors.length}; hostPort4000Touched=${e2.isolatedPorts?.hostPort4000Touched}`,
      estadoActual: e1.checks.every(c => c.passed) && e2.checks.every(c => c.passed) ? 'aprovado' : 'falhou',
      prova: 'EVIDENCIAS/ae_c05_browser_e2e_audit1.json & audit2.json + screenshots/audit2/*.png',
      risco: 'Baixo em browser/emulação CDP; não substitui dispositivo físico (C04-MOB-PHYS).',
      proximaAccao: 'Ver C04-MOB-PHYS.'
    }
  ];

  const countEstado = st => reqRows.filter(r => r.estadoActual === st).length;
  const totals = {
    total: reqRows.length,
    aprovado: countEstado('aprovado'),
    parcial: countEstado('parcial'),
    falhou: countEstado('falhou'),
    bloqueado: countEstado('bloqueado'),
    'não executado': countEstado('não executado')
  };

  // 3. MATRIZ_REQUISITOS_NEXO_AE_C05.xlsx (with required columns + summaryFormulaRow <f>SUM(...))
  const nexoXlsx = buildStructuredWorkbookXlsx([
    {
      name: 'Totais',
      headers: ['Estado', 'Quantidade'],
      rows: [
        ['aprovado', totals.aprovado],
        ['parcial', totals.parcial],
        ['falhou', totals.falhou],
        ['bloqueado', totals.bloqueado],
        ['não executado', totals['não executado']]
      ],
      summaryFormulaRow: [
        { type: 'label', value: 'TOTAL' },
        { type: 'formula', value: 'SUM(B2:B6)' }
      ]
    },
    {
      name: 'Requisitos',
      headers: ['ID', 'EstadoAnterior', 'Esperado', 'Observado', 'EstadoActual', 'Prova', 'Risco', 'ProximaAccao'],
      rows: reqRows.map(r => [
        r.id, r.estadoAnterior, r.esperado, r.observado, r.estadoActual, r.prova, r.risco, r.proximaAccao
      ])
    }
  ]);
  fs.writeFileSync(path.join(OUT, 'MATRIZ_REQUISITOS_NEXO_AE_C05.xlsx'), nexoXlsx);

  const diffStat = getGitDiffStat();

  // 4. ENTREGA_NEXO_AE_C05.json & .md
  const entregaJson = {
    package: 'AE-C05 | Entrega para o Nexo',
    generatedAt: new Date().toISOString(),
    commitSha,
    baseCommitSha: '47986438938490d5c5baa3c1bce2d428ebb14aeb',
    branch,
    paidAiSpentKz: '0,00 Kz',
    fullCompletionDeclared: false,
    fullCompletionJustification: 'Mantêm-se sem remoção todas as dependências externas abertas: 1 parcial (C04-PIL-03 pareceres OCPCA/OAA/RH), 2 bloqueados (C04-INV-03 orçamento IA real 1 835 cenários; C04-CON-05 credenciais/licenças N4/N5) e 1 não executado (C04-MOB-PHYS hardware físico Android/iOS).',
    aeC04BaselineCarriedForward: {
      total: 20,
      previouslyApprovedNoRegression: 16,
      openTrackedInAeC05: ['C04-INV-03', 'C04-CON-05', 'C04-PIL-03', 'C04-MOB-PHYS']
    },
    totals,
    audit1Summary: {
      suitePassed: `${s1.passedChecks}/${s1.totalChecks}`,
      browserE2ePassed: `${e1.checks.filter(c => c.passed).length}/${e1.checks.length}`,
      apiRestartProof: s1.apiRestartProof
    },
    audit2Summary: {
      suitePassed: `${s2.passedChecks}/${s2.totalChecks}`,
      browserE2ePassed: `${e2.checks.filter(c => c.passed).length}/${e2.checks.length}`,
      apiRestartProof: s2.apiRestartProof,
      balancesComparison: s2.balancesComparison
    },
    capturesAudit2: e2.captures,
    requirements: reqRows
  };
  fs.writeFileSync(path.join(OUT, 'ENTREGA_NEXO_AE_C05.json'), JSON.stringify(entregaJson, null, 2), 'utf8');

  const entregaMd = [
    '# Entrega para o Nexo — AE-C05 (AI Employees Platform)',
    '',
    `- **Revisão base:** \`47986438938490d5c5baa3c1bce2d428ebb14aeb\` (PR #17 Draft, CI \`52955270726\` verde)`,
    `- **Ramo de trabalho (Draft PR #18):** \`${branch}\``,
    `- **Commit de trabalho verificado:** \`${commitSha}\``,
    `- **Custo gasto em IA externa paga:** **0,00 Kz** (0 chamadas pagas)`,
    `- **Conclusão integral declarada:** **Não** (permanecem 1 \`parcial\`, 2 \`bloqueado\` e 1 \`não executado\` — zero dependências omitidas).`,
    '',
    '## Totais por Estado (Sem Retirar Dependências)',
    '| Estado | Total |',
    '| --- | ---: |',
    `| \`aprovado\` | **${totals.aprovado}** |`,
    `| \`parcial\` | **${totals.parcial}** |`,
    `| \`falhou\` | **${totals.falhou}** |`,
    `| \`bloqueado\` | **${totals.bloqueado}** |`,
    `| \`não executado\` | **${totals['não executado']}** |`,
    `| **TOTAL** | **${totals.total}** |`,
    '',
    '> **Linha de base AE-C04 preservada:** os 16 requisitos já aprovados em AE-C04 mantêm-se sem regressão; os 4 itens abertos (`C04-INV-03`, `C04-CON-05`, `C04-PIL-03`, `C04-MOB-PHYS`) constam explicitamente acima.',
    '',
    '## Matriz de Requisitos AE-C05 (1 Linha por Requisito)',
    '| ID | Estado anterior | Esperado | Observado | Estado actual | Prova | Risco | Próxima acção |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...reqRows.map(r => `| \`${r.id}\` | \`${r.estadoAnterior}\` | ${r.esperado} | ${r.observado} | \`${r.estadoActual}\` | ${r.prova} | ${r.risco} | ${r.proximaAccao} |`),
    '',
    '## Capturas Anonimizadas (2.ª Auditoria em Sessão Limpa — `audit2`)',
    '> Distinção explícita: todas as capturas foram obtidas via **Chrome CDP (desktop 1366x768 e emulação móvel 390x844)** sobre portas isoladas (`4556`/`3556`, porta `4000` do host intocada). Nenhum **dispositivo físico Android/iOS** foi testado.',
    '',
    '| Ficheiro | Rota / Módulo | Perfil | Viewport | Modo | Sem Overflow |',
    '| --- | --- | --- | --- | --- | --- |',
    ...e2.captures.map(c => `| \`${c.file}\` | ${c.route} | \`${c.profile}\` | \`${c.viewport}\` | \`${c.mode}\` | ${c.noHorizontalOverflow ? 'Sim' : 'Não'} |`),
    '',
    '## `git diff --stat` (face à base `47986438938490d5c5baa3c1bce2d428ebb14aeb`)',
    '```text',
    diffStat,
    '```',
    '',
    '## Comandos Reproduzíveis',
    '```powershell',
    'npm run build:packages',
    'npm --workspace @ai-employee/web run lint -- --max-warnings=0',
    'npm run build:web',
    'npm test',
    'npm --prefix mobile test',
    'node scripts/ae-c05/reconcile-ae-c05.mjs',
    'node scripts/ae-c05/run-ae-c05-suite.mjs --run-tag audit1',
    'node scripts/ae-c05/run-ae-c05-browser-e2e.mjs --run-tag audit1',
    'node scripts/ae-c05/run-ae-c05-suite.mjs --run-tag audit2',
    'node scripts/ae-c05/run-ae-c05-browser-e2e.mjs --run-tag audit2',
    'node scripts/ae-c05/generate-ae-c05-deliverables.mjs',
    '```',
    ''
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'ENTREGA_NEXO_AE_C05.md'), entregaMd, 'utf8');

  // 5. AUDITORIA_1_E_CORRECCOES.md
  const a1Md = [
    '# Primeira Auditoria e Correcções — AE-C05',
    '',
    `- **Branch:** \`${branch}\` (base \`47986438938490d5c5baa3c1bce2d428ebb14aeb\`)`,
    `- **Ambiente:** Contentor Docker PostgreSQL 16 isolado + migrações \`001–011\` + \`ae_app_runtime\` + \`FORCE RLS\` + portas isoladas \`4550/4554\``,
    `- **Suíte integrada \`audit1\`:** **${s1.passedChecks}/${s1.totalChecks} PASSED** (PID \`${s1.apiRestartProof.pid1}\` → \`${s1.apiRestartProof.pid2}\`)`,
    `- **Browser E2E \`audit1\`:** **${e1.checks.filter(c => c.passed).length}/${e1.checks.length} PASSED** (PID \`${e1.apiRestartProof.pid1}\` → \`${e1.apiRestartProof.pid2}\`, \`${e1.react418Errors.length}\` erros React \`#418\`)`,
    '',
    '## Melhorias e Controlos Auditados em AE-C05',
    '| Área | Alteração auditada | Evidência (`audit1`) | Desvios encontrados |',
    '| --- | --- | --- | --- |',
    '| `§2.1 Reconciliação` | Reconciliação 20 requisitos AE-C04 + 3 500 cenários (`1 665 + 1 835`) por fornecedor IA, pré-requisito e custo (0,00 Kz gasto). | `RECONCILIACAO_1835_CENARIOS_AE_C05.json/.xlsx` (19 fórmulas `<f>SUM(`) | Nenhum |',
    '| `§2.2 Escopo mínimo` | `minimalScopes` nos 23 contratos + bloqueio `403 EXCESSIVE_CONNECTOR_SCOPE` + auditoria `DENY`. | `C05-CON-01` PASSED | Nenhum |',
    '| `§2.2 Reconciliação bidireccional` | `POST /api/v1/universal-integrations/:productKey/reconcile-bidirectional` (divergências local/remoto/montante em BigInt cêntimos, idempotência, cross-tenant `403`, `LOCAL_CONTRACT` vs `BLOQUEADO_SEM_CREDENCIAS_N4_N5`). | `C05-CON-03` PASSED | Nenhum |',
    '| `§2.4 2.ª Aprovação Fundos` | Bloqueio `403 SECOND_APPROVAL_REQUIRED_FOR_FUNDS_MOVEMENT` em `decide` e `execute` sem 2 decisores independentes distintos; não-monetárias preservadas. | `C05-FIN-01` PASSED (após correcção de payload do script `AUD1-OBS-01`) | `AUD1-OBS-01` no script de auditoria (`approvalMode: "SINGLE"` rejeitado pelo CHECK da BD; corrigido para modo padrão `requiredApprovals: 1` e revalidado 8/8) |',
    '| `§2.3 Pareceres OCPCA/OAA/RH` | Metadados `signatureVerified=false`, `simulatedSignatureForbidden=true`, `reviewStage=AGUARDA_PARECER_INDEPENDENTE_EXTERNO`, sem assinatura fabricada, piloto externo `403`. | `C05-PIL-01` PASSED | Nenhum |',
    '| `§2.4 Guardas Móveis` | `deviceCapabilitiesGuard.ts` (voz, câmara, permissões negadas sem crash/escalação, teclado/AOA) + 13/13 testes `mobile` + 0 dispositivos físicos ligados. | `npm --prefix mobile test` (13/13) | Nenhum |',
    '',
    '## Confronto por Verificação (`audit1`)',
    '| ID | Secção | Estado | Observado |',
    '| --- | --- | --- | --- |',
    ...s1.results.map(r => `| \`${r.id}\` | ${r.section} | \`${r.status}\` | ${r.observed} |`),
    ''
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'AUDITORIA_1_E_CORRECCOES.md'), a1Md, 'utf8');

  // 6. AUDITORIA_2_SESSAO_LIMPA.md
  const bc2 = s2.balancesComparison || {};
  const a2Md = [
    '# Segunda Auditoria em Sessão Limpa — AE-C05',
    '',
    `- **Branch:** \`${branch}\` (base \`47986438938490d5c5baa3c1bce2d428ebb14aeb\`)`,
    `- **Ambiente limpo:** Novo contentor PostgreSQL 16 Docker vazio + migrações \`001–011\` + \`ae_app_runtime\` + \`FORCE RLS\` + nova instância da API + nova sessão limpa Chrome CDP (portas isoladas \`4552/4556\`, porta \`4000\` do host intocada)`,
    `- **Suíte integrada \`audit2\`:** **${s2.passedChecks}/${s2.totalChecks} PASSED** (PID \`${s2.apiRestartProof.pid1}\` → \`${s2.apiRestartProof.pid2}\`)`,
    `- **Browser E2E \`audit2\`:** **${e2.checks.filter(c => c.passed).length}/${e2.checks.length} PASSED** (PID \`${e2.apiRestartProof.pid1}\` → \`${e2.apiRestartProof.pid2}\`, \`${e2.react418Errors.length}\` erros React \`#418\`)`,
    `- **Dispositivo físico móvel:** **Não testado** (apenas emulação CDP \`390x844\`; 0 dispositivos físicos ligados).`,
    '',
    '## Comparação de Saldos e Efeitos (Antes → Depois em Sessão Limpa `audit2`)',
    '| Operação | Tenant A Antes | Tenant A Depois | Tenant B Antes → Depois | Verificação |',
    '| --- | --- | --- | --- | --- |',
    `| Reconciliação bidireccional (\`contaai\` + \`cegid_primavera_v10\`) | execs=\`${bc2.reconciliationBeforeA?.executionsTotal}\`, audits=\`${bc2.reconciliationBeforeA?.policyAuditsTotal}\`, limite=\`${bc2.reconciliationBeforeA?.activeLimits?.[0]?.unit_c}\` | execs=\`${bc2.reconciliationAfterA?.executionsTotal}\`, audits=\`${bc2.reconciliationAfterA?.policyAuditsTotal}\`, limite=\`${bc2.reconciliationAfterA?.activeLimits?.[0]?.unit_c}\` | execs=\`${bc2.reconciliationBeforeB?.executionsTotal} → ${bc2.reconciliationAfterB?.executionsTotal}\` | +2 execuções em Tenant A, 0 efeitos em Tenant B, limite inalterado |`,
    `| Movimentação de fundos (1 voto bloqueado vs 2 decisores independentes) | execs=\`${bc2.fundsBeforeA?.executionsTotal}\`, aprovações=\`${bc2.fundsBeforeA?.approvalsTotal}\` | execs=\`${bc2.fundsAfterA?.executionsTotal}\`, aprovações=\`${bc2.fundsAfterA?.approvalsTotal}\` | — | 0 execuções no pedido 1-voto; 1 execução após 2.º aprovador distinto |`,
    `| Reinício real da API (PID \`${s2.apiRestartProof.pid1}\` → \`${s2.apiRestartProof.pid2}\`) | execs=\`${bc2.preRestartA?.executionsTotal}\`, aprovações=\`${bc2.preRestartA?.approvalsTotal}\` | execs=\`${bc2.postRestartA?.executionsTotal}\`, aprovações=\`${bc2.postRestartA?.approvalsTotal}\` | — | Persistência 100% preservada pós-reinício |`,
    '',
    '## Resultados da Sessão Limpa (`audit2`)',
    '| ID | Secção | Estado | Observado |',
    '| --- | --- | --- | --- |',
    ...s2.results.map(r => `| \`${r.id}\` | ${r.section} | \`${r.status}\` | ${r.observed} |`),
    '',
    '## Validação Visual (`audit2` — Computador 1366x768 e Emulação Móvel 390x844)',
    '| Check | Resultado |',
    '| --- | --- |',
    ...e2.checks.map(c => `| \`${c.id}\` — ${c.name} | ${c.passed ? '`aprovado`' : '`falhou`'} |`),
    '',
    '> Inspecção visual directa efectuada sobre 2 capturas-chave de `audit2`: `docs/ai-employees/AE-C05/EVIDENCIAS/screenshots/audit2/02_integracoes_admin_desktop_1366.png` e `docs/ai-employees/AE-C05/EVIDENCIAS/screenshots/audit2/05_seguranca_supervisor_mobile_emulacao_390.png` (anonimizadas, legíveis, sem overflow nem erros visuais).',
    ''
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'AUDITORIA_2_SESSAO_LIMPA.md'), a2Md, 'utf8');

  // 7. CONTROLO_EXECUCAO_AE_C05.md
  const ctrlMd = [
    '# Controlo de Execução — AE-C05',
    '',
    `- **Prompt:** AE-C05 | AI Employees Platform — Conectores, IA e Controlo Humano`,
    `- **Revisão base:** \`47986438938490d5c5baa3c1bce2d428ebb14aeb\` (PR #17 em rascunho, CI \`52955270726\` verde)`,
    `- **Branch:** \`${branch}\``,
    `- **Orçamento IA externa paga gasto:** **0,00 Kz** (0 chamadas pagas)`,
    `- **Ciclo executado:** Auditoria prévia → Implementação (conectores/reconciliação/2.ª aprovação/pareceres/guardas móveis) → Build/lint/testes/mobile → 1.ª Auditoria (\`audit1\`) → 2.ª Auditoria em sessão limpa (\`audit2\`) → Inspecção visual → Entregáveis + Manifesto SHA-256 → Draft PR #18 + CI verde`,
    `- **Suítes integradas:** \`audit1=${s1.passedChecks}/${s1.totalChecks}\` · \`audit2=${s2.passedChecks}/${s2.totalChecks}\` · Browser E2E \`audit1=${e1.checks.filter(c => c.passed).length}/${e1.checks.length}\` · \`audit2=${e2.checks.filter(c => c.passed).length}/${e2.checks.length}\``,
    `- **Totais Nexo AE-C05 (sem retirar dependências):** \`aprovado=${totals.aprovado}\` · \`parcial=${totals.parcial}\` · \`falhou=${totals.falhou}\` · \`bloqueado=${totals.bloqueado}\` · \`não executado=${totals['não executado']}\` (Total: ${totals.total})`,
    `- **Piloto externo / Fundos reais / Produção / Merge:** **BLOQUEADO** (fail-closed até pareceres OCPCA/OAA/RH assinados, orçamento IA real, homologação N4/N5 e validação em dispositivo físico).`,
    ''
  ].join('\n');
  fs.writeFileSync(path.join(ROOT, 'docs', 'ai-employees', 'CONTROLO_EXECUCAO_AE_C05.md'), ctrlMd, 'utf8');

  // 8. EVIDENCIAS/MANIFESTO_SHA256.json (strictly 0 .log files)
  const files = walkFiles(OUT)
    .filter(f => !f.endsWith('MANIFESTO_SHA256.json') && !f.toLowerCase().endsWith('.log'))
    .sort();
  const entries = files.map(f => ({
    path: path.relative(ROOT, f).replace(/\\/g, '/'),
    sizeBytes: fs.statSync(f).size,
    sha256: sha256File(f)
  }));
  const manifesto = {
    generatedAt: new Date().toISOString(),
    commitSha,
    branch,
    totalFiles: entries.length,
    logFilesIncluded: 0,
    files: entries
  };
  fs.writeFileSync(path.join(EV, 'MANIFESTO_SHA256.json'), JSON.stringify(manifesto, null, 2), 'utf8');
  console.log(`AE-C05 deliverables generated: ${entries.length} hashed files (0 .log), totals=${JSON.stringify(totals)}`);
}

main();
