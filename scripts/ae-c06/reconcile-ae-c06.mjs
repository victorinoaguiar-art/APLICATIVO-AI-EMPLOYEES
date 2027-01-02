import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { buildStructuredWorkbookXlsx } from '../../apps/api/dist/services/documentExportService.js';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'docs', 'ai-employees', 'AE-C06');
fs.mkdirSync(OUT, { recursive: true });

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function classifyConnectorForScenario(s) {
  const dept = String(s.department || '').toLowerCase();
  const text = `${s.roleKey || ''} ${s.department || ''} ${s.category || ''} ${s.obtainedSummary || ''}`.toLowerCase();
  if (/contaai|closing|accounting|contabil|balanc|pgc/.test(text)) return 'contaai';
  if (/primavera|erp|invoice|compra|venda|stock|invent/.test(text)) return 'cegid_primavera_v10';
  if (/tax|fiscal|iva|irt|agt|inss|compliance|marvine/.test(text)) return 'marvine_fiscal';
  if (/kwanzacontrol|treasury|tesouraria|budget|or[cç]ament/.test(text)) return 'kwanzacontrol_erp';
  if (/bank|banco|pagamento|payment|emis|multicaixa|collect|cobran/.test(text)) return 'angola_banking_payments';
  if (/whatsapp|customer|atendiment|support/.test(text)) return 'whatsapp_business';
  if (/email|mail|correspond|letter|comunica/.test(text)) return 'smtp_generic';
  if (/docs|report|word|excel|outlook|office|teams/.test(text) || dept.includes('executive')) return 'm365_graph';
  if (/calendar|drive|sheets|slides|marketing|growth/.test(text)) return 'google_workspace';
  return 'INTERNAL_NO_EXTERNAL_CONNECTOR';
}

function classifyAuthGate(connectorKey, humanReview) {
  const gates = ['ORCAMENTO_IA_EXTERNA'];
  if (connectorKey !== 'INTERNAL_NO_EXTERNAL_CONNECTOR') gates.push('CREDENCIAL_CONECTOR_N4');
  if (humanReview) gates.push('PARECER_OCPCA_OAA_RH');
  return gates.join(' + ');
}

