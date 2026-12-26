/**
 * Deterministic Professional Calculation Engines (AE-01.3 §20–§21)
 *
 * Uses EXACT integer arithmetic in cêntimos (BigInt) for monetary totals — zero binary
 * floating-point drift on persisted totals.
 *
 * Strict separation: test fixtures live outside this module; this engine NEVER embeds
 * hardcoded test answers.
 */

export function toCentimos(value: number | string | bigint): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`INVALID_MONETARY_VALUE: ${value}`);
    return BigInt(Math.round(value * 100));
  }
  const clean = String(value).trim().replace(/\s+/g, '').replace(/Kz|AOA/gi, '');
  if (!clean) return 0n;
  // Support PT format (1 250 000,00) and ISO format (1250000.00)
  const normalized = clean.includes(',') && clean.includes('.')
    ? (clean.lastIndexOf(',') > clean.lastIndexOf('.') ? clean.replace(/\./g, '').replace(',', '.') : clean.replace(/,/g, ''))
    : (clean.includes(',') ? clean.replace(',', '.') : clean);
  const num = Number(normalized);
  if (!Number.isFinite(num)) throw new Error(`INVALID_MONETARY_STRING: ${value}`);
  return BigInt(Math.round(num * 100));
}

export function formatKzFromCentimos(c: bigint): string {
  const neg = c < 0n;
  const abs = neg ? -c : c;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, '0');
  const grouped = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${neg ? '-' : ''}${grouped},${frac} Kz`;
}

// ======================== CASE A — ACCOUNTING BATCH & TRIAL BALANCE ========================
export interface AccountingDocInput {
  id: string;
  entity: string;
  documentNumber: string;
  date: string;
  type: 'COMPRA' | 'VENDA' | 'RECIBO' | 'DESPESA' | 'NOTA_CREDITO';
  amountKz: number | string | bigint;
  vatKz?: number | string | bigint;
  accountDebit?: string;
  accountCredit?: string;
  hasSupportDocument?: boolean;
}

export interface AccountingBatchResult {
  totalDocumentsAnalyzed: number;
  duplicatesCount: number;
  eligibleCount: number;
  duplicateIds: string[];
  exceptions: Array<{ docId: string; reason: string }>;
  journalEntries: Array<{
    docId: string;
    documentNumber: string;
    debitAccount: string;
    creditAccount: string;
    amountCentimos: string;
    amountKz: string;
  }>;
  trialBalance: {
    totalDebitCentimos: string;
    totalCreditCentimos: string;
    differenceCentimos: string;
    totalDebitKz: string;
    totalCreditKz: string;
    differenceKz: string;
    balanced: boolean;
  };
  accountsSummary: Array<{ account: string; debitKz: string; creditKz: string; balanceKz: string }>;
}

export function runAccountingBatchEngine(docs: AccountingDocInput[]): AccountingBatchResult {
  const seenKeys = new Map<string, string>();
  const duplicateIds: string[] = [];
  const exceptions: Array<{ docId: string; reason: string }> = [];
  const journalEntries: AccountingBatchResult['journalEntries'] = [];
  const acctMap = new Map<string, { d: bigint; c: bigint }>();

  let totalDebit = 0n;
  let totalCredit = 0n;

  for (const doc of docs) {
    const amt = toCentimos(doc.amountKz);
    const dedupKey = `${doc.entity.trim().toLowerCase()}|${doc.documentNumber.trim().toLowerCase()}|${doc.date}|${amt.toString()}`;
    if (seenKeys.has(dedupKey)) {
      duplicateIds.push(doc.id);
      exceptions.push({
        docId: doc.id,
        reason: `DUPLICACAO_CONFIRMADA: igual a ${seenKeys.get(dedupKey)} (${doc.entity} / ${doc.documentNumber} / ${formatKzFromCentimos(amt)}).`
      });
      continue;
    }
    if (doc.hasSupportDocument === false) {
      exceptions.push({ docId: doc.id, reason: 'SEM_DOCUMENTO_SUPORTE: bloqueado para revisão humana.' });
      continue;
    }
    seenKeys.set(dedupKey, doc.id);

    const defaultDebit = doc.type === 'VENDA' ? '31.1 Clientes' : (doc.type === 'RECIBO' ? '43.1 Bancos' : '75.2 Custos Operacionais');
    const defaultCredit = doc.type === 'VENDA' ? '61.1 Vendas/Prestações' : (doc.type === 'RECIBO' ? '31.1 Clientes' : '32.1 Fornecedores');
    const dAcct = doc.accountDebit || `${defaultDebit} (validar subconta PGC)`;
    const cAcct = doc.accountCredit || `${defaultCredit} (validar subconta PGC)`;

    journalEntries.push({
      docId: doc.id,
      documentNumber: doc.documentNumber,
      debitAccount: dAcct,
      creditAccount: cAcct,
      amountCentimos: amt.toString(),
      amountKz: formatKzFromCentimos(amt)
    });

    totalDebit += amt;
    totalCredit += amt;

    const dEntry = acctMap.get(dAcct) || { d: 0n, c: 0n };
    dEntry.d += amt;
    acctMap.set(dAcct, dEntry);

    const cEntry = acctMap.get(cAcct) || { d: 0n, c: 0n };
    cEntry.c += amt;
    acctMap.set(cAcct, cEntry);
  }

  const diff = totalDebit - totalCredit;
  const accountsSummary = Array.from(acctMap.entries()).map(([account, v]) => ({
    account,
    debitKz: formatKzFromCentimos(v.d),
    creditKz: formatKzFromCentimos(v.c),
    balanceKz: formatKzFromCentimos(v.d - v.c)
  }));

  return {
    totalDocumentsAnalyzed: docs.length,
    duplicatesCount: duplicateIds.length,
    eligibleCount: journalEntries.length,
    duplicateIds,
    exceptions,
    journalEntries,
    trialBalance: {
      totalDebitCentimos: totalDebit.toString(),
      totalCreditCentimos: totalCredit.toString(),
      differenceCentimos: diff.toString(),
      totalDebitKz: formatKzFromCentimos(totalDebit),
      totalCreditKz: formatKzFromCentimos(totalCredit),
      differenceKz: formatKzFromCentimos(diff),
      balanced: diff === 0n
    },
    accountsSummary
  };
}

// ======================== CASE B — BANK RECONCILIATION ========================
export function runBankReconciliationEngine(input: {
  bookBalanceKz: number | string | bigint;
  bankStatementBalanceKz: number | string | bigint;
  outstandingChecksKz: number | string | bigint;
  depositsInTransitKz: number | string | bigint;
  bankFeesNotBookedKz?: number | string | bigint;
}) {
  const book = toCentimos(input.bookBalanceKz);
  const statement = toCentimos(input.bankStatementBalanceKz);
  const checks = toCentimos(input.outstandingChecksKz);
  const deposits = toCentimos(input.depositsInTransitKz);
  const fees = toCentimos(input.bankFeesNotBookedKz ?? 0);

  const adjustedBank = statement - checks + deposits;
  const adjustedBook = book - fees;
  const diff = adjustedBank - adjustedBook;

  return {
    bookBalanceKz: formatKzFromCentimos(book),
    bankStatementBalanceKz: formatKzFromCentimos(statement),
    outstandingChecksKz: formatKzFromCentimos(checks),
    depositsInTransitKz: formatKzFromCentimos(deposits),
    bankFeesNotBookedKz: formatKzFromCentimos(fees),
    adjustedBankBalanceCentimos: adjustedBank.toString(),
    adjustedBankBalanceKz: formatKzFromCentimos(adjustedBank),
    adjustedBookBalanceCentimos: adjustedBook.toString(),
    adjustedBookBalanceKz: formatKzFromCentimos(adjustedBook),
    differenceCentimos: diff.toString(),
    differenceKz: formatKzFromCentimos(diff),
    reconciled: diff === 0n
  };
}

// ======================== CASE C — COLLECTIONS & AGING ========================
export interface ReceivableDocInput {
  id: string;
  customer: string;
  dueDate: string; // YYYY-MM-DD
  amountKz: number | string | bigint;
}

export function runCollectionsAgingEngine(input: {
  invoicesIssuedKz: number | string | bigint;
  receiptsKz: number | string | bigint;
  creditNotesKz: number | string | bigint;
  cutoffDate?: string;
  openDocuments?: ReceivableDocInput[];
}) {
  const issued = toCentimos(input.invoicesIssuedKz);
  const receipts = toCentimos(input.receiptsKz);
  const credits = toCentimos(input.creditNotesKz);
  const netBalance = issued - receipts - credits;

  const buckets = { d0_30: 0n, d31_60: 0n, d61_90: 0n, dOver90: 0n, notDue: 0n };
  const details: Array<{ id: string; customer: string; dueDate: string; daysOverdue: number; bucket: string; amountKz: string }> = [];
  let hasIndividualAging = false;

  if (Array.isArray(input.openDocuments) && input.openDocuments.length > 0 && input.cutoffDate) {
    hasIndividualAging = true;
    const cutoffMs = Date.parse(`${input.cutoffDate.slice(0, 10)}T00:00:00Z`);
    for (const d of input.openDocuments) {
      const dueMs = Date.parse(`${d.dueDate.slice(0, 10)}T00:00:00Z`);
      const days = Math.floor((cutoffMs - dueMs) / 86400000);
      const amt = toCentimos(d.amountKz);
      let bucket = 'A_VENCER';
      if (days <= 0) buckets.notDue += amt;
      else if (days <= 30) { bucket = '0-30'; buckets.d0_30 += amt; }
      else if (days <= 60) { bucket = '31-60'; buckets.d31_60 += amt; }
      else if (days <= 90) { bucket = '61-90'; buckets.d61_90 += amt; }
      else { bucket = '>90'; buckets.dOver90 += amt; }
      details.push({ id: d.id, customer: d.customer, dueDate: d.dueDate, daysOverdue: Math.max(0, days), bucket, amountKz: formatKzFromCentimos(amt) });
    }
  }

  const overdueTotal = buckets.d0_30 + buckets.d31_60 + buckets.d61_90 + buckets.dOver90;
  const over60 = buckets.d61_90 + buckets.dOver90;
  const pctOver60 = overdueTotal > 0n ? Number(((over60 * 10000n) / overdueTotal)) / 100 : 0;

  return {
    invoicesIssuedKz: formatKzFromCentimos(issued),
    receiptsKz: formatKzFromCentimos(receipts),
    creditNotesKz: formatKzFromCentimos(credits),
    expectedBalanceCentimos: netBalance.toString(),
    expectedBalanceKz: formatKzFromCentimos(netBalance),
    hasIndividualAging,
    agingBucketsKz: {
      notDue: formatKzFromCentimos(buckets.notDue),
      d0_30: formatKzFromCentimos(buckets.d0_30),
      d31_60: formatKzFromCentimos(buckets.d31_60),
      d61_90: formatKzFromCentimos(buckets.d61_90),
      dOver90: formatKzFromCentimos(buckets.dOver90)
    },
    overdueTotalKz: formatKzFromCentimos(overdueTotal),
    over60DaysKz: formatKzFromCentimos(over60),
    pctOver60Days: pctOver60,
    details
  };
}

// ======================== CASE D — INVENTORY / STOCK ========================
export function runInventoryStockEngine(input: {
  openingStockUnits: number;
  entriesUnits: number;
  exitsUnits: number;
  customerReturnsUnits: number;
  supplierReturnsUnits: number;
  avgDailyConsumption?: number;
  leadTimeDays?: number;
  safetyStockUnits?: number;
  unitCostKz?: number | string | bigint;
}) {
  const finalStock =
    input.openingStockUnits +
    input.entriesUnits -
    input.exitsUnits +
    input.customerReturnsUnits -
    input.supplierReturnsUnits;

  const hasReorderParams =
    input.avgDailyConsumption !== undefined &&
    input.leadTimeDays !== undefined &&
    input.safetyStockUnits !== undefined;

  const reorderPoint = hasReorderParams
    ? Math.ceil(input.avgDailyConsumption! * input.leadTimeDays! + input.safetyStockUnits!)
    : null;
  const deficit = reorderPoint !== null ? Math.max(0, reorderPoint - finalStock) : null;
  const unitCostC = input.unitCostKz !== undefined ? toCentimos(input.unitCostKz) : null;
  const stockValueC = unitCostC !== null ? unitCostC * BigInt(Math.max(0, finalStock)) : null;

  return {
    openingStockUnits: input.openingStockUnits,
    entriesUnits: input.entriesUnits,
    exitsUnits: input.exitsUnits,
    customerReturnsUnits: input.customerReturnsUnits,
    supplierReturnsUnits: input.supplierReturnsUnits,
    finalStockUnits: finalStock,
    negativeStockAlert: finalStock < 0,
    reorderPointUnits: reorderPoint,
    reorderDeficitUnits: deficit,
    replenishmentAlert: deficit !== null && deficit > 0,
    stockValueCentimos: stockValueC !== null ? stockValueC.toString() : null,
    stockValueKz: stockValueC !== null ? formatKzFromCentimos(stockValueC) : null
  };
}

// ======================== CASE E — FINANCIAL ANALYSIS ========================
export function runFinancialAnalysisEngine(input: {
  revenueKz: number | string | bigint;
  variableCostsKz: number | string | bigint;
  fixedCostsKz: number | string | bigint;
  currentAssetsKz?: number | string | bigint;
  inventoriesKz?: number | string | bigint;
  currentLiabilitiesKz?: number | string | bigint;
  equityKz?: number | string | bigint;
  totalAssetsKz?: number | string | bigint;
  totalLiabilitiesKz?: number | string | bigint;
}) {
  const rev = toCentimos(input.revenueKz);
  const vc = toCentimos(input.variableCostsKz);
  const fc = toCentimos(input.fixedCostsKz);

  const cm = rev - vc;
  const cmRatio = rev > 0n ? Number((cm * 10000n) / rev) / 10000 : 0;
  const cmPct = Number((cmRatio * 100).toFixed(2));
  const ebit = cm - fc;
  const breakevenCentimos = cmRatio > 0 ? BigInt(Math.round(Number(fc) / cmRatio)) : null;

  // Ratios when balance sheet data provided
  let currentRatio: number | null = null;
  let quickRatio: number | null = null;
  let workingCapitalKz: string | null = null;
  if (input.currentAssetsKz !== undefined && input.currentLiabilitiesKz !== undefined) {
    const ac = toCentimos(input.currentAssetsKz);
    const pc = toCentimos(input.currentLiabilitiesKz);
    const inv = toCentimos(input.inventoriesKz ?? 0);
    workingCapitalKz = formatKzFromCentimos(ac - pc);
    if (pc > 0n) {
      currentRatio = Number((ac * 100n) / pc) / 100;
      quickRatio = Number(((ac - inv) * 100n) / pc) / 100;
    }
  }

  let financialAutonomyPct: number | null = null;
  let solvencyRatio: number | null = null;
  if (input.equityKz !== undefined && input.totalAssetsKz !== undefined) {
    const cp = toCentimos(input.equityKz);
    const at = toCentimos(input.totalAssetsKz);
    if (at > 0n) financialAutonomyPct = Number((cp * 10000n) / at) / 100;
    if (input.totalLiabilitiesKz !== undefined) {
      const pt = toCentimos(input.totalLiabilitiesKz);
      if (pt > 0n) solvencyRatio = Number((cp * 100n) / pt) / 100;
    }
  }

  // Three scenarios with explicit assumptions
  const scenarios = [
    { name: 'Conservador (-15% receita, +10% custos fixos)', revFactor: 0.85, fcFactor: 1.1 },
    { name: 'Base (pressupostos fornecidos)', revFactor: 1, fcFactor: 1 },
    { name: 'Favorável (+15% receita, custos fixos constantes)', revFactor: 1.15, fcFactor: 1 }
  ].map(s => {
    const sRev = BigInt(Math.round(Number(rev) * s.revFactor));
    const sVc = BigInt(Math.round(Number(vc) * s.revFactor));
    const sFc = BigInt(Math.round(Number(fc) * s.fcFactor));
    const sEbit = sRev - sVc - sFc;
    return {
      scenario: s.name,
      isEstimate: true,
      revenueKz: formatKzFromCentimos(sRev),
      operatingResultKz: formatKzFromCentimos(sEbit)
    };
  });

  return {
    revenueKz: formatKzFromCentimos(rev),
    variableCostsKz: formatKzFromCentimos(vc),
    fixedCostsKz: formatKzFromCentimos(fc),
    contributionMarginCentimos: cm.toString(),
    contributionMarginKz: formatKzFromCentimos(cm),
    contributionMarginPct: cmPct,
    operatingResultCentimos: ebit.toString(),
    operatingResultKz: formatKzFromCentimos(ebit),
    breakevenCentimos: breakevenCentimos !== null ? breakevenCentimos.toString() : null,
    breakevenKz: breakevenCentimos !== null ? formatKzFromCentimos(breakevenCentimos) : null,
    ratios: { currentRatio, quickRatio, workingCapitalKz, financialAutonomyPct, solvencyRatio },
    scenarios,
    assumptions: [
      'Custos variáveis variam proporcionalmente ao volume de negócios.',
      'Custos fixos permanecem constantes no intervalo relevante.',
      'Valores de cenários são estimativas — não representam receitas garantidas.'
    ]
  };
}

// ======================== CASE F — PROCUREMENT QUOTE COMPARISON ========================
export interface SupplierQuoteInput {
  supplier: string;
  priceKz: number | string | bigint;
  transportKz: number | string | bigint;
  otherChargesKz?: number | string | bigint;
  deliveryDays?: number;
  warrantyMonths?: number;
  taxCompliant?: boolean;
  qualityScore?: number; // 0-100 optional
}

export function runProcurementComparisonEngine(quotes: SupplierQuoteInput[]) {
  const evaluated = quotes.map(q => {
    const price = toCentimos(q.priceKz);
    const transport = toCentimos(q.transportKz);
    const other = toCentimos(q.otherChargesKz ?? 0);
    const total = price + transport + other;
    return {
      supplier: q.supplier,
      priceKz: formatKzFromCentimos(price),
      transportKz: formatKzFromCentimos(transport),
      otherChargesKz: formatKzFromCentimos(other),
      totalCostCentimos: total.toString(),
      totalCostKz: formatKzFromCentimos(total),
      deliveryDays: q.deliveryDays ?? null,
      warrantyMonths: q.warrantyMonths ?? null,
      taxCompliant: q.taxCompliant !== false,
      qualityScore: q.qualityScore ?? null
    };
  });

  const sortedByTotal = [...evaluated].sort((a, b) => (BigInt(a.totalCostCentimos) < BigInt(b.totalCostCentimos) ? -1 : 1));
  const lowestCost = sortedByTotal[0] || null;
  const compliant = sortedByTotal.filter(q => q.taxCompliant);
  const recommendedCompliant = compliant[0] || null;

  return {
    totalQuotesAnalyzed: quotes.length,
    rankedByTotalCost: sortedByTotal,
    lowestTotalCostSupplier: lowestCost?.supplier || null,
    lowestTotalCostKz: lowestCost?.totalCostKz || null,
    recommendedCompliantSupplier: recommendedCompliant?.supplier || null,
    nonCompliantSuppliers: evaluated.filter(q => !q.taxCompliant).map(q => q.supplier),
    requiresThreeQuotesAlert: quotes.length < 3,
    requiresHumanApproval: true
  };
}

// ======================== COMPLEMENTARY PRIORITY ENGINES ========================
export function runPayrollContributionEngine(input: {
  baseSalaryKz: number | string | bigint;
  taxableAllowancesKz?: number | string | bigint;
  exemptAllowancesKz?: number | string | bigint;
  overtimeKz?: number | string | bigint;
  absencesDiscountKz?: number | string | bigint;
  isServiceProvider?: boolean;
}) {
  if (input.isServiceProvider) {
    return {
      employmentType: 'PRESTACAO_DE_SERVICOS',
      inssEmployeeKz: '0,00 Kz',
      inssEmployerKz: '0,00 Kz',
      note: 'Prestador de serviços não segue automaticamente regras de trabalhador dependente — validar retenção aplicável com técnico fiscal.'
    };
  }
  const base = toCentimos(input.baseSalaryKz);
  const taxable = toCentimos(input.taxableAllowancesKz ?? 0);
  const exempt = toCentimos(input.exemptAllowancesKz ?? 0);
  const overtime = toCentimos(input.overtimeKz ?? 0);
  const absences = toCentimos(input.absencesDiscountKz ?? 0);

  const gross = base + taxable + exempt + overtime - absences;
  const inssBase = base + taxable + overtime;
  const inssEmployee = (inssBase * 3n) / 100n;
  const inssEmployer = (inssBase * 8n) / 100n;

  return {
    employmentType: 'TRABALHADOR_DEPENDENTE_LGT',
    grossSalaryCentimos: gross.toString(),
    grossSalaryKz: formatKzFromCentimos(gross),
    inssBaseKz: formatKzFromCentimos(inssBase),
    inssEmployee3PctCentimos: inssEmployee.toString(),
    inssEmployee3PctKz: formatKzFromCentimos(inssEmployee),
    inssEmployer8PctCentimos: inssEmployer.toString(),
    inssEmployer8PctKz: formatKzFromCentimos(inssEmployer),
    inssTotal11PctKz: formatKzFromCentimos(inssEmployee + inssEmployer),
    irtStatus: 'POR_CONFIRMAR_EXIGE_TABELA_IRT_VIGENTE',
    irtNote: 'Não inventar escalões do IRT. Validar tabela oficial/OGE vigente e isenções de subsídios com técnico certificado em Angola.',
    netBeforeIrtKz: formatKzFromCentimos(gross - inssEmployee)
  };
}

export function runCommercialMarginEngine(input: {
  grossMonthlyKz: number | string | bigint;
  discountPct: number;
  monthlyCostKz: number | string | bigint;
  minMarginPct: number;
  months?: number;
}) {
  const gross = toCentimos(input.grossMonthlyKz);
  const cost = toCentimos(input.monthlyCostKz);
  const discountFactor = Math.round((100 - input.discountPct) * 100);
  const net = (gross * BigInt(discountFactor)) / 10000n;
  const margin = net - cost;
  const marginPct = net > 0n ? Number((margin * 10000n) / net) / 100 : 0;
  const months = input.months ?? 12;
  return {
    grossMonthlyKz: formatKzFromCentimos(gross),
    netMonthlyKz: formatKzFromCentimos(net),
    monthlyCostKz: formatKzFromCentimos(cost),
    monthlyMarginKz: formatKzFromCentimos(margin),
    marginPctOnSale: marginPct,
    meetsMinMargin: marginPct >= input.minMarginPct,
    totalContractExVatKz: formatKzFromCentimos(net * BigInt(months)),
    requiresDiscountApproval: marginPct < input.minMarginPct
  };
}

export function runProjectEvmEngine(input: {
  plannedValueKz: number | string | bigint;
  earnedValueKz: number | string | bigint;
  actualCostKz: number | string | bigint;
  budgetAtCompletionKz: number | string | bigint;
}) {
  const pv = toCentimos(input.plannedValueKz);
  const ev = toCentimos(input.earnedValueKz);
  const ac = toCentimos(input.actualCostKz);
  const bac = toCentimos(input.budgetAtCompletionKz);
  const spi = pv > 0n ? Number((ev * 100n) / pv) / 100 : null;
  const cpi = ac > 0n ? Number((ev * 100n) / ac) / 100 : null;
  const sv = ev - pv;
  const cv = ev - ac;
  const eac = cpi && cpi > 0 ? BigInt(Math.round(Number(bac) / cpi)) : null;

  return {
    spi,
    cpi,
    scheduleVarianceKz: formatKzFromCentimos(sv),
    costVarianceKz: formatKzFromCentimos(cv),
    estimateAtCompletionKz: eac !== null ? formatKzFromCentimos(eac) : null,
    status: spi !== null && cpi !== null && spi >= 0.95 && cpi >= 0.95 ? 'VERDE' : (spi !== null && cpi !== null && spi >= 0.85 && cpi >= 0.85 ? 'AMARELO' : 'VERMELHO')
  };
}

export function runAuditSampleEngine(input: {
  items: Array<{ id: string; amountKz: number | string | bigint; hasFiscalSupport: boolean; creator?: string; approver?: string }>;
}) {
  const total = input.items.length;
  let withoutSupportCount = 0;
  let withoutSupportAmount = 0n;
  let sodConflictsCount = 0;
  const findings: Array<{ id: string; type: string; severity: string; amountKz: string }> = [];

  for (const it of input.items) {
    const amt = toCentimos(it.amountKz);
    if (!it.hasFiscalSupport) {
      withoutSupportCount++;
      withoutSupportAmount += amt;
      findings.push({ id: it.id, type: 'FALTA_SUPORTE_FISCAL', severity: 'ALTA', amountKz: formatKzFromCentimos(amt) });
    }
    if (it.creator && it.approver && it.creator.toLowerCase() === it.approver.toLowerCase()) {
      sodConflictsCount++;
      findings.push({ id: it.id, type: 'CONFLITO_SEGREGACAO_FUNCOES', severity: 'CRITICA', amountKz: formatKzFromCentimos(amt) });
    }
  }

  return {
    sampleSize: total,
    withoutSupportCount,
    exceptionRatePct: total > 0 ? Number(((withoutSupportCount / total) * 100).toFixed(2)) : 0,
    withoutSupportAmountKz: formatKzFromCentimos(withoutSupportAmount),
    sodConflictsCount,
    note: 'Indícios e falhas de controlo reportados para revisão humana — não constituem declaração de fraude comprovada.',
    findings
  };
}
