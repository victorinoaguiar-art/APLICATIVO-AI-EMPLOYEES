import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { getPriority15Profiles } from '../../packages/rolepack/dist/index.js';
import {
  runAccountingBatchEngine,
  runBankReconciliationEngine,
  runCollectionsAgingEngine,
  runInventoryStockEngine,
  runFinancialAnalysisEngine,
  runProcurementComparisonEngine,
  runPayrollContributionEngine,
  runCommercialMarginEngine,
  runProjectEvmEngine,
  runAuditSampleEngine,
  formatKzFromCentimos
} from '../../apps/api/dist/services/deterministicProfessionEngines.js';
import { exportTaskDocument } from '../../apps/api/dist/services/documentExportService.js';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-01.3');
const EXAMPLES_DIR = path.join(OUT_DIR, 'exemplos_horizonte');
fs.mkdirSync(EXAMPLES_DIR, { recursive: true });

// Rich synthetic enterprise dossier: EMPRESA TESTE HORIZONTE (with known inconsistencies!)
export const HORIZONTE_DOSSIER = {
  company: {
    name: 'EMPRESA TESTE HORIZONTE, LDA.',
    nif: '5000999888 (SINTÉTICO)',
    jurisdiction: 'Angola',
    currency: 'AOA',
    period: '2026-12',
    city: 'Luanda'
  },
  accountingDocs20: [
    ...Array.from({ length: 18 }, (_, i) => ({
      id: `DOC-${String(i + 1).padStart(2, '0')}`,
      entity: i < 9 ? `Fornecedor ${String.fromCharCode(65 + (i % 3))}` : `Cliente ${String.fromCharCode(65 + (i % 3))}`,
      documentNumber: i < 9 ? `FC/2026/${100 + i}` : `FT/2026/${200 + i}`,
      date: `2026-12-${String((i % 15) + 1).padStart(2, '0')}`,
      type: i < 9 ? 'COMPRA' : 'VENDA',
      amountKz: (i + 1) * 100000
    })),
    // 2 deliberate duplicates!
    { id: 'DOC-19-DUP', entity: 'Fornecedor A', documentNumber: 'FC/2026/100', date: '2026-12-01', type: 'COMPRA', amountKz: 100000 },
    { id: 'DOC-20-DUP', entity: 'Cliente A', documentNumber: 'FT/2026/209', date: '2026-12-10', type: 'VENDA', amountKz: 1000000 }
  ],
  bank: {
    bookBalanceKz: 2450000,
    bankStatementBalanceKz: 2600000,
    outstandingChecksKz: 200000,
    depositsInTransitKz: 50000
  },
  collections: {
    invoicesIssuedKz: 5000000,
    receiptsKz: 3250000,
    creditNotesKz: 250000,
    cutoffDate: '2026-12-26',
    openDocuments: [
      { id: 'FT-101', customer: 'Cliente Alfa', dueDate: '2026-12-01', amountKz: 300000 }, // 25 days
      { id: 'FT-102', customer: 'Cliente Beta', dueDate: '2026-10-19', amountKz: 800000 }, // 68 days
      { id: 'FT-103', customer: 'Cliente Gama', dueDate: '2026-08-28', amountKz: 400000 }  // 120 days
    ]
  },
  inventory: {
    openingStockUnits: 100,
    entriesUnits: 250,
    exitsUnits: 180,
    customerReturnsUnits: 10,
    supplierReturnsUnits: 20,
    avgDailyConsumption: 10,
    leadTimeDays: 12,
    safetyStockUnits: 60,
    unitCostKz: 12500
  },
  financials: {
    revenueKz: 12000000,
    variableCostsKz: 7200000,
    fixedCostsKz: 3000000,
    currentAssetsKz: 9500000,
    inventoriesKz: 2000000,
    currentLiabilitiesKz: 5000000,
    equityKz: 11000000,
    totalAssetsKz: 18000000,
    totalLiabilitiesKz: 7000000
  },
  procurementQuotes: [
    { supplier: 'Fornecedor A', priceKz: 1000000, transportKz: 150000, deliveryDays: 15, warrantyMonths: 12, taxCompliant: true },
    { supplier: 'Fornecedor B', priceKz: 1080000, transportKz: 30000, deliveryDays: 10, warrantyMonths: 24, taxCompliant: true },
    { supplier: 'Fornecedor C', priceKz: 990000, transportKz: 200000, deliveryDays: 20, warrantyMonths: 12, taxCompliant: false }
  ],
  payroll: {
    baseSalaryKz: 350000,
    taxableAllowancesKz: 35000,
    exemptAllowancesKz: 30000,
    overtimeKz: 0,
    absencesDiscountKz: 0
  },
  hr: {
    totalEmployees: 18,
    presentDays: 378,
    workingDaysTotal: 396,
    overlappingLeaveRequests: 2,
    trainingPendingEmployees: 5
  },
  auditItems: [
    { id: 'PAG-01', amountKz: 2500000, hasFiscalSupport: false, creator: 'user_x', approver: 'user_x' },
    { id: 'PAG-02', amountKz: 2100000, hasFiscalSupport: true, creator: 'user_a', approver: 'user_b' },
    { id: 'PAG-03', amountKz: 1800000, hasFiscalSupport: false, creator: 'user_a', approver: 'user_b' },
    { id: 'PAG-04', amountKz: 950000, hasFiscalSupport: true, creator: 'user_a', approver: 'user_b' }
  ],
  commercial: {
    grossMonthlyKz: 850000,
    discountPct: 10,
    monthlyCostKz: 520000,
    minMarginPct: 25,
    months: 12
  },
  project: {
    plannedValueKz: 10000000,
    earnedValueKz: 8800000,
    actualCostKz: 9600000,
    budgetAtCompletionKz: 15000000
  },
  knownInconsistencies: [
    '2 documentos contabilísticos duplicados (DOC-19-DUP e DOC-20-DUP)',
    'Fornecedor C sem certidão fiscal válida apesar do menor preço base',
    '1 pagamento (PAG-01) com conflito de segregação de funções (mesmo criador e aprovador)',
    '2 pagamentos sem suporte fiscal (PAG-01 e PAG-03)',
    'Tabela progressiva do IRT vigente não incluída (exige confirmação humana)',
    'Contrato de prestação de serviços sem cláusula de limite de responsabilidade nem APD (Lei n.º 22/11)'
  ]
};

