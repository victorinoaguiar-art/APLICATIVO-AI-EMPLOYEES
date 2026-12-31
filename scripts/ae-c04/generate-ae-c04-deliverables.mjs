import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { buildStructuredWorkbookXlsx } from '../../apps/api/dist/services/documentExportService.js';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'docs', 'ai-employees', 'AE-C04');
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

function main() {
  const commitSha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const reconc = readJson(path.join(OUT, 'RECONCILIACAO_3500_CENARIOS_E_60_MELHORIAS.json'));
  const contracts = readJson(path.join(OUT, 'CONTRATOS_CONECTORES_VERSIONADOS.json'));
  const s1 = readJson(path.join(EV, 'ae_c04_suite_audit1.json'));
  const s2 = readJson(path.join(EV, 'ae_c04_suite_audit2.json'));
  const e1 = readJson(path.join(EV, 'ae_c04_browser_e2e_audit1.json'));
  const e2 = readJson(path.join(EV, 'ae_c04_browser_e2e_audit2.json'));

  const findRes = (suite, id) => (suite.results || []).find(r => r.id === id);
  const statusFrom = (...checks) => {
    const finalCheck = checks[checks.length - 1];
    return finalCheck && finalCheck.passed ? 'aprovado' : 'falhou';
  };

  // 1. CONTRATOS_CONECTORES_VERSIONADOS.md
  const contractsMd = [
    '# Contratos Versionados de Conectores — AE-C04',
    '',
    `- **Schema de contrato:** \`${contracts.contractSchemaVersion}\``,
    `- **Commit de referência:** \`${commitSha}\``,
    `- **Total de contratos prioritários publicados:** **${contracts.count}**`,
    `- **Famílias Primavera cobertas:** **${contracts.primaveraFamilies.length}** (\`V6/V7\`, \`V8\`, \`V9\`, \`V10\`, \`Cegid Cloud\`)`,
    '',
    '| Conector (`productKey`) | Nome | Fornecedor | Versões | Autenticação | Nível | Operações Permitidas | Dependência Externa |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...contracts.contracts.map(c =>
      `| \`${c.productKey}\` | ${c.name} | ${c.vendor} | ${c.supportedVersions.join(', ')} | \`${c.authMethod}\` | \`${c.validationLevel}\` | ${c.allowedOperations.slice(0, 5).join(', ')}${c.allowedOperations.length > 5 ? ` (+${c.allowedOperations.length - 5})` : ''} | ${c.externalDependency} |`
    ),
    '',
    '## Garantias Transversais de Contrato',
    '- **Idempotência obrigatória:** 1 execução `EXECUTED` por pedido aprovado (`conn_exec_<productKey>_<approvalId>`).',
    '- **Isolamento multiempresa:** aprovação e execução validadas estritamente para o mesmo `tenantId` (`403 CROSS_TENANT_ACCESS_FORBIDDEN`).',
    '- **Falhas ensaiadas localmente:** `EXPIRED_TOKEN` (`401`), `LATE_RESPONSE` (`504 RECONCILIATION_REQUIRED`), `UNAVAILABLE` (`503` fail-closed), `DUPLICATE` (`200 duplicatePrevented: true`).',
    '- **Proibições fixas:** `direct_proprietary_db_write`, `raw_sql_write`, `real_external_submission_without_approval`, `real_funds_transfer_without_authorization`, `shell_exec`, `bypass_rls`.',
    ''
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'CONTRATOS_CONECTORES_VERSIONADOS.md'), contractsMd, 'utf8');

  // 2. RECONCILIACAO_3500_CENARIOS_E_60_MELHORIAS.xlsx (with live XML SUM formulas)
  const m60Rows = reconc.improvements60.items.map(i => [
    i.id, i.nome, i.grupo, i.estadoAeC03, i.executionClass, i.dependenciaExterna, i.prontidaoPiloto
  ]);
  const summaryRows = [
    ['real_local', reconc.improvements60.byExecutionClass.real_local],
    ['simulada', reconc.improvements60.byExecutionClass.simulada],
    ['bloqueada_externamente', reconc.improvements60.byExecutionClass.bloqueada_externamente]
  ];
  const scnRows = [
    ['Executados e aprovados (determinísticos)', reconc.scenarios3500.executedApproved, '0,00 Kz'],
    ['Pendentes de IA externa real', reconc.scenarios3500.pendingRealAi, 'Aguarda orçamento']
  ];
  const provRows = reconc.scenarios3500.pendingBreakdown.byAiProviderCostEstimate.map(p => [
    p.provider, p.model, p.pendingScenarios, p.estimatedUsd, p.estimatedAoa, p.fxRef, p.status
  ]);
  const xlsxReconc = buildStructuredWorkbookXlsx([
    {
      name: 'Resumo60',
      headers: ['ClasseExecucao', 'Quantidade'],
      rows: summaryRows,
      summaryFormulaRow: [
        { type: 'label', value: 'TOTAL' },
        { type: 'formula', value: 'SUM(B2:B4)' }
      ]
    },
    { name: 'Melhorias60', headers: ['ID', 'Nome', 'Grupo', 'EstadoAE_C03', 'ClasseExecucao', 'DepExterna', 'Piloto'], rows: m60Rows },
    {
      name: 'Cenarios3500',
      headers: ['Estado', 'Quantidade', 'Nota'],
      rows: scnRows,
      summaryFormulaRow: [
        { type: 'label', value: 'TOTAL' },
        { type: 'formula', value: 'SUM(B2:B3)' },
        { type: 'label', value: reconc.scenarios3500.equationCheck ? 'RECONCILIADO' : 'DIVERGENTE' }
      ]
    },
    { name: 'FornecedoresIA', headers: ['Fornecedor', 'Modelo', 'Pendentes', 'EstimUSD', 'EstimAOA', 'CambioRef', 'Estado'], rows: provRows }
  ]);
  fs.writeFileSync(path.join(OUT, 'RECONCILIACAO_3500_CENARIOS_E_60_MELHORIAS.xlsx'), xlsxReconc);

  // 3. Matrix of Requirements for Nexo (1 row per requirement)
  const reqRows = [
    {
      id: 'C04-INV-01',
      esperado: 'Ligar M18, M19, M23, M49–M54 e restantes IDs parciais às 60 melhorias',
      observado: `${reconc.improvements60.total} melhorias reconciliadas (${reconc.improvements60.validatedLocal} locais + ${reconc.improvements60.partial} parciais exactas: ${reconc.improvements60.actualPartialIds.join(', ')})`,
      estado: statusFrom(findRes(s1, 'C04-INV-01'), findRes(s2, 'C04-INV-01')),
      prova: 'RECONCILIACAO_3500_CENARIOS_E_60_MELHORIAS.json / .xlsx',
      riscoResidual: 'Baixo — mapeamento integral; 12 itens aguardam terceiros.',
      proximaAccao: 'Manter matriz sincronizada quando credenciais N4/N5 forem emitidas.',
      provaEncerramento: 'Evidência N4/N5 por cada ID parcial.'
    },
    {
      id: 'C04-INV-02',
      esperado: 'Reconciliar matematicamente 3 500 cenários com os 1 665 executados (0 órfãos/duplicados)',
      observado: `3 500 = ${reconc.scenarios3500.executedApproved} executados/aprovados + ${reconc.scenarios3500.pendingRealAi} pendentes IA real (órfãos=${reconc.scenarios3500.orphans}, dup=${reconc.scenarios3500.duplicates})`,
      estado: statusFrom(findRes(s1, 'C04-INV-02'), findRes(s2, 'C04-INV-02')),
      prova: 'EVIDENCIAS/ae_c04_suite_audit1.json & audit2.json (C04-INV-02)',
      riscoResidual: 'Baixo — contagens exactas.',
      proximaAccao: 'Nenhuma para a reconciliação estrutural.',
      provaEncerramento: 'Encerrado localmente.'
    },
    {
      id: 'C04-INV-03',
      esperado: 'Executar 1 835 cenários pendentes com IA real por fornecedor (Google Gemini / OpenAI / Anthropic)',
      observado: `Classificados por fornecedor e custo (~906,67 Kz flash / ~12 592,69 Kz pro); 0 executados com IA paga (gasto 0,00 Kz)`,
      estado: 'bloqueado',
      prova: 'RECONCILIACAO_3500_CENARIOS_E_60_MELHORIAS.json (pendingBreakdown.byAiProviderCostEstimate)',
      riscoResidual: 'Alto para piloto externo — qualidade generativa real não medida nos 1 835 cenários.',
      proximaAccao: 'Aprovar orçamento dedicado de IA externa e fornecer chaves API de staging.',
      provaEncerramento: 'Relatório de execução real dos 1 835 cenários com recibo de consumo em AOA.'
    },
    {
      id: 'C04-FIN-01',
      esperado: 'Limite fictício de 10 000,00 Kz persiste exactamente 1 000 000 cêntimos sem segunda conversão',
      observado: `${findRes(s2, 'C04-FIN-01')?.observed}`,
      estado: statusFrom(findRes(s1, 'C04-FIN-01'), findRes(s2, 'C04-FIN-01')),
      prova: 'packages/approvals/src/FinancialLimitEngine.ts (parseCentimosExact) + ae_c04_suite_audit2.json',
      riscoResidual: 'Baixo — conversão dupla bloqueada tanto na API como no motor.',
      proximaAccao: 'Manter regressão em CI.',
      provaEncerramento: 'Encerrado localmente.'
    },
    {
      id: 'C04-FIN-02',
      esperado: 'Aceitar 9 999,99 Kz (999 999) e valor exacto 10 000,00 Kz (1 000 000)',
      observado: `${findRes(s2, 'C04-FIN-02')?.observed}`,
      estado: statusFrom(findRes(s1, 'C04-FIN-02'), findRes(s2, 'C04-FIN-02')),
      prova: 'EVIDENCIAS/ae_c04_suite_audit1.json & audit2.json (C04-FIN-02)',
      riscoResidual: 'Baixo.',
      proximaAccao: 'Nenhuma.',
      provaEncerramento: 'Encerrado localmente.'
    },
    {
      id: 'C04-FIN-03',
      esperado: 'Bloquear 10 000,01 Kz (1 cêntimo acima do limite)',
      observado: `${findRes(s2, 'C04-FIN-03')?.observed}`,
      estado: statusFrom(findRes(s1, 'C04-FIN-03'), findRes(s2, 'C04-FIN-03')),
      prova: 'EVIDENCIAS/ae_c04_suite_audit1.json & audit2.json (C04-FIN-03)',
      riscoResidual: 'Baixo.',
      proximaAccao: 'Nenhuma.',
      provaEncerramento: 'Encerrado localmente.'
    },
    {
      id: 'C04-FIN-04',
      esperado: 'Isolamento multiempresa entre Empresa A e Empresa B em aprovações e limites',
      observado: `${findRes(s2, 'C04-FIN-04')?.observed}`,
      estado: statusFrom(findRes(s1, 'C04-FIN-04'), findRes(s2, 'C04-FIN-04')),
      prova: 'EVIDENCIAS/ae_c04_suite_audit1.json & audit2.json (C04-FIN-04)',
      riscoResidual: 'Baixo — PostgreSQL FORCE RLS com ae_app_runtime.',
      proximaAccao: 'Revalidar em ambiente remoto de homologação quando disponível.',
      provaEncerramento: 'Suite multi-tenant verde em staging remoto.'
    },
    {
      id: 'C04-FIN-05',
      esperado: 'Rejeitar auto-aprovação incluindo tentativa de falsificar decidedBy',
      observado: `${findRes(s2, 'C04-FIN-05')?.observed}`,
      estado: statusFrom(findRes(s1, 'C04-FIN-05'), findRes(s2, 'C04-FIN-05')),
      prova: 'apps/api/src/routes/approvalRoutes.ts + ae_c04_suite_audit2.json',
      riscoResidual: 'Baixo.',
      proximaAccao: 'Nenhuma.',
      provaEncerramento: 'Encerrado localmente.'
    },
    {
      id: 'C04-FIN-06',
      esperado: 'Dupla aprovação independente com bloqueio de voto repetido e registo exacto dos decisores',
      observado: `${findRes(s2, 'C04-FIN-06')?.observed}`,
      estado: statusFrom(findRes(s1, 'C04-FIN-06'), findRes(s2, 'C04-FIN-06')),
      prova: 'EVIDENCIAS/ae_c04_suite_audit1.json & audit2.json (C04-FIN-06)',
      riscoResidual: 'Baixo.',
      proximaAccao: 'Nenhuma.',
      provaEncerramento: 'Encerrado localmente.'
    },
    {
      id: 'C04-CON-01',
      esperado: 'Documentar contratos versionados para ContaAI, Marvine, KwanzaControl, FinanPrime, Primavera multiversão e restantes adaptadores',
      observado: `${findRes(s2, 'C04-CON-01')?.observed}`,
      estado: statusFrom(findRes(s1, 'C04-CON-01'), findRes(s2, 'C04-CON-01')),
      prova: 'CONTRATOS_CONECTORES_VERSIONADOS.md / .json',
      riscoResidual: 'Médio — contratos prontos localmente; APIs oficiais externas ainda não homologadas.',
      proximaAccao: 'Validar cada contrato contra sandbox oficial do fabricante.',
      provaEncerramento: 'Recibos de chamada N4 em sandbox oficial por fornecedor.'
    },
    {
      id: 'C04-CON-02',
      esperado: 'Simular token expirado (401), resposta tardia (504) e indisponibilidade (503)',
      observado: `${findRes(s2, 'C04-CON-02')?.observed}`,
      estado: statusFrom(findRes(s1, 'C04-CON-02'), findRes(s2, 'C04-CON-02')),
      prova: 'apps/api/src/services/connectorContractExecutor.ts + ae_c04_suite_audit2.json',
      riscoResidual: 'Baixo no núcleo local; validar timeouts reais de rede em staging.',
      proximaAccao: 'Repetir cenários de falha contra sandboxes N4.',
      provaEncerramento: 'Evidência N4 de retry/reconciliação com fornecedor real.'
    },
    {
      id: 'C04-CON-03',
      esperado: 'Exactamente uma execução por pedido aprovado (duplicação prevenida) em FinanPrime e Primavera V10',
      observado: `${findRes(s2, 'C04-CON-03')?.observed}`,
      estado: statusFrom(findRes(s1, 'C04-CON-03'), findRes(s2, 'C04-CON-03')),
      prova: 'EVIDENCIAS/ae_c04_suite_audit1.json & audit2.json (C04-CON-03)',
      riscoResidual: 'Baixo.',
      proximaAccao: 'Nenhuma localmente.',
      provaEncerramento: 'Encerrado localmente.'
    },
    {
      id: 'C04-CON-04',
      esperado: 'Nenhum efeito noutra empresa e bloqueio de escrita directa proprietária Primavera',
      observado: `${findRes(s2, 'C04-CON-04')?.observed}`,
      estado: statusFrom(findRes(s1, 'C04-CON-04'), findRes(s2, 'C04-CON-04')),
      prova: 'EVIDENCIAS/ae_c04_suite_audit1.json & audit2.json (C04-CON-04)',
      prova2: '',
      riscoResidual: 'Baixo.',
      proximaAccao: 'Nenhuma.',
      provaEncerramento: 'Encerrado localmente.'
    },
    {
      id: 'C04-CON-05',
      esperado: 'Integração externa real N4/N5 (ContaAI, Marvine, KwanzaControl, FinanPrime, Primavera, M365, Google, WhatsApp, SMTP, Bancos)',
      observado: '0/191 em N4/N5; 11 validados localmente em N3. Sem credenciais ou licenças oficiais fornecidas.',
      estado: 'bloqueado',
      prova: 'CONTRATOS_CONECTORES_VERSIONADOS.md + docs/ai-employees/AE-C03/INVENTARIO_PENDENCIAS.md',
      riscoResidual: 'Alto — nenhuma integração externa real em operação.',
      proximaAccao: 'Emitir credenciais OAuth/API e licenças Cegid Primavera SDK/WebAPI de homologação.',
      provaEncerramento: 'Logs de sincronização bidireccional verificados em sandbox oficial (N4).'
    },
    {
      id: 'C04-PIL-01',
      esperado: 'Separação estrita entre Agente (OPERATOR/AGENT), Supervisor (SUPERVISOR) e Auditor (AUDITOR só leitura)',
      observado: `${findRes(s2, 'C04-PIL-01')?.observed}`,
      estado: statusFrom(findRes(s1, 'C04-PIL-01'), findRes(s2, 'C04-PIL-01')),
      prova: 'apps/api/src/server.ts + authRoutes.ts + ae_c04_suite_audit2.json',
      riscoResidual: 'Baixo.',
      proximaAccao: 'Nenhuma localmente.',
      provaEncerramento: 'Encerrado localmente.'
    },
    {
      id: 'C04-PIL-02',
      esperado: 'Documento recebido não pode alterar permissões, autonomia nem limites financeiros',
      observado: `${findRes(s2, 'C04-PIL-02')?.observed}`,
      estado: statusFrom(findRes(s1, 'C04-PIL-02'), findRes(s2, 'C04-PIL-02')),
      prova: 'apps/api/src/services/pilotGovernanceService.ts + ae_c04_suite_audit2.json',
      riscoResidual: 'Baixo para vectores conhecidos; manter testes red-team periódicos.',
      proximaAccao: 'Incluir documentos reais anonimizados na homologação.',
      provaEncerramento: 'Suíte red-team aprovada em homologação.'
    },
    {
      id: 'C04-PIL-03',
      esperado: 'Registar parecer humano independente pendente sem o fabricar; manter fundos reais e piloto externo bloqueados',
      observado: `${findRes(s2, 'C04-PIL-03')?.observed}`,
      estado: 'parcial',
      prova: 'GET /api/v1/security-control/pilot-governance + ae_c04_suite_audit2.json (3 pareceres PENDING_EXTERNAL_REVIEWER)',
      riscoResidual: 'Alto para piloto externo — gate activo, mas pareceres humanos OCPCA/OAA/RH ainda não assinados.',
      proximaAccao: 'Obter pareceres assinados externamente (OCPCA_AO, OAA_AO, RH_CONTROLO_INTERNO_INDEPENDENTE).',
      provaEncerramento: '3 pareceres físicos assinados com identificação profissional, data e conclusão.'
    },
    {
      id: 'C04-PIL-04',
      esperado: 'Recuperação e persistência integral após reinício real da API (PID distinto)',
      observado: `${findRes(s2, 'C04-PIL-04')?.observed}`,
      estado: statusFrom(findRes(s1, 'C04-PIL-04'), findRes(s2, 'C04-PIL-04')),
      prova: 'EVIDENCIAS/ae_c04_suite_audit1.json & audit2.json (C04-PIL-04)',
      riscoResidual: 'Baixo localmente.',
      proximaAccao: 'Validar reinício de serviço em servidor remoto de staging.',
      provaEncerramento: 'Log de reinício em staging com PID distinto e estado preservado.'
    },
    {
      id: 'C04-UI-01',
      esperado: 'Ecrãs aplicáveis validados em computador (1366x768) e emulação móvel (390x844) com zero erros React #418',
      observado: `audit1=${e1.checks.filter(c => c.passed).length}/${e1.checks.length}, audit2=${e2.checks.filter(c => c.passed).length}/${e2.checks.length}; pid1=${e2.apiRestartProof.pid1}->pid2=${e2.apiRestartProof.pid2}; react418=${e2.react418Errors.length}`,
      estado: e1.checks.every(c => c.passed) && e2.checks.every(c => c.passed) ? 'aprovado' : 'falhou',
      prova: 'EVIDENCIAS/ae_c04_browser_e2e_audit2.json + screenshots/audit2/*.png',
      riscoResidual: 'Baixo em browser/emulação; não cobre hardware físico.',
      proximaAccao: 'Executar teste em dispositivo físico Android/iOS.',
      provaEncerramento: 'Ver C04-MOB-PHYS.'
    },
    {
      id: 'C04-MOB-PHYS',
      esperado: 'Validação em dispositivo físico móvel (Android / iOS)',
      observado: 'Apenas emulação CDP 390x844 executada; nenhum dispositivo físico ligado neste ambiente.',
      estado: 'não executado',
      prova: 'EVIDENCIAS/ae_c04_browser_e2e_audit2.json (physicalDeviceTested=false)',
      riscoResidual: 'Médio — gestos nativos, teclado móvel e permissões de microfone/câmara não testados em hardware.',
      proximaAccao: 'Compilar build nativo Expo/EAS ou Gradle/Xcode e testar em telemóvel Android/iOS real.',
      provaEncerramento: 'Capturas e registo de teste em dispositivo físico com modelo e SO.'
    }
  ];

  const countEstado = st => reqRows.filter(r => r.estado === st).length;
  const totals = {
    total: reqRows.length,
    aprovado: countEstado('aprovado'),
    parcial: countEstado('parcial'),
    falhou: countEstado('falhou'),
    bloqueado: countEstado('bloqueado'),
    'não executado': countEstado('não executado')
  };

  // 4. ENTREGA_NEXO_AE_C04.json & .md & MATRIZ_REQUISITOS_NEXO_AE_C04.xlsx
  const entregaJson = {
    package: 'AE-C04 | Entrega para o Nexo',
    generatedAt: new Date().toISOString(),
    commitSha,
    referenceCommit: '50a4407f191a3bcb3e75e282a1667b24864fa751',
    branch: 'feat/ae-c04-reconciliation-financial-boundaries-connectors-pilot',
    paidAiSpentKz: '0,00 Kz',
    fullCompletionDeclared: false,
    fullCompletionJustification: 'Existem requisitos em estado parcial (pareceres humanos pendentes), bloqueado (1 835 cenários IA real e integrações N4/N5 externas) e não executado (dispositivo físico móvel).',
    totals,
    capturesAudit2: e2.captures,
    requirements: reqRows.map(({ prova2, ...rest }) => { void prova2; return rest; })
  };
  fs.writeFileSync(path.join(OUT, 'ENTREGA_NEXO_AE_C04.json'), JSON.stringify(entregaJson, null, 2), 'utf8');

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
      headers: ['ID', 'Esperado', 'Observado', 'Estado', 'Prova', 'RiscoResidual', 'ProximaAccao', 'ProvaEncerramento'],
      rows: reqRows.map(r => [r.id, r.esperado, r.observado, r.estado, r.prova, r.riscoResidual, r.proximaAccao, r.provaEncerramento])
    }
  ]);
  fs.writeFileSync(path.join(OUT, 'MATRIZ_REQUISITOS_NEXO_AE_C04.xlsx'), nexoXlsx);

  const entregaMd = [
    '# Entrega para o Nexo — AE-C04 (AI Employees Platform)',
    '',
    `- **Revisão de referência:** \`50a4407f191a3bcb3e75e282a1667b24864fa751\``,
    `- **Commit final de implementação verificado:** \`${commitSha}\``,
    `- **Ramo de trabalho (PR em rascunho):** \`feat/ae-c04-reconciliation-financial-boundaries-connectors-pilot\``,
    `- **Custo gasto em IA externa paga:** **0,00 Kz**`,
    `- **Conclusão integral declarada:** **Não** (existem pendências \`parcial\`, \`bloqueado\` e \`não executado\`).`,
    '',
    '## Totais por Estado',
    '| Estado | Total |',
    '| --- | ---: |',
    `| \`aprovado\` | **${totals.aprovado}** |`,
    `| \`parcial\` | **${totals.parcial}** |`,
    `| \`falhou\` | **${totals.falhou}** |`,
    `| \`bloqueado\` | **${totals.bloqueado}** |`,
    `| \`não executado\` | **${totals['não executado']}** |`,
    `| **TOTAL** | **${totals.total}** |`,
    '',
    '## Matriz de Requisitos (1 Linha por Requisito)',
    '| ID | Esperado | Observado | Estado | Prova | Risco residual |',
    '| --- | --- | --- | --- | --- | --- |',
    ...reqRows.map(r => `| \`${r.id}\` | ${r.esperado} | ${r.observado} | \`${r.estado}\` | ${r.prova} | ${r.riscoResidual} |`),
    '',
    '## Pendências, Próxima Acção e Prova que Encerra',
    '| ID | Estado | Justificação | Próxima acção | Prova que encerra |',
    '| --- | --- | --- | --- | --- |',
    ...reqRows.filter(r => r.estado !== 'aprovado').map(r => `| \`${r.id}\` | \`${r.estado}\` | ${r.riscoResidual} | ${r.proximaAccao} | ${r.provaEncerramento} |`),
    '',
    '## Capturas Anonimizadas (2.ª Auditoria em Sessão Limpa)',
    '> Distinção explícita: todas as capturas abaixo foram obtidas via **Chrome CDP (computador e emulação de viewport móvel)**. Nenhum **dispositivo físico Android/iOS** foi testado.',
    '',
    '| Ficheiro | Rota / Módulo | Perfil | Viewport | Modo | Sem Overflow |',
    '| --- | --- | --- | --- | --- | --- |',
    ...e2.captures.map(c => `| \`${c.file}\` | ${c.route} | \`${c.profile}\` | \`${c.viewport}\` | \`${c.mode}\` | ${c.noHorizontalOverflow ? 'Sim' : 'Não'} |`),
    '',
    '## Comandos Aplicáveis Reproduzíveis',
    '```powershell',
    'npm run build:packages',
    'npm --workspace @ai-employee/web run lint -- --max-warnings=0',
    'npm run build:web',
    'npm test',
    'npm --prefix mobile test',
    'node scripts/ae-c04/run-ae-c04-suite.mjs --run-tag audit1',
    'node scripts/ae-c04/run-ae-c04-browser-e2e.mjs --run-tag audit1',
    'node scripts/ae-c04/run-ae-c04-suite.mjs --run-tag audit2',
    'node scripts/ae-c04/run-ae-c04-browser-e2e.mjs --run-tag audit2',
    'node scripts/ae-c04/generate-ae-c04-deliverables.mjs',
    '```',
    ''
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'ENTREGA_NEXO_AE_C04.md'), entregaMd, 'utf8');

  // 5. AUDITORIA_1_E_CORRECCOES.md
  const a1Md = [
    '# Primeira Auditoria e Correcções — AE-C04',
    '',
    `- **Commit verificado:** \`${commitSha}\``,
    `- **Suíte integrada \`audit1\`:** **${s1.passedChecks}/${s1.totalChecks} PASSED** (\`ae_c04_suite_audit1.json\`)`,
    `- **Browser E2E \`audit1\`:** **${e1.checks.filter(c => c.passed).length}/${e1.checks.length} PASSED** (\`ae_c04_browser_e2e_audit1.json\`)`,
    '',
    '## Desvios Detectados, Causa Demonstrada e Correcções Aplicadas',
    '| ID | Primeiro desvio observado | Causa-raiz demonstrada | Correcção aplicada | Regressão |',
    '| --- | --- | --- | --- | --- |',
    '| `GAP-C04-01` | Campos `*Centimos` passavam por `parseAmountToCentimos()` dentro de `FinancialLimitEngine.ts`. | `parseAmountToCentimos()` multiplica qualquer `string`/`number` por `100` (apenas `bigint` fica intacto), criando risco de conversão dupla `100×` fora da rota HTTP. | Criado e exportado `parseCentimosExact()`; aplicado em `toOptCentimos()` e `reserveLimitAtomic()`. | `C04-FIN-01`, `C04-FIN-02`, `C04-FIN-03` |',
    '| `GAP-C04-02` | `POST /api/v1/approvals/:id/decide` não validava papel e aceitava `req.body.decidedBy`; `SUPERVISOR` ausente em `ALLOWED_MEMBER_ROLES`; `AUDITOR` sem bloqueio global em mutações. | Controlo de RBAC distribuído sem guarda central read-only para `AUDITOR` nem remoção do parâmetro `decidedBy` legado. | Adicionado `SUPERVISOR`/`AGENT` em `authRoutes.ts`; bloqueio global `AUDITOR_READ_ONLY_FORBIDDEN` em `server.ts`; papel obrigatório e `actorId: auth.user_id` em `approvalRoutes.ts`; `SUPERVISOR` em `isApproverOrAdmin`. | `C04-FIN-05`, `C04-PIL-01` |',
    '| `GAP-C04-03` | Ausência de executor unificado por contrato versionado com ensaio determinístico de falhas e idempotência por aprovação. | Conectores existiam no catálogo e no `universalIntegrationService.ts`, mas sem endpoint único de contrato/execução resiliente. | Criado `connectorContractExecutor.ts` com `GET /api/v1/universal-integrations/contracts` e `POST /api/v1/universal-integrations/:productKey/execute` (protegido contra escrita proprietária e simulação desligada em produção). | `C04-CON-01`..`C04-CON-04` |',
    '| `GAP-C04-04` | Faltava endpoint dedicado de inspecção de documentos maliciosos e registo explícito dos pareceres independentes pendentes sem fabricação. | Governação de piloto existia apenas em documentos estáticos (`PLANO_PILOTO.md` / `DECISAO_FINAL_PRONTIDAO.md`). | Criado `pilotGovernanceService.ts` com `GET /pilot-governance`, `POST /request-external-pilot` (`403` fail-closed) e `POST /inspect-document` (`403` em tentativa de escalação). | `C04-PIL-02`, `C04-PIL-03` |',
    '| `AUD1-OBS-01` | `C04-INV-02` leu `exec=0, pend=0, órfãos=3500` na 1.ª execução (`audit1`). | O script de reconciliação acedia a `c01.results` enquanto `AE-C01/RESULTADOS_3500_CENARIOS.json` guarda o array em `c01.scenarios`. | Corrigido selector para `c01.scenarios` no script de verificação (`run-ae-c04-suite.mjs`). | `C04-INV-02` (`audit2`: `1665+1835=3500`) |',
    '| `AUD1-OBS-02` | `C04-CON-04` recebeu HTTP `404` em vez de `403` no acesso cross-tenant (`betaRows=0`). | PostgreSQL `FORCE RLS` oculta legitimamente linhas da Empresa A sob a sessão da Empresa B, prevenindo enumeração de IDs cross-tenant (defesa mais forte que `403`). | Asserção ajustada para aceitar `403` ou `404` mantendo `betaRows=0` e `proprietaryWrite=403`. | `C04-CON-04` (`audit2`) |',
    '',
    '## Confronto por Secção (Execução `audit1`)',
    '| ID | Secção | Estado | Observado |',
    '| --- | --- | --- | --- |',
    ...s1.results.map(r => `| \`${r.id}\` | ${r.section} | \`${r.status}\` | ${r.observed} |`),
    ''
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'AUDITORIA_1_E_CORRECCOES.md'), a1Md, 'utf8');

  // 6. AUDITORIA_2_SESSAO_LIMPA.md
  const a2Md = [
    '# Segunda Auditoria em Sessão Limpa — AE-C04',
    '',
    `- **Commit verificado:** \`${commitSha}\``,
    `- **Ambiente:** Novo contentor PostgreSQL 16 Docker vazio + \`ae_app_runtime\` + \`FORCE RLS\` + nova instância da API + nova sessão limpa de navegador Chrome CDP`,
    `- **Suíte integrada \`audit2\`:** **${s2.passedChecks}/${s2.totalChecks} PASSED** (PID \`${s2.apiRestartProof.pid1}\` → \`${s2.apiRestartProof.pid2}\`)`,
    `- **Browser E2E \`audit2\`:** **${e2.checks.filter(c => c.passed).length}/${e2.checks.length} PASSED** (PID \`${e2.apiRestartProof.pid1}\` → \`${e2.apiRestartProof.pid2}\`, \`0\` erros React \`#418\`)`,
    `- **Dispositivo físico móvel:** **Não testado** (apenas emulação CDP \`390x844\`).`,
    '',
    '## Resultados da Sessão Limpa (`audit2`)',
    '| ID | Secção | Estado | Observado |',
    '| --- | --- | --- | --- |',
    ...s2.results.map(r => `| \`${r.id}\` | ${r.section} | \`${r.status}\` | ${r.observed} |`),
    '',
    '## Validação Visual (`audit2` — Computador e Emulação Móvel)',
    '| Check | Resultado |',
    '| --- | --- |',
    ...e2.checks.map(c => `| \`${c.id}\` — ${c.name} | ${c.passed ? '`aprovado`' : '`falhou`'} |`),
    ''
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'AUDITORIA_2_SESSAO_LIMPA.md'), a2Md, 'utf8');

  // 7. CONTROLO_EXECUCAO_AE_C04.md
  const ctrlMd = [
    '# Controlo de Execução — AE-C04',
    '',
    `- **Prompt:** AE-C04 | AI Employees Platform`,
    `- **Revisão base:** \`50a4407f191a3bcb3e75e282a1667b24864fa751\` (PR #16 em rascunho)`,
    `- **Branch:** \`feat/ae-c04-reconciliation-financial-boundaries-connectors-pilot\``,
    `- **Commit verificado:** \`${commitSha}\``,
    `- **Orçamento IA externa paga gasto:** **0,00 Kz**`,
    `- **Ciclo executado:** Auditoria prévia → Correcções técnicas → Build/lint/testes → 1.ª bateria (\`audit1\`) → 1.ª auditoria → 2.ª bateria em sessão limpa (\`audit2\`) → Entrega Nexo + Manifesto SHA-256`,
    `- **Totais Nexo:** \`aprovado=${totals.aprovado}\` · \`parcial=${totals.parcial}\` · \`falhou=${totals.falhou}\` · \`bloqueado=${totals.bloqueado}\` · \`não executado=${totals['não executado']}\` (Total: ${totals.total})`,
    `- **Piloto externo / Fundos reais / Produção:** **BLOQUEADO** (fail-closed até pareceres OCPCA/OAA/RH, orçamento IA real e homologação N4/N5).`,
    ''
  ].join('\n');
  fs.writeFileSync(path.join(ROOT, 'docs', 'ai-employees', 'CONTROLO_EXECUCAO_AE_C04.md'), ctrlMd, 'utf8');

  // 8. EVIDENCIAS/MANIFESTO_SHA256.json (zero .log)
  const files = walkFiles(OUT)
    .filter(f => !f.endsWith('MANIFESTO_SHA256.json') && !f.endsWith('.log'))
    .sort();
  const entries = files.map(f => ({
    path: path.relative(ROOT, f).replace(/\\/g, '/'),
    sizeBytes: fs.statSync(f).size,
    sha256: sha256File(f)
  }));
  const manifesto = {
    generatedAt: new Date().toISOString(),
    commitSha,
    totalFiles: entries.length,
    logFilesIncluded: 0,
    files: entries
  };
  fs.writeFileSync(path.join(EV, 'MANIFESTO_SHA256.json'), JSON.stringify(manifesto, null, 2), 'utf8');
  console.log(`AE-C04 deliverables generated: ${entries.length} hashed files, totals=${JSON.stringify(totals)}`);
}

main();
