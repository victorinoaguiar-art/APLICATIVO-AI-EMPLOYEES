/**
 * Controlled Deterministic Runtime Dispatcher (AE-01.3.1 §21)
 *
 * Used ONLY in non-production test/evaluation environments when
 * TEST_DETERMINISTIC_LLM === 'true'. Routes real POST /api/v1/employees/:roleKey/execute
 * requests through:
 *   1. Information intake validation (flags AGUARDA_INFORMACAO / CONTRADITORIO honestly)
 *   2. Real deterministic domain engine using ONLY provided dossier inputs (zero hardcoded answers!)
 *   3. Professional PT-PT markdown output + structured metrics JSON
 *
 * Always tags provider='RUNTIME_INTEGRADO_DETERMINISTICO', realAiUsed=false.
 */

import {
  runAccountingBatchEngine,
  runBankReconciliationEngine,
  runCollectionsAgingEngine,
  runInventoryStockEngine,
  runFinancialAnalysisEngine,
  runProcurementComparisonEngine,
  runPayrollBatchEngine,
  runTaxReviewEngine,
  runHrBatchEngine,
  runAdminCorrespondenceEngine,
  runExecutiveSecretaryEngine,
  runCommercialMarginEngine,
  runProjectEvmEngine,
  runAuditSampleEngine,
  runLegalContractReviewEngine,
  runGeneralDirectorConsolidationEngine
} from './deterministicProfessionEngines.js';
import { evaluateTaskInformationIntake } from './informationIntakeEngine.js';
import { verifyExecutionClaims } from './executionClaimGuard.js';

export interface DeterministicDispatchResult {
  provider: 'RUNTIME_INTEGRADO_DETERMINISTICO';
  modelUsed: string;
  realAiUsed: false;
  output: string;
  metrics: Record<string, unknown>;
  intakeStatus: string;
  tokensEstimated: number;
  estimatedCostUsd: number;
  latencyMs: number;
  webSearchUsed: false;
  webSearchFallbackReason: undefined;
  groundingSources: [];
}

function tryExtractDossierJson(
  instruction: string,
  structuredData: unknown,
  documentsText: string[]
): Record<string, unknown> | null {
  if (structuredData && typeof structuredData === 'object' && !Array.isArray(structuredData)) {
    return structuredData as Record<string, unknown>;
  }
  for (const txt of documentsText) {
    const trimmed = String(txt || '').trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      const match = trimmed.match(/```json\s*([\s\S]*?)```/i);
      if (match) {
        try {
          const parsed = JSON.parse(match[1]);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed as Record<string, unknown>;
          }
        } catch {}
      }
    }
  }
  const inlineMatch = instruction.match(/```json\s*([\s\S]*?)```/i);
  if (inlineMatch) {
    try {
      const parsed = JSON.parse(inlineMatch[1]);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {}
  }
  return null;
}