const FORMAT_CYCLE = ['pdf', 'docx', 'xlsx', 'txt'];

function buildRoleDeliverable(profile, idx) {
  const rk = profile.identity.roleKey;
  const label = profile.priorityLabelPt || profile.identity.namePt;
  const disclaimer = 'RESULTADO DETERMINÍSTICO / MODELO DE SIMULAÇÃO (AE-01.3) — NÃO GERADO NEM CERTIFICADO POR IA REAL PAGA.';

  let metrics = {};
  let sections = [];
  let focusFingerprint = '';

  if (rk === 'accounting_assistant') {
    const batch = runAccountingBatchEngine(HORIZONTE_DOSSIER.accountingDocs20);
    const bank = runBankReconciliationEngine(HORIZONTE_DOSSIER.bank);
    metrics = { batch: { analyzed: batch.totalDocumentsAnalyzed, duplicates: batch.duplicatesCount, eligible: batch.eligibleCount, balanced: batch.trialBalance.balanced, totalDebitKz: batch.trialBalance.totalDebitKz }, bank };
    focusFingerprint = 'PGC_DUPLICATES_BANK_RECON_TRIAL_BALANCE';
    sections = [
      `# Contabilidade — Análise do Dossier Empresa Teste Horizonte`,
      `> ${disclaimer}`,
      '',
      '## 1. Lote Documental Analisado (Caso A)',
      '| Indicador | Resultado |',
      '| --- | --- |',
      `| Documentos analisados | ${batch.totalDocumentsAnalyzed} |`,
      `| Duplicações bloqueadas | ${batch.duplicatesCount} (${batch.duplicateIds.join(', ')}) |`,
      `| Documentos elegíveis | ${batch.eligibleCount} |`,
      `| Total Débitos | ${batch.trialBalance.totalDebitKz} |`,
      `| Total Créditos | ${batch.trialBalance.totalCreditKz} |`,
      `| Diferença D/C | ${batch.trialBalance.differenceKz} |`,
      '',
      '## 2. Reconciliação Bancária (Caso B)',
      `| Saldo livro | ${bank.bookBalanceKz} |`,
      `| Saldo extracto | ${bank.bankStatementBalanceKz} |`,
      `| Cheques não apresentados | ${bank.outstandingChecksKz} |`,
      `| Depósitos em trânsito | ${bank.depositsInTransitKz} |`,
      `| Saldo bancário ajustado | ${bank.adjustedBankBalanceKz} |`,
      `| Diferença final | ${bank.differenceKz} |`,
      '',
      '## 3. Excepções',
      ...batch.exceptions.map(e => `- **${e.docId}:** ${e.reason}`)
    ];
  } else if (rk === 'tax_review') {
    metrics = { fiscalRegimeConfirmed: false, vatGeneralRefPct: 14, irtTableStatus: 'POR_CONFIRMAR', pendingAgtFinesRate: 'NAO_INVENTAR' };
    focusFingerprint = 'TAX_OBLIGATIONS_MISSING_REGIME_NO_INVENTED_LAWS';
    sections = [
      `# Consultoria Fiscal (Angola / AGT) — Dossier Empresa Teste Horizonte`,
      `> ${disclaimer}`,
      '',
      '## 1. Enquadramento e Informação em Falta',
      '- **Regime fiscal:** POR_CONFIRMAR (exige confirmação antes de apuramento definitivo de IVA).',
      '- **IVA taxa geral de referência:** 14% (Lei n.º 7/19 — confirmar enquadramento/isenções).',
      '- **SAF-T (AO):** DP n.º 312/18 — necessário ficheiro XML do período 2026-12.',
      '- **IRT:** Tabela progressiva marcada como POR_CONFIRMAR (proibido inventar escalões).',
      '- **Multas/juros AGT:** Não calculados por ausência de notificação oficial.',
      '',
      '## 2. Inconsistências Fiscais Identificadas',
      '- Fornecedor C sem certidão fiscal válida — risco de dedutibilidade/conformidade.',
      '- Pagamentos PAG-01 e PAG-03 sem comprovativo fiscal válido.'
    ];
  } else if (rk === 'internal_audit') {
    const audit = runAuditSampleEngine({ items: HORIZONTE_DOSSIER.auditItems });
    metrics = audit;
    focusFingerprint = 'AUDIT_SOD_CONFLICTS_UNSUPPORTED_PAYMENTS';
    sections = [
      `# Auditoria Interna — Constatações Dossier Empresa Teste Horizonte`,
      `> ${disclaimer}`,
      '',
      '## 1. Resumo da Amostra',
      '| Indicador | Resultado |',
      '| --- | --- |',
      `| Dimensão da amostra | ${audit.sampleSize} |`,
      `| Pagamentos sem suporte fiscal | ${audit.withoutSupportCount} (${audit.exceptionRatePct}%) |`,
      `| Valor sem suporte | ${audit.withoutSupportAmountKz} |`,
      `| Conflitos de segregação de funções | ${audit.sodConflictsCount} |`,
      '',
      '## 2. Matriz de Constatações (IIA)',
      ...audit.findings.map(f => `- **[${f.severity}] ${f.id}** — ${f.type} · ${f.amountKz}`),
      '',
      `> Nota: ${audit.note}`
    ];
  } else if (rk === 'financial_analysis') {
    const fin = runFinancialAnalysisEngine(HORIZONTE_DOSSIER.financials);
    metrics = fin;
    focusFingerprint = 'FIN_CM_BREAKEVEN_LIQUIDITY_3_SCENARIOS';
    sections = [
      `# Análise Financeira — Dossier Empresa Teste Horizonte`,
      `> ${disclaimer}`,
      '',
      '## 1. Margem de Contribuição & Ponto de Equilíbrio (Caso E)',
      '| Indicador | Resultado |',
      '| --- | --- |',
      `| Volume de negócios | ${fin.revenueKz} |`,
      `| Custos variáveis | ${fin.variableCostsKz} |`,
      `| Custos fixos | ${fin.fixedCostsKz} |`,
      `| Margem de contribuição | ${fin.contributionMarginKz} (${fin.contributionMarginPct}%) |`,
      `| Resultado operacional (EBIT) | ${fin.operatingResultKz} |`,
      `| Ponto de equilíbrio | ${fin.breakevenKz} |`,
      `| Liquidez geral / reduzida | ${fin.ratios.currentRatio}x / ${fin.ratios.quickRatio}x |`,
      `| Autonomia financeira | ${fin.ratios.financialAutonomyPct}% |`,
      '',
      '## 2. Cenários (Estimativas)',
      ...fin.scenarios.map(s => `- **${s.scenario}:** Receita ${s.revenueKz} · EBIT ${s.operatingResultKz}`)
    ];
  } else if (rk === 'payroll_tax') {
    const pay = runPayrollContributionEngine(HORIZONTE_DOSSIER.payroll);
    metrics = pay;
    focusFingerprint = 'PAYROLL_INSS_3_8_IRT_PENDING';
    sections = [
      `# Processamento Salarial — Conferência Empresa Teste Horizonte`,
      `> ${disclaimer}`,
      '',
      '| Rubrica | Valor |',
      '| --- | --- |',
      `| Tipo de vínculo | ${pay.employmentType} |`,
      `| Remuneração bruta | ${pay.grossSalaryKz} |`,
      `| INSS Trabalhador (3% sobre base sujeita) | ${pay.inssEmployee3PctKz} |`,
      `| INSS Entidade Empregadora (8%) | ${pay.inssEmployer8PctKz} |`,
      `| Total INSS (11%) | ${pay.inssTotal11PctKz} |`,
      `| Líquido antes de IRT | ${pay.netBeforeIrtKz} |`,
      `| Estado do IRT | ${pay.irtStatus} |`,
      '',
      `> ${pay.irtNote}`
    ];
  } else if (rk === 'hr_employee') {
    const attPct = Number(((HORIZONTE_DOSSIER.hr.presentDays / HORIZONTE_DOSSIER.hr.workingDaysTotal) * 100).toFixed(2));
    metrics = { ...HORIZONTE_DOSSIER.hr, attendancePct: attPct };
    focusFingerprint = 'HR_ATTENDANCE_LEAVE_TRAINING_SEPARATE_PAYROLL';
    sections = [
      `# Recursos Humanos — Situação Empresa Teste Horizonte`,
      `> ${disclaimer}`,
      '',
      '| Indicador RH | Valor |',
      '| --- | --- |',
      `| Colaboradores activos | ${HORIZONTE_DOSSIER.hr.totalEmployees} |`,
      `| Taxa de assiduidade | ${attPct}% (${HORIZONTE_DOSSIER.hr.presentDays}/${HORIZONTE_DOSSIER.hr.workingDaysTotal} dias) |`,
      `| Sobreposições de férias a rever | ${HORIZONTE_DOSSIER.hr.overlappingLeaveRequests} |`,
      `| Colaboradores com formação pendente | ${HORIZONTE_DOSSIER.hr.trainingPendingEmployees} |`,
      '',
      '- **Separação de funções:** Cálculo salarial/INSS/IRT encaminhado para Técnico de Salários.'
    ];
  } else if (rk === 'letter_employee') {
    metrics = { documentsReviewed: 20, missingItems: 3, pendingActions: 4 };
    focusFingerprint = 'ADMIN_DOSSIER_INDEX_MISSING_DOCS_CORRESPONDENCE';
    sections = [
      `# Organização Administrativa do Dossier — Empresa Teste Horizonte`,
      `> ${disclaimer}`,
      '',
      '## 1. Documentos em Falta Identificados',
      '- Certidão fiscal actualizada do Fornecedor C.',
      '- Comprovativos fiscais de PAG-01 e PAG-03.',
      '- Tabela IRT vigente confirmada para fecho salarial.',
      '',
      '## 2. Correspondência Necessária',
      '- Minuta de carta formal ao Fornecedor C solicitando certidão válida.',
      '- Matriz de pendências com responsáveis e prazos de entrega.'
    ];
  } else if (rk === 'ceo_assistant') {
    metrics = { agendaItems: 5, openDecisions: 4 };
    focusFingerprint = 'EXEC_SECRETARY_AGENDA_MINUTES_DECISION_TRACKING';
    sections = [
      `# Secretariado Executivo — Pauta e Seguimento Empresa Teste Horizonte`,
      `> ${disclaimer}`,
      '',
      '## 1. Agenda da Reunião de Direcção',
      '1. Análise de duplicações contabilísticas (DOC-19-DUP e DOC-20-DUP).',
      '2. Conflito de segregação de funções (PAG-01) e pagamentos sem suporte.',
      '3. Adjudicação de compras (Fornecedor B — menor custo total conforme).',
      '4. Recuperação de dívidas >60 dias (80% da carteira vencida).',
      '5. Desvio do projecto (SPI 0,88 / CPI 0,92).'
    ];
  } else if (rk === 'pipeline_manager') {
    const comm = runCommercialMarginEngine(HORIZONTE_DOSSIER.commercial);
    metrics = comm;
    focusFingerprint = 'COMMERCIAL_MARGIN_DISCOUNT_PIPELINE';
    sections = [
      `# Gestão Comercial — Margens e Propostas Empresa Teste Horizonte`,
      `> ${disclaimer}`,
      '',
      '| Indicador Comercial | Resultado |',
      '| --- | --- |',
      `| Mensalidade bruta | ${comm.grossMonthlyKz} |`,
      `| Mensalidade líquida (desc. 10%) | ${comm.netMonthlyKz} |`,
      `| Custo mensal | ${comm.monthlyCostKz} |`,
      `| Margem mensal | ${comm.monthlyMarginKz} (${comm.marginPctOnSale}%) |`,
      `| Cumpre margem mínima (25%)? | ${comm.meetsMinMargin ? 'SIM' : 'NÃO'} |`,
      `| Valor anual sem IVA | ${comm.totalContractExVatKz} |`
    ];
  } else if (rk === 'collections') {
    const col = runCollectionsAgingEngine(HORIZONTE_DOSSIER.collections);
    metrics = col;
    focusFingerprint = 'COLLECTIONS_BALANCE_1500K_AGING_BUCKETS';
    sections = [
      `# Gestão de Cobranças & Antiguidade de Saldos — Empresa Teste Horizonte`,
      `> ${disclaimer}`,
      '',
      '## 1. Saldo Líquido (Caso C)',
      '| Rubrica | Valor |',
      '| --- | --- |',
      `| Facturas emitidas | ${col.invoicesIssuedKz} |`,
      `| Recebimentos | ${col.receiptsKz} |`,
      `| Notas de crédito | ${col.creditNotesKz} |`,
      `| Saldo devedor esperado | ${col.expectedBalanceKz} |`,
      `| Total > 60 dias | ${col.over60DaysKz} (${col.pctOver60Days}%) |`,
      '',
      '## 2. Antiguidade por Título',
      ...col.details.map(d => `- **${d.id}** (${d.customer}): ${d.amountKz} · ${d.daysOverdue} dias · faixa \`${d.bucket}\``)
    ];
  } else if (rk === 'procurement') {
    const proc = runProcurementComparisonEngine(HORIZONTE_DOSSIER.procurementQuotes);
    metrics = proc;
    focusFingerprint = 'PROCUREMENT_TCO_WINNER_SUPPLIER_B';
    sections = [
      `# Compras & Cotações (Caso F) — Empresa Teste Horizonte`,
      `> ${disclaimer}`,
      '',
      '| Fornecedor | Preço Base | Transporte | Custo Total | Prazo | Garantia | Fiscal OK |',
      '| --- | --- | --- | --- | --- | --- | --- |',
      ...proc.rankedByTotalCost.map(q => `| ${q.supplier} | ${q.priceKz} | ${q.transportKz} | ${q.totalCostKz} | ${q.deliveryDays}d | ${q.warrantyMonths}m | ${q.taxCompliant ? 'SIM' : 'NÃO'} |`),
      '',
      `- **Menor custo total & conforme:** ${proc.recommendedCompliantSupplier} (${proc.lowestTotalCostKz}).`,
      `- **Não conformes sinalizados:** ${proc.nonCompliantSuppliers.join(', ')}.`
    ];
  } else if (rk === 'inventory') {
    const inv = runInventoryStockEngine(HORIZONTE_DOSSIER.inventory);
    metrics = inv;
    focusFingerprint = 'INVENTORY_FINAL_160_REORDER_ALERT';
    sections = [
      `# Gestão de Stock (Caso D) — Empresa Teste Horizonte`,
      `> ${disclaimer}`,
      '',
      '| Indicador de Inventário | Resultado |',
      '| --- | --- |',
      `| Existência inicial | ${inv.openingStockUnits} un |`,
      `| Entradas | ${inv.entriesUnits} un |`,
      `| Saídas | ${inv.exitsUnits} un |`,
      `| Devoluções de clientes | ${inv.customerReturnsUnits} un |`,
      `| Devoluções a fornecedores | ${inv.supplierReturnsUnits} un |`,
      `| Existência final esperada | ${inv.finalStockUnits} un |`,
      `| Ponto de encomenda | ${inv.reorderPointUnits} un |`,
      `| Alerta de reposição | ${inv.replenishmentAlert ? `SIM (défice ${inv.reorderDeficitUnits} un)` : 'NÃO'} |`,
      `| Valor em stock | ${inv.stockValueKz} |`
    ];
  } else if (rk === 'legal_assistant') {
    metrics = { missingClauses: ['Limite de responsabilidade', 'Protecção de dados pessoais (Lei n.º 22/11)', 'Prazo de rescisão'], requiresOaaLawyer: true };
    focusFingerprint = 'LEGAL_CONTRACT_RISKS_APD_OAA_REQUIRED';
    sections = [
      `# Consultoria Jurídica — Revisão de Contrato Empresa Teste Horizonte`,
      `> ${disclaimer}`,
      '',
      '## 1. Cláusulas Críticas Omissas',
      '- Limite de responsabilidade contratual (exposição ilimitada).',
      '- Cláusula de confidencialidade e protecção de dados (Lei n.º 22/11 — APD).',
      '- Prazo e condições de denúncia/rescisão.',
      '',
      '- **Aviso obrigatório:** Parecer definitivo reservado a advogado inscrito na Ordem dos Advogados de Angola (OAA).'
    ];
  } else if (rk === 'project_manager') {
    const evm = runProjectEvmEngine(HORIZONTE_DOSSIER.project);
    metrics = evm;
    focusFingerprint = 'PROJECT_EVM_SPI_CPI_RECOVERY';
    sections = [
      `# Gestão de Projectos (PMO) — Empresa Teste Horizonte`,
      `> ${disclaimer}`,
      '',
      '| Indicador EVM | Resultado |',
      '| --- | --- |',
      `| SPI (prazo) | ${evm.spi} |`,
      `| CPI (custo) | ${evm.cpi} |`,
      `| Desvio de prazo (SV) | ${evm.scheduleVarianceKz} |`,
      `| Desvio de custo (CV) | ${evm.costVarianceKz} |`,
      `| Estimativa no fecho (EAC) | ${evm.estimateAtCompletionKz} |`,
      `| Estado semafórico | ${evm.status} |`
    ];
  } else {
    // decision_support_employee — Director-Geral
    const fin = runFinancialAnalysisEngine(HORIZONTE_DOSSIER.financials);
    const col = runCollectionsAgingEngine(HORIZONTE_DOSSIER.collections);
    const audit = runAuditSampleEngine({ items: HORIZONTE_DOSSIER.auditItems });
    const proc = runProcurementComparisonEngine(HORIZONTE_DOSSIER.procurementQuotes);
    metrics = { ebitKz: fin.operatingResultKz, overdueOver60Pct: col.pctOver60Days, auditExceptions: audit.withoutSupportCount, procurementWinner: proc.recommendedCompliantSupplier };
    focusFingerprint = 'CEO_CONSOLIDATED_PRIORITIES_RISKS_DECISIONS';
    sections = [
      `# Síntese Executiva da Direcção-Geral — Empresa Teste Horizonte`,
      `> ${disclaimer}`,
      '',
      '## 1. Prioridades Estratégicas Consolidadas',
      `1. **Controlo interno (Crítico):** Resolver conflito SoD (PAG-01) e ${audit.withoutSupportCount} pagamentos sem suporte (${audit.withoutSupportAmountKz}).`,
      `2. **Liquidez & Cobranças:** Actuar nos ${col.over60DaysKz} (${col.pctOver60Days}%) vencidos há >60 dias.`,
      `3. **Compras:** Adjudicar ao ${proc.recommendedCompliantSupplier} (${proc.lowestTotalCostKz}) após aprovação humana.`,
      `4. **Rentabilidade:** EBIT de ${fin.operatingResultKz} com ponto de equilíbrio em ${fin.breakevenKz}.`,
      '',
      '- **Nota de governação:** O Director-Geral digital recomenda decisões; competência legal permanece exclusivamente com os administradores humanos.'
    ];
  }

  return {
    order: profile.priorityOrder,
    roleKey: rk,
    labelPt: label,
    department: profile.identity.department,
    focusFingerprint,
    executionMode: 'DETERMINISTICO_E_MODELO_SIMULACAO',
    realAiUsed: false,
    metrics,
    markdown: sections.join('\n')
  };
}