function main() {
  const c05Delivery = readJson(path.join(ROOT, 'docs', 'ai-employees', 'AE-C05', 'ENTREGA_NEXO_AE_C05.json'));
  const c05Rec = readJson(path.join(ROOT, 'docs', 'ai-employees', 'AE-C05', 'RECONCILIACAO_1835_CENARIOS_AE_C05.json'));
  const c01 = readJson(path.join(ROOT, 'docs', 'ai-employees', 'AE-C01', 'RESULTADOS_3500_CENARIOS.json'));
  const c05Contracts = readJson(path.join(ROOT, 'docs', 'ai-employees', 'AE-C05', 'CONTRATOS_BIDIRECCIONAIS_AE_C05.json'));
  const rev = readJson(path.join(ROOT, 'docs', 'ai-employees', 'AE-01.3', 'CENARIOS_3500_REVISTOS.json'));

  const allScenarios = Array.isArray(c01.scenarios) ? c01.scenarios : [];
  const pending = allScenarios.filter(s => s.status !== 'APROVADO');
  const executed = allScenarios.filter(s => s.status === 'APROVADO');
  const revIds = new Set((rev.scenarios || []).map(x => x.scenarioId));
  const c01Ids = new Set(allScenarios.map(x => x.scenarioId));
  const duplicates = allScenarios.length - c01Ids.size;
  let orphans = 0;
  for (const id of revIds) if (!c01Ids.has(id)) orphans++;

  // Classify 1 835 pending scenarios by connector, cost (Gemini Flash / Pro), and authorization gate
  const flashUnitAoa = 906.67 / 1835;
  const proUnitAoa = 12592.69 / 1835;
  const byConnector = new Map();
  const byAuthGate = new Map();

  for (const s of pending) {
    const conn = classifyConnectorForScenario(s);
    const needsHuman = /tax|fiscal|legal|jurid|accounting|contabil|closing|hr|rh|payroll|audit/.test(
      `${s.department || ''} ${s.roleKey || ''}`.toLowerCase()
    );
    const authGate = classifyAuthGate(conn, needsHuman);
    byAuthGate.set(authGate, (byAuthGate.get(authGate) || 0) + 1);

    const prev = byConnector.get(conn) || {
      connectorKey: conn,
      pendingScenarios: 0,
      estFlashAoa: 0,
      estProAoa: 0,
      needsCredentialN4: conn !== 'INTERNAL_NO_EXTERNAL_CONNECTOR',
      needsHumanReviewCount: 0,
      paidAiSpentKz: '0,00 Kz',
      authorizationStatus: 'BLOQUEADO_SEM_ORCAMENTO_OU_CREDENCIAL'
    };
    prev.pendingScenarios += 1;
    prev.estFlashAoa = Number((prev.estFlashAoa + flashUnitAoa).toFixed(2));
    prev.estProAoa = Number((prev.estProAoa + proUnitAoa).toFixed(2));
    if (needsHuman) prev.needsHumanReviewCount += 1;
    byConnector.set(conn, prev);
  }

  const connectorBreakdown = Array.from(byConnector.values()).sort((a, b) => b.pendingScenarios - a.pendingScenarios);
  const authGateBreakdown = Array.from(byAuthGate.entries())
    .map(([gate, count]) => ({ authorizationGate: gate, pendingScenarios: count }))
    .sort((a, b) => b.pendingScenarios - a.pendingScenarios);

  // Residual risk table for all 23 priority contracts + INTERNAL_NO_EXTERNAL_CONNECTOR
  const residualRiskByConnector = (c05Contracts.contracts || []).map(c => {
    const match = byConnector.get(c.productKey);
    const isCriticalFinancial = ['contaai', 'marvine_fiscal', 'kwanzacontrol_erp', 'cegid_primavera_v10', 'angola_banking_payments', 'emis', 'multicaixa_express'].includes(c.productKey);
    return {
      productKey: c.productKey,
      name: c.name,
      validationLevel: c.validationLevel,
      contractVersion: c.contractVersion,
      pendingScenariosLinked: match?.pendingScenarios || 0,
      officialExternalStatus: 'BLOQUEADO_SEM_CREDENCIAS_N4_N5',
      residualRiskLevel: isCriticalFinancial ? 'ALTO' : 'MEDIO',
      residualRiskReason: `Contrato validado apenas localmente (${c.validationLevel}); sem credencial/sandbox oficial N4/N5 nem execução com IA real paga.`
    };
  });
  residualRiskByConnector.push({
    productKey: 'INTERNAL_NO_EXTERNAL_CONNECTOR',
    name: 'Motores Internos / Sem Conector Externo',
    validationLevel: 'N3',
    contractVersion: 'internal',
    pendingScenariosLinked: byConnector.get('INTERNAL_NO_EXTERNAL_CONNECTOR')?.pendingScenarios || 0,
    officialExternalStatus: 'NAO_APLICAVEL_INTERNO',
    residualRiskLevel: 'MEDIO',
    residualRiskReason: 'Aguarda apenas orçamento autorizado para execução dos cenários com IA real paga.'
  });

  const payload = {
    generatedAt: new Date().toISOString(),
    baseCommitSha: '423eeaa921bf29f2d8f594be4430e5566d2da7e2',
    devAgentQuotaNote: 'A quota do agente de desenvolvimento NÃO autoriza despesas com IA externa paga.',
    paidAiSpentKz: '0,00 Kz',
    aeC05Baseline15: {
      total: c05Delivery.totals.total,
      aprovado: c05Delivery.totals.aprovado,
      parcial: c05Delivery.totals.parcial,
      falhou: c05Delivery.totals.falhou,
      bloqueado: c05Delivery.totals.bloqueado,
      naoExecutado: c05Delivery.totals['não executado']
    },
    scenarios3500: {
      totalCatalog: allScenarios.length,
      executedApproved: executed.length,
      pendingRealAi: pending.length,
      duplicates,
      orphans,
      idsPreservedPct: 100,
      equationValid: executed.length + pending.length === 3500 && duplicates === 0 && orphans === 0,
      aeC05ReferencePending: c05Rec?.totals?.pendingRealAi ?? 1835
    },
    pending1835ByConnector: connectorBreakdown,
    pending1835ByAuthorization: authGateBreakdown,
    residualRiskByConnector
  };

  const jsonPath = path.join(OUT, 'RECONCILIACAO_CONECTORES_E_1835_AE_C06.json');
  fs.writeFileSync(jsonPath, JSON.stringify(payload, null, 2), 'utf8');

  const xlsxBuf = buildStructuredWorkbookXlsx([
    {
      name: 'BaselineAE_C05',
      headers: ['Estado', 'Quantidade'],
      rows: [
        ['aprovado', payload.aeC05Baseline15.aprovado],
        ['parcial', payload.aeC05Baseline15.parcial],
        ['falhou', payload.aeC05Baseline15.falhou],
        ['bloqueado', payload.aeC05Baseline15.bloqueado],
        ['não executado', payload.aeC05Baseline15.naoExecutado]
      ],
      summaryFormulaRow: [
        { type: 'label', value: 'TOTAL' },
        { type: 'formula', value: 'SUM(B2:B6)' }
      ]
    },
    {
      name: 'PendentesPorConector',
      headers: ['Conector', 'Pendentes', 'EstFlashAOA', 'EstProAOA', 'RequerN4', 'RequerHumana', 'EstadoAutorizacao'],
      rows: connectorBreakdown.map(r => [
        r.connectorKey, r.pendingScenarios, r.estFlashAoa, r.estProAoa, r.needsCredentialN4, r.needsHumanReviewCount, r.authorizationStatus
      ]),
      summaryFormulaRow: [
        { type: 'label', value: 'TOTAL' },
        { type: 'formula', value: 'SUM(B2:B' + (connectorBreakdown.length + 1) + ')' },
        { type: 'formula', value: 'SUM(C2:C' + (connectorBreakdown.length + 1) + ')' },
        { type: 'formula', value: 'SUM(D2:D' + (connectorBreakdown.length + 1) + ')' },
        { type: 'label', value: '' },
        { type: 'formula', value: 'SUM(F2:F' + (connectorBreakdown.length + 1) + ')' },
        { type: 'label', value: '0,00 Kz gastos' }
      ]
    },
    {
      name: 'PorAutorizacao',
      headers: ['AutorizacaoRequerida', 'Pendentes'],
      rows: authGateBreakdown.map(a => [a.authorizationGate, a.pendingScenarios]),
      summaryFormulaRow: [
        { type: 'label', value: 'TOTAL' },
        { type: 'formula', value: 'SUM(B2:B' + (authGateBreakdown.length + 1) + ')' }
      ]
    },
    {
      name: 'RiscoResidualConectores',
      headers: ['ProductKey', 'Nome', 'Nivel', 'VersaoContrato', 'Pendentes', 'EstadoExterno', 'RiscoResidual', 'Motivo'],
      rows: residualRiskByConnector.map(r => [
        r.productKey, r.name, r.validationLevel, r.contractVersion, r.pendingScenariosLinked, r.officialExternalStatus, r.residualRiskLevel, r.residualRiskReason
      ])
    }
  ]);
  const xlsxPath = path.join(OUT, 'RECONCILIACAO_CONECTORES_E_1835_AE_C06.xlsx');
  fs.writeFileSync(xlsxPath, xlsxBuf);

  const sha = crypto.createHash('sha256').update(fs.readFileSync(jsonPath)).digest('hex').slice(0, 16);
  console.log(JSON.stringify({
    ok: payload.scenarios3500.equationValid,
    executed: executed.length,
    pending: pending.length,
    duplicates,
    orphans,
    connectorsGrouped: connectorBreakdown.length,
    residualRiskRows: residualRiskByConnector.length,
    jsonShaPrefix: sha,
    commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()
  }, null, 2));
  if (!payload.scenarios3500.equationValid) process.exit(1);
}

main();