export function dispatchDeterministicRuntimeTask(params: {
  roleKey: string;
  displayName: string;
  instruction: string;
  correlationId: string;
  historyMessagesUsed: number;
  structuredData?: unknown;
  documentsText?: string[];
  companyName?: string;
}): DeterministicDispatchResult {
  const start = Date.now();
  const { roleKey, displayName, instruction, correlationId, historyMessagesUsed } = params;
  const dossier = tryExtractDossierJson(instruction, params.structuredData, params.documentsText || []);
  const company = (dossier?.company as Record<string, unknown> | undefined) || {};
  const companyLabel = String(company.name || params.companyName || 'Empresa Activa');
  const periodLabel = String(company.period || 'Por confirmar');

  const disclaimer =
    '*(Execução determinística integrada em ambiente de testes — não utiliza IA externa paga nem certificação humana L5.)*';

  // Run real intake check first
  const intake = evaluateTaskInformationIntake({
    roleKey,
    instruction,
    structuredData: dossier || undefined,
    companyConfig: companyLabel ? { name: companyLabel, currency: 'AOA' } : undefined
  });

  // If caller explicitly asks for complete deliverable with missing/contradictory info, answer honestly!
  if (intake.status === 'CONTRADITORIO') {
    const contraRaw = [
      `# Análise Bloqueada por Contradição — ${displayName}`,
      disclaimer,
      '',
      `- **Empresa:** ${companyLabel}`,
      `- **Estado de Recolha:** \`CONTRADITORIO\``,
      `- **Correlação:** \`${correlationId}\``,
      '',
      '## Contradições Detectadas',
      ...intake.contradictoryFields.map(c => `- ${c}`),
      '',
      'Nenhuma conclusão definitiva foi fabricada até esclarecimento humano.'
    ].join('\n');
    const contraGuard = verifyExecutionClaims({
      output: contraRaw,
      executionProvenance: 'DETERMINISTIC_ENGINE',
      verifiedReceipts: []
    });
    return {
      provider: 'RUNTIME_INTEGRADO_DETERMINISTICO',
      modelUsed: 'ae0131-deterministic-dispatcher-v1',
      realAiUsed: false,
      intakeStatus: intake.status,
      metrics: {
        intakeStatus: intake.status,
        contradictoryFields: intake.contradictoryFields,
        blocked: true,
        executionProvenance: contraGuard.executionProvenance,
        blockedFalseClaims: contraGuard.blockedFalseClaims
      },
      output: contraGuard.safeOutput,
      tokensEstimated: 90,
      estimatedCostUsd: 0,
      latencyMs: Math.max(1, Date.now() - start),
      webSearchUsed: false,
      webSearchFallbackReason: undefined,
      groundingSources: []
    };
  }

  let metrics: Record<string, unknown> = { intakeStatus: intake.status, roleKey };
  let bodyLines: string[] = [];

  // AE-C01 §4: Domain-engine dispatch routing for real multi-role runtime coverage (never hardcoded outputs!)
  const ROLE_ENGINE_FAMILY: Record<string, string> = {
    bank_reconciliation: 'accounting_assistant', closing: 'accounting_assistant', journal_preparation: 'accounting_assistant',
    accounts_receivable: 'collections', credit_control: 'collections',
    vat: 'tax_review', corporate_tax: 'tax_review',
    cash_flow: 'financial_analysis', budget: 'financial_analysis', cost_control: 'financial_analysis', management_reporting: 'financial_analysis',
    replenishment: 'inventory', stockout_prevention: 'inventory', stock_reconciliation: 'inventory',
    quote_comparison: 'procurement', rfq: 'procurement', supplier_evaluation: 'procurement',
    sales_forecast: 'pipeline_manager', quotation: 'pipeline_manager', customer_retention: 'pipeline_manager',
    segregation_of_duties: 'internal_audit', control_testing: 'internal_audit', transaction_testing: 'internal_audit',
    quantity_surveying: 'project_manager', construction_cost: 'project_manager', safety_inspection: 'project_manager',
    kpi_manager: 'decision_support_employee', business_planning_employee: 'decision_support_employee'
  };
  const effectiveRoleKey = ROLE_ENGINE_FAMILY[roleKey] || roleKey;

  if (dossier) {
    if (effectiveRoleKey === 'accounting_assistant' && Array.isArray(dossier.accountingDocs)) {
      const batch = runAccountingBatchEngine(
        dossier.accountingDocs as Parameters<typeof runAccountingBatchEngine>[0],
        {
          expectedPeriod: typeof company.period === 'string' ? company.period : undefined,
          validChartAccounts: Array.isArray(dossier.validChartAccounts) ? dossier.validChartAccounts.map(String) : undefined,
          hasOpeningBalances: Boolean(dossier.openingBalances)
        }
      );
      const bank = dossier.bank
        ? runBankReconciliationEngine(dossier.bank as Parameters<typeof runBankReconciliationEngine>[0])
        : null;
      metrics = {
        intakeStatus: intake.status,
        totalDocumentsAnalyzed: batch.totalDocumentsAnalyzed,
        duplicatesCount: batch.duplicatesCount,
        incompleteCount: batch.incompleteCount,
        outOfPeriodCount: batch.outOfPeriodCount,
        eligibleCount: batch.eligibleCount,
        trialBalanceBalanced: batch.trialBalance.balanced,
        totalDebitCentimos: batch.trialBalance.totalDebitCentimos,
        totalCreditCentimos: batch.trialBalance.totalCreditCentimos,
        differenceCentimos: batch.trialBalance.differenceCentimos,
        mapsReconciled: batch.mapsReconciled,
        bankReconciled: bank?.reconciled ?? null
      };
      bodyLines = [
        `| Métrica | Valor |`,
        `| --- | --- |`,
        `| Documentos analisados | ${batch.totalDocumentsAnalyzed} |`,
        `| Duplicações excluídas | ${batch.duplicatesCount} |`,
        `| Documentos incompletos | ${batch.incompleteCount} |`,
        `| Fora do período | ${batch.outOfPeriodCount} |`,
        `| Documentos elegíveis | ${batch.eligibleCount} |`,
        `| Débitos / Créditos | ${batch.trialBalance.totalDebitKz} / ${batch.trialBalance.totalCreditKz} |`,
        `| Diferença D/C | ${batch.trialBalance.differenceKz} |`,
        ...(bank ? [`| Saldo bancário ajustado | ${bank.adjustedBankBalanceKz} (dif. ${bank.differenceKz}) |`] : []),
        '',
        '## Elementos em Falta',
        ...(batch.missingElements.length ? batch.missingElements.map(m => `- ${m}`) : ['- Nenhum registado.'])
      ];
    } else if (effectiveRoleKey === 'tax_review' && dossier.tax) {
      const tax = runTaxReviewEngine(dossier.tax as Parameters<typeof runTaxReviewEngine>[0]);
      metrics = { intakeStatus: intake.status, ...tax };
      bodyLines = [
        `- **Regime fiscal:** ${tax.fiscalRegimeStatus}`,
        `- **SAF-T (AO):** ${tax.saftStatus}`,
        `- **Confirmações pendentes:** ${tax.pendingConfirmationsCount}`,
        `- **Riscos identificados:** ${tax.identifiedRisksCount}`,
        ...tax.pendingConfirmations.map(p => `  - Pendente: ${p}`),
        ...tax.identifiedRisks.map(r => `  - Risco: ${r}`)
      ];
    } else if (effectiveRoleKey === 'internal_audit' && Array.isArray(dossier.auditItems)) {
      const audit = runAuditSampleEngine({ items: dossier.auditItems as Parameters<typeof runAuditSampleEngine>[0]['items'] });
      metrics = { intakeStatus: intake.status, ...audit };
      bodyLines = [
        `- **Amostra analisada:** ${audit.sampleSize}`,
        `- **Sem suporte fiscal:** ${audit.withoutSupportCount} (${audit.exceptionRatePct}%) · ${audit.withoutSupportAmountKz}`,
        `- **Conflitos SoD:** ${audit.sodConflictsCount}`,
        ...audit.findings.map(f => `  - [${f.severity}] ${f.id}: ${f.type} (${f.amountKz})`)
      ];
    } else if (effectiveRoleKey === 'financial_analysis' && dossier.financials) {
      const fin = runFinancialAnalysisEngine(dossier.financials as Parameters<typeof runFinancialAnalysisEngine>[0]);
      metrics = {
        intakeStatus: intake.status,
        contributionMarginCentimos: fin.contributionMarginCentimos,
        contributionMarginKz: fin.contributionMarginKz,
        contributionMarginPct: fin.contributionMarginPct,
        operatingResultCentimos: fin.operatingResultCentimos,
        operatingResultKz: fin.operatingResultKz,
        operatingLoss: fin.operatingLoss,
        breakevenCentimos: fin.breakevenCentimos,
        breakevenKz: fin.breakevenKz,
        investmentRecommendation: fin.investmentRecommendation
      };
      bodyLines = [
        `| Indicador | Resultado |`,
        `| --- | --- |`,
        `| Volume de negócios | ${fin.revenueKz} |`,
        `| Custos variáveis | ${fin.variableCostsKz} |`,
        `| Custos fixos | ${fin.fixedCostsKz} |`,
        `| Margem de contribuição | ${fin.contributionMarginKz} (${fin.contributionMarginPct}%) |`,
        `| Resultado operacional | ${fin.operatingResultKz}${fin.operatingLoss ? ' **(PREJUÍZO OPERACIONAL)**' : ''} |`,
        `| Ponto de equilíbrio | ${fin.breakevenKz || 'N/A'} |`,
        '',
        `**Recomendação:** ${fin.investmentRecommendation}`
      ];
    } else if (effectiveRoleKey === 'payroll_tax' && dossier.payrollBatch) {
      const pay = runPayrollBatchEngine(dossier.payrollBatch as Parameters<typeof runPayrollBatchEngine>[0]);
      metrics = {
        intakeStatus: intake.status,
        workersCount: pay.workersCount,
        serviceProvidersCount: pay.serviceProvidersCount,
        totalGrossCentimos: pay.totalGrossCentimos,
        totalGrossKz: pay.totalGrossKz,
        totalInssEmployee3PctKz: pay.totalInssEmployee3PctKz,
        totalInssEmployer8PctKz: pay.totalInssEmployer8PctKz,
        totalNetBeforeIrtCentimos: pay.totalNetBeforeIrtCentimos,
        reconciled: pay.reconciled,
        irtStatus: pay.irtStatus
      };
      bodyLines = [
        `- **Trabalhadores LGT:** ${pay.workersCount} (admitidos: ${pay.admittedCount}, cessados: ${pay.terminatedCount})`,
        `- **Prestadores de serviços (separados):** ${pay.serviceProvidersCount} (${pay.serviceProvidersTotalKz})`,
        `- **Bruto total:** ${pay.totalGrossKz}`,
        `- **INSS 3% / 8%:** ${pay.totalInssEmployee3PctKz} / ${pay.totalInssEmployer8PctKz}`,
        `- **Reconciliação folha vs recibos:** dif. ${pay.sheetEqualsPayslipsDiffCentimos} cêntimos`,
        `- **Estado IRT:** \`${pay.irtStatus}\``
      ];
    } else if (effectiveRoleKey === 'hr_employee' && dossier.hr) {
      const hr = runHrBatchEngine(dossier.hr as Parameters<typeof runHrBatchEngine>[0]);
      metrics = { intakeStatus: intake.status, ...hr };
      bodyLines = [
        `- **Efectivo total:** ${hr.totalEmployees}`,
        `- **Assiduidade:** ${hr.attendancePct}%`,
        `- **Alertas:** ${hr.alerts.length ? hr.alerts.join(' · ') : 'Nenhum'}`
      ];
    } else if (effectiveRoleKey === 'letter_employee' && dossier.admin) {
      const adm = runAdminCorrespondenceEngine(dossier.admin as Parameters<typeof runAdminCorrespondenceEngine>[0]);
      metrics = { intakeStatus: intake.status, ...adm };
      bodyLines = [
        `- **Documentos revistos:** ${adm.documentsReviewed}`,
        `- **Inconsistências detectadas:** ${adm.issuesTotal}`,
        `- **Pendências administrativas:** ${adm.pendingActionsCount}`
      ];
    } else if (effectiveRoleKey === 'ceo_assistant' && dossier.executive) {
      const exec = runExecutiveSecretaryEngine(dossier.executive as Parameters<typeof runExecutiveSecretaryEngine>[0]);
      metrics = { intakeStatus: intake.status, ...exec };
      bodyLines = [
        `- **Pontos de agenda:** ${exec.agendaItemsCount} (${exec.highPriorityCount} alta prioridade)`,
        `- **Decisões em aberto:** ${exec.openDecisionsCount} (${exec.blockedDecisionsCount} bloqueadas)`
      ];
    } else if (effectiveRoleKey === 'pipeline_manager' && dossier.commercial) {
      const com = runCommercialMarginEngine(dossier.commercial as Parameters<typeof runCommercialMarginEngine>[0]);
      metrics = { intakeStatus: intake.status, ...com };
      bodyLines = [
        `- **Mensalidade líquida:** ${com.netMonthlyKz}`,
        `- **Margem sobre venda:** ${com.marginPctOnSale}% (aprovação desconto: ${com.requiresDiscountApproval ? 'SIM' : 'NÃO'})`,
        `- **Valor total contrato s/ IVA:** ${com.totalContractExVatKz}`
      ];
    } else if (effectiveRoleKey === 'collections' && dossier.collections) {
      const col = runCollectionsAgingEngine(dossier.collections as Parameters<typeof runCollectionsAgingEngine>[0]);
      metrics = {
        intakeStatus: intake.status,
        expectedBalanceCentimos: col.expectedBalanceCentimos,
        expectedBalanceKz: col.expectedBalanceKz,
        nonOverdueTotalKz: col.nonOverdueTotalKz,
        overdueTotalKz: col.overdueTotalKz,
        over60DaysKz: col.over60DaysKz,
        pctOver60Days: col.pctOver60Days,
        collectionStrategy: col.collectionStrategy
      };
      bodyLines = [
        `- **Saldo devedor:** ${col.expectedBalanceKz}`,
        `- **A vencer / Vencido:** ${col.nonOverdueTotalKz} / ${col.overdueTotalKz}`,
        `- **Acima de 60 dias:** ${col.over60DaysKz} (${col.pctOver60Days}%)`,
        `- **Estratégia:** \`${col.collectionStrategy}\``,
        ...col.recommendedActions.map(a => `  - ${a}`)
      ];
    } else if (effectiveRoleKey === 'procurement' && Array.isArray(dossier.procurementQuotes)) {
      const prc = runProcurementComparisonEngine(dossier.procurementQuotes as Parameters<typeof runProcurementComparisonEngine>[0]);
      metrics = { intakeStatus: intake.status, ...prc };
      bodyLines = [
        `- **Cotações analisadas:** ${prc.totalQuotesAnalyzed}`,
        `- **Menor custo total:** ${prc.lowestTotalCostSupplier} (${prc.lowestTotalCostKz})`,
        `- **Recomendado conforme:** ${prc.recommendedCompliantSupplier}`,
        `- **Não conformes:** ${prc.nonCompliantSuppliers.join(', ') || 'Nenhum'}`
      ];
    } else if (effectiveRoleKey === 'inventory' && dossier.inventory) {
      const inv = runInventoryStockEngine(dossier.inventory as Parameters<typeof runInventoryStockEngine>[0]);
      metrics = { intakeStatus: intake.status, ...inv };
      bodyLines = [
        `- **Modelo:** \`${inv.inventoryModel}\``,
        `- **Existência final:** ${inv.finalStockUnits} un. (valorização: ${inv.stockValueKz || 'N/A'})`,
        `- **Divergência física:** ${inv.physicalDivergenceUnits ?? 'N/A'}`,
        `- **Alertas:** ${inv.alerts.join(' · ') || 'Nenhum'}`
      ];
    } else if (effectiveRoleKey === 'legal_assistant' && dossier.legal) {
      const leg = runLegalContractReviewEngine(dossier.legal as Parameters<typeof runLegalContractReviewEngine>[0]);
      metrics = { intakeStatus: intake.status, ...leg };
      bodyLines = [
        `- **Contratos revistos:** ${leg.contractsReviewed}`,
        `- **Achados contratuais:** ${leg.findingsCount}`,
        ...leg.findings.map(f => `  - [${f.severity}] ${f.contractId} (${f.counterparty}): ${f.issue}`)
      ];
    } else if (effectiveRoleKey === 'project_manager' && dossier.project) {
      const prj = runProjectEvmEngine(dossier.project as Parameters<typeof runProjectEvmEngine>[0]);
      metrics = { intakeStatus: intake.status, ...prj };
      bodyLines = [
        `- **SPI / CPI:** ${prj.spi} / ${prj.cpi} (${prj.status})`,
        `- **SV / CV:** ${prj.scheduleVarianceKz} / ${prj.costVarianceKz}`,
        `- **EAC:** ${prj.estimateAtCompletionKz || 'N/A'}`
      ];
    } else if (effectiveRoleKey === 'decision_support_employee') {
      const fin = dossier.financials ? runFinancialAnalysisEngine(dossier.financials as Parameters<typeof runFinancialAnalysisEngine>[0]) : undefined;
      const col = dossier.collections ? runCollectionsAgingEngine(dossier.collections as Parameters<typeof runCollectionsAgingEngine>[0]) : undefined;
      const inv = dossier.inventory ? runInventoryStockEngine(dossier.inventory as Parameters<typeof runInventoryStockEngine>[0]) : undefined;
      const aud = Array.isArray(dossier.auditItems) ? runAuditSampleEngine({ items: dossier.auditItems as Parameters<typeof runAuditSampleEngine>[0]['items'] }) : undefined;
      const prj = dossier.project ? runProjectEvmEngine(dossier.project as Parameters<typeof runProjectEvmEngine>[0]) : undefined;
      const tax = dossier.tax ? runTaxReviewEngine(dossier.tax as Parameters<typeof runTaxReviewEngine>[0]) : undefined;
      const leg = dossier.legal ? runLegalContractReviewEngine(dossier.legal as Parameters<typeof runLegalContractReviewEngine>[0]) : undefined;
      const gd = runGeneralDirectorConsolidationEngine({
        companyName: companyLabel,
        financial: fin,
        collections: col,
        inventory: inv,
        audit: aud,
        project: prj,
        tax,
        legal: leg
      });
      metrics = { intakeStatus: intake.status, ...gd };
      bodyLines = [
        `- **Risco de continuidade:** \`${gd.continuityRisk}\``,
        `- **Departamentos consolidados:** ${gd.departmentsConsolidated}`,
        `- **Prioridades recomendadas:** ${gd.prioritiesCount}`,
        ...gd.priorities.map(p => `  - #${p.rank} [${p.area}] ${p.action} — Resp.: ${p.owner} (${p.deadlineDays} dias)`)
      ];
    }
  }

  if (bodyLines.length === 0) {
    // Missing structured inputs → report AGUARDA_INFORMACAO honestly instead of inventing numbers!
    metrics = {
      intakeStatus: 'AGUARDA_INFORMACAO',
      missingMandatory: intake.missingMandatory.length ? intake.missingMandatory : ['Dados estruturados do dossier']
    };
    bodyLines = [
      `- **Estado de Recolha:** \`AGUARDA_INFORMACAO\``,
      `- **Pedido recebido:** ${instruction.trim().slice(0, 240)}`,
      `- **Dados em falta:** ${(metrics.missingMandatory as string[]).join(', ')}`,
      '- Nenhuma cifra foi inventada. Anexe o dossier ou esclareça os dados obrigatórios para execução determinística.'
    ];
  }

  const rawOutput = [
    `# ${displayName} — ${companyLabel}`,
    disclaimer,
    '',
    `- **Período:** ${periodLabel} · **Correlação:** \`${correlationId}\` · **Contexto anterior:** ${historyMessagesUsed} msg(s)`,
    '',
    ...bodyLines
  ].join('\n');
  const guard = verifyExecutionClaims({
    output: rawOutput,
    executionProvenance: 'DETERMINISTIC_ENGINE',
    verifiedReceipts: []
  });

  return {
    provider: 'RUNTIME_INTEGRADO_DETERMINISTICO',
    modelUsed: 'ae0131-deterministic-dispatcher-v1',
    realAiUsed: false,
    intakeStatus: String(metrics.intakeStatus || intake.status),
    metrics: { ...metrics, executionProvenance: guard.executionProvenance, blockedFalseClaims: guard.blockedFalseClaims },
    output: guard.safeOutput,
    tokensEstimated: 150,
    estimatedCostUsd: 0,
    latencyMs: Math.max(1, Date.now() - start),
    webSearchUsed: false,
    webSearchFallbackReason: undefined,
    groundingSources: []
  };
}