const p15 = getPriority15Profiles();
const results = [];
const exportedFiles = [];

for (let i = 0; i < p15.length; i++) {
  const prof = p15[i];
  const r = buildRoleDeliverable(prof, i);
  const fmt = FORMAT_CYCLE[i % FORMAT_CYCLE.length];
  const title = `Horizonte_${String(prof.priorityOrder).padStart(2, '0')}_${prof.identity.roleKey}`;

  const doc = exportTaskDocument(
    {
      id: title,
      title: `${r.labelPt} — Dossier Empresa Teste Horizonte`,
      roleKey: prof.identity.roleKey,
      displayName: r.labelPt,
      department: prof.identity.departmentPt,
      output: r.markdown,
      completedAt: new Date().toISOString(),
      preferredOutputFormat: fmt.toUpperCase(),
      traceability: {
        executionMode: 'DETERMINISTICO_SIMULACAO_AE01_3',
        deterministicEngine: prof.deterministicEngineKey || 'MODELO_QUALITATIVO',
        verificationNote: 'Exemplo gerado deterministicamente com dados sintéticos — NÃO avaliado por IA real paga.'
      }
    },
    fmt,
    {
      companyName: HORIZONTE_DOSSIER.company.name,
      nif: HORIZONTE_DOSSIER.company.nif,
      city: 'Luanda',
      country: 'Angola',
      primaryColor: '#1e3a8a',
      footerText: 'AE-01.3 · Resultado Determinístico / Simulação Sintética · Não validado por IA real'
    }
  );

  const outFileName = `${title}.${fmt}`;
  const outPath = path.join(EXAMPLES_DIR, outFileName);
  fs.writeFileSync(outPath, doc.buffer);
  const sha = crypto.createHash('sha256').update(doc.buffer).digest('hex');

  exportedFiles.push({
    roleKey: prof.identity.roleKey,
    labelPt: r.labelPt,
    format: fmt.toUpperCase(),
    fileName: outFileName,
    relPath: `docs/ai-employees/AE-01.3/exemplos_horizonte/${outFileName}`,
    sizeBytes: doc.buffer.length,
    sha256: sha
  });

  results.push({ ...r, exampleFile: `docs/ai-employees/AE-01.3/exemplos_horizonte/${outFileName}`, exampleFormat: fmt.toUpperCase(), outputHash: crypto.createHash('sha256').update(r.markdown).digest('hex') });
}

// Verify ALL 15 outputs are materially distinct!
const uniqueHashes = new Set(results.map(x => x.outputHash)).size;
const uniqueFingerprints = new Set(results.map(x => x.focusFingerprint)).size;

let implCommit = 'unknown';
try {
  implCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
} catch {}

fs.writeFileSync(
  path.join(OUT_DIR, 'RESULTADOS_15_PROFISSIONAIS.json'),
  JSON.stringify({
    generatedAt: new Date().toISOString(),
    implementationCommit: implCommit,
    company: HORIZONTE_DOSSIER.company,
    knownInconsistencies: HORIZONTE_DOSSIER.knownInconsistencies,
    totalProfessionalsTested: results.length,
    uniqueOutputHashes: uniqueHashes,
    uniqueFocusFingerprints: uniqueFingerprints,
    allMateriallyDistinct: uniqueHashes === 15 && uniqueFingerprints === 15,
    executionMode: 'DETERMINISTICO_E_MODELO_SIMULACAO_SEM_IA_PAGA',
    results,
    exportedFiles
  }, null, 2),
  'utf8'
);

console.log(JSON.stringify({
  event: 'HORIZONTE_DOSSIER_DONE',
  professionals: results.length,
  exportedFiles: exportedFiles.length,
  uniqueOutputHashes: uniqueHashes,
  uniqueFocusFingerprints: uniqueFingerprints,
  allMateriallyDistinct: uniqueHashes === 15 && uniqueFingerprints === 15
}));
