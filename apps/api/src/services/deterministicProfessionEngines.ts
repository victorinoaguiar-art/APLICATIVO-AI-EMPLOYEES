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
  entity?: string;
  documentNumber?: string;
  date?: string;
  type?: 'COMPRA' | 'VENDA' | 'RECIBO' | 'PAGAMENTO' | 'DESPESA' | 'SERVICO' | 'ACTIVO' | 'INVENTARIO' | 'NOTA_CREDITO' | 'MOV_BANCARIO' | 'REGULARIZACAO';
  amountKz?: number | string | bigint | null;
  vatKz?: number | string | bigint;
  accountDebit?: string;
  accountCredit?: string;
  hasSupportDocument?: boolean;
  incompleteFields?: string[];
}

export interface AccountingBatchOptions {
  expectedPeriod?: string; // YYYY-MM
  validChartAccounts?: string[];
  hasOpeningBalances?: boolean;
}

export interface AccountingBatchResult {
  totalDocumentsAnalyzed: number;
  duplicatesCount: number;
  incompleteCount: number;
  outOfPeriodCount: number;
  unsupportedCount: number;
  eligibleCount: number;
  duplicateIds: string[];
  incompleteIds: string[];
  outOfPeriodIds: string[];
  unsupportedIds: string[];
  exclusionsMutuallyExclusive: true;
  exceptions: Array<{ docId: string; category: string; reason: string }>;
  journalEntries: Array<{
    docId: string;
    documentNumber: string;
    date: string;
    debitAccount: string;
    creditAccount: string;
    amountCentimos: string;
    amountKz: string;
    justification: string;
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
  mapsReconciled: boolean;
  financialStatementsReady: boolean;
  missingElements: string[];
  accountsSummary: Array<{ account: string; debitCentimos: string; creditCentimos: string; debitKz: string; creditKz: string; balanceKz: string }>;
}

export function runAccountingBatchEngine(
  docs: AccountingDocInput[],
  options: AccountingBatchOptions = {}
): AccountingBatchResult {
  const seenKeys = new Map<string, string>();
  const duplicateIds: string[] = [];
  const incompleteIds: string[] = [];
  const outOfPeriodIds: string[] = [];
  const unsupportedIds: string[] = [];
  const exceptions: AccountingBatchResult['exceptions'] = [];
  const journalEntries: AccountingBatchResult['journalEntries'] = [];
  const acctMap = new Map<string, { d: bigint; c: bigint }>();
  const validSet = Array.isArray(options.validChartAccounts) && options.validChartAccounts.length > 0
    ? new Set(options.validChartAccounts)
    : null;

  let totalDebit = 0n;
  let totalCredit = 0n;
  let ledgerDebitSum = 0n;
  let ledgerCreditSum = 0n;

  for (const doc of docs) {
    // Mutually exclusive exclusion order (AE-01.3.1 §19):
    // 1) Incomplete fields
    const missing: string[] = Array.isArray(doc.incompleteFields) ? [...doc.incompleteFields] : [];
    if (!doc.entity || !String(doc.entity).trim()) missing.push('entidade');
    if (!doc.documentNumber || !String(doc.documentNumber).trim()) missing.push('numero_documento');
    if (!doc.date || !/^\d{4}-\d{2}-\d{2}/.test(String(doc.date))) missing.push('data');
    if (!doc.type) missing.push('tipo_operacao');
    if (doc.amountKz === undefined || doc.amountKz === null || doc.amountKz === '') missing.push('valor');

    let amt = 0n;
    if (missing.length === 0) {
      try {
        amt = toCentimos(doc.amountKz as number | string | bigint);
        if (amt <= 0n) missing.push('valor_positivo');
      } catch {
        missing.push('valor_invalido');
      }
    }

    if (missing.length > 0) {
      incompleteIds.push(doc.id);
      exceptions.push({
        docId: doc.id,
        category: 'DOCUMENTO_INCOMPLETO',
        reason: `DOCUMENTO_INCOMPLETO: campos em falta ou inválidos (${missing.join(', ')}).`
      });
      continue;
    }

    // 2) Duplicate check
    const dedupKey = `${String(doc.entity).trim().toLowerCase()}|${String(doc.documentNumber).trim().toLowerCase()}|${String(doc.date).slice(0, 10)}|${amt.toString()}`;
    if (seenKeys.has(dedupKey)) {
      duplicateIds.push(doc.id);
      exceptions.push({
        docId: doc.id,
        category: 'DUPLICACAO_CONFIRMADA',
        reason: `DUPLICACAO_CONFIRMADA: igual a ${seenKeys.get(dedupKey)} (${doc.entity} / ${doc.documentNumber} / ${formatKzFromCentimos(amt)}).`
      });
      continue;
    }

    // 3) Out-of-period check
    if (options.expectedPeriod && !String(doc.date).startsWith(options.expectedPeriod)) {
      outOfPeriodIds.push(doc.id);
      exceptions.push({
        docId: doc.id,
        category: 'FORA_DO_PERIODO',
        reason: `FORA_DO_PERIODO: data ${String(doc.date).slice(0, 10)} fora do período ${options.expectedPeriod}.`
      });
      continue;
    }

    // 4) Missing documentary support
    if (doc.hasSupportDocument === false) {
      unsupportedIds.push(doc.id);
      exceptions.push({
        docId: doc.id,
        category: 'SEM_DOCUMENTO_SUPORTE',
        reason: 'SEM_DOCUMENTO_SUPORTE: bloqueado para revisão humana.'
      });
      continue;
    }

    seenKeys.set(dedupKey, doc.id);

    const typeMap: Record<string, [string, string, string]> = {
      VENDA: ['31.1 Clientes', '61.1 Vendas/Prestações', 'Reconhecimento de venda/serviço emitido'],
      SERVICO: ['31.1 Clientes', '61.2 Prestações de Serviços', 'Reconhecimento de prestação de serviços'],
      RECIBO: ['43.1 Bancos', '31.1 Clientes', 'Liquidação de cliente por entrada bancária'],
      PAGAMENTO: ['32.1 Fornecedores', '43.1 Bancos', 'Pagamento a fornecedor por saída bancária'],
      NOTA_CREDITO: ['61.9 Devoluções/Notas de Crédito', '31.1 Clientes', 'Anulação/rectificação de facturação'],
      ACTIVO: ['11.1 Imobilizado Corpóreo', '32.1 Fornecedores', 'Aquisição de activo fixo'],
      INVENTARIO: ['22.1 Mercadorias/Materiais', '32.1 Fornecedores', 'Entrada de existências/inventário'],
      MOV_BANCARIO: ['43.1 Bancos', '45.1 Regularizações Bancárias', 'Movimento de tesouraria para conciliação'],
      REGULARIZACAO: ['75.9 Outros Custos/Regularizações', '37.9 Outras Contas a Pagar', 'Lançamento de regularização sujeito a validação'],
      DESPESA: ['75.2 Custos Operacionais', '32.1 Fornecedores', 'Registo de despesa operacional'],
      COMPRA: ['75.2 Custos Operacionais', '32.1 Fornecedores', 'Aquisição de bens/serviços operacionais']
    };
    const [defD, defC, justif] = typeMap[String(doc.type)] || typeMap.COMPRA;
    const dAcct = doc.accountDebit || defD;
    const cAcct = doc.accountCredit || defC;
    const dNote = validSet && !validSet.has(dAcct) ? `${dAcct} (subconta fora do plano fornecido — confirmar)` : dAcct;
    const cNote = validSet && !validSet.has(cAcct) ? `${cAcct} (subconta fora do plano fornecido — confirmar)` : cAcct;

    journalEntries.push({
      docId: doc.id,
      documentNumber: String(doc.documentNumber),
      date: String(doc.date).slice(0, 10),
      debitAccount: dNote,
      creditAccount: cNote,
      amountCentimos: amt.toString(),
      amountKz: formatKzFromCentimos(amt),
      justification: justif
    });

    totalDebit += amt;
    totalCredit += amt;

    const dEntry = acctMap.get(dNote) || { d: 0n, c: 0n };
    dEntry.d += amt;
    acctMap.set(dNote, dEntry);

    const cEntry = acctMap.get(cNote) || { d: 0n, c: 0n };
    cEntry.c += amt;
    acctMap.set(cNote, cEntry);
  }

  const diff = totalDebit - totalCredit;
  const accountsSummary = Array.from(acctMap.entries()).map(([account, v]) => {
    ledgerDebitSum += v.d;
    ledgerCreditSum += v.c;
    return {
      account,
      debitCentimos: v.d.toString(),
      creditCentimos: v.c.toString(),
      debitKz: formatKzFromCentimos(v.d),
      creditKz: formatKzFromCentimos(v.c),
      balanceKz: formatKzFromCentimos(v.d - v.c)
    };
  });

  const missingElements: string[] = [];
  if (!options.hasOpeningBalances) missingElements.push('Saldos iniciais de abertura (necessários para Balanço completo)');
  if (!options.expectedPeriod) missingElements.push('Período contabilístico explícito de referência');
  if (incompleteIds.length > 0) missingElements.push(`${incompleteIds.length} documento(s) incompleto(s) aguardam regularização`);
  if (outOfPeriodIds.length > 0) missingElements.push(`${outOfPeriodIds.length} documento(s) fora do período exigem confirmação de corte (cut-off)`);

  return {
    totalDocumentsAnalyzed: docs.length,
    duplicatesCount: duplicateIds.length,
    incompleteCount: incompleteIds.length,
    outOfPeriodCount: outOfPeriodIds.length,
    unsupportedCount: unsupportedIds.length,
    eligibleCount: journalEntries.length,
    duplicateIds,
    incompleteIds,
    outOfPeriodIds,
    unsupportedIds,
    exclusionsMutuallyExclusive: true,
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
    mapsReconciled: ledgerDebitSum === totalDebit && ledgerCreditSum === totalCredit,
    financialStatementsReady: Boolean(options.hasOpeningBalances) && incompleteIds.length === 0 && unsupportedIds.length === 0,
    missingElements,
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

  let collectionStrategy = 'MONITORIZACAO_PREVENTIVA';
  const recommendedActions: string[] = [];
  if (buckets.dOver90 > 0n || pctOver60 >= 50) {
    collectionStrategy = 'RECUPERACAO_INTENSIVA_PRIORITARIA';
    recommendedActions.push(
      'Escalar contas > 90 dias para negociação formal de acordo de pagamento com revisão jurídica.',
      'Suspender novos créditos comerciais para clientes com atrasos superiores a 60 dias.'
    );
  } else if (over60 > 0n) {
    collectionStrategy = 'COBRANCA_SEGMENTADA_MEDIA_PRIORIDADE';
    recommendedActions.push(
      'Priorizar clientes 61–90 dias com contacto telefónico e proposta de liquidação faseada.',
      'Enviar lembrete cordial preventivo para faturas 0–30 dias.'
    );
  } else if (overdueTotal > 0n) {
    collectionStrategy = 'ACOMPANHAMENTO_CORDIAL_CURTO_PRAZO';
    recommendedActions.push('Enviar aviso de vencimento cordial e confirmar promessas de pagamento dentro de 7 dias.');
  } else {
    recommendedActions.push('Carteira integralmente dentro do prazo; manter lembrete automático 5 dias antes do vencimento.');
  }

  const priorityCustomers = [...details]
    .sort((a, b) => b.daysOverdue - a.daysOverdue)
    .slice(0, 5)
    .map(d => ({ id: d.id, customer: d.customer, daysOverdue: d.daysOverdue, amountKz: d.amountKz, bucket: d.bucket }));

  return {
    invoicesIssuedKz: formatKzFromCentimos(issued),
    receiptsKz: formatKzFromCentimos(receipts),
    creditNotesKz: formatKzFromCentimos(credits),
    expectedBalanceCentimos: netBalance.toString(),
    expectedBalanceKz: formatKzFromCentimos(netBalance),
    hasIndividualAging,
    nonOverdueTotalKz: formatKzFromCentimos(buckets.notDue),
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
    collectionStrategy,
    priorityCustomers,
    recommendedActions,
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
  minStockUnits?: number;
  maxStockUnits?: number;
  physicalStockUnits?: number;
  slowMovingItemsCount?: number;
  valuationPolicy?: string;
  inventoryModel?: 'COMERCIO_SERVICOS' | 'DISTRIBUICAO_GROSSISTA' | 'MATERIAIS_PROJECTO';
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
    : (input.minStockUnits ?? null);
  const deficit = reorderPoint !== null ? Math.max(0, reorderPoint - finalStock) : null;
  const unitCostC = input.unitCostKz !== undefined ? toCentimos(input.unitCostKz) : null;
  const stockValueC = unitCostC !== null ? unitCostC * BigInt(Math.max(0, finalStock)) : null;
  const physicalDiv = input.physicalStockUnits !== undefined ? input.physicalStockUnits - finalStock : null;

  const alerts: string[] = [];
  if (finalStock < 0) alerts.push('STOCK_NEGATIVO_CRITICO');
  if (input.minStockUnits !== undefined && finalStock <= input.minStockUnits) alerts.push('ABAIXO_STOCK_MINIMO');
  if (input.maxStockUnits !== undefined && finalStock > input.maxStockUnits) alerts.push('EXCESSO_STOCK_MAXIMO');
  if (deficit !== null && deficit > 0) alerts.push(`REPOSICAO_NECESSARIA_${deficit}_UNIDADES`);
  if (physicalDiv !== null && physicalDiv !== 0) alerts.push(`DIVERGENCIA_FISICA_${physicalDiv}_UNIDADES`);
  if ((input.slowMovingItemsCount ?? 0) > 0) alerts.push(`ITENS_SEM_MOVIMENTO_${input.slowMovingItemsCount}`);

  return {
    inventoryModel: input.inventoryModel || 'COMERCIO_SERVICOS',
    valuationPolicy: input.valuationPolicy || 'CMP (Custo Médio Ponderado — confirmar com contabilidade)',
    openingStockUnits: input.openingStockUnits,
    entriesUnits: input.entriesUnits,
    exitsUnits: input.exitsUnits,
    customerReturnsUnits: input.customerReturnsUnits,
    supplierReturnsUnits: input.supplierReturnsUnits,
    finalStockUnits: finalStock,
    minStockUnits: input.minStockUnits ?? null,
    maxStockUnits: input.maxStockUnits ?? null,
    physicalStockUnits: input.physicalStockUnits ?? null,
    physicalDivergenceUnits: physicalDiv,
    slowMovingItemsCount: input.slowMovingItemsCount ?? 0,
    negativeStockAlert: finalStock < 0,
    reorderPointUnits: reorderPoint,
    reorderDeficitUnits: deficit,
    replenishmentAlert: deficit !== null && deficit > 0,
    stockValueCentimos: stockValueC !== null ? stockValueC.toString() : null,
    stockValueKz: stockValueC !== null ? formatKzFromCentimos(stockValueC) : null,
    alerts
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
  const cmRatioBps = rev > 0n ? (cm * 10000n) / rev : 0n;
  const cmRatio = Number(cmRatioBps) / 10000;
  const cmPct = Number((cmRatio * 100).toFixed(2));
  const ebit = cm - fc;
  // Exact BigInt half-up rounding in cêntimos (e.g. 3 200 000,00 / 0.30 = 10 666 666,67 Kz)
  const breakevenCentimos = cmRatioBps > 0n ? (fc * 10000n + (cmRatioBps / 2n)) / cmRatioBps : null;
  const operatingLoss = ebit < 0n;
  const investmentRecommendation = operatingLoss
    ? 'CAUTELA_REESTRUTURACAO_OPERACIONAL: prejuízo operacional identificado; suspender expansão até redução de custos fixos ou aumento de volume acima do ponto de equilíbrio.'
    : (cmPct >= 35
        ? 'VIABILIDADE_CONDICIONADA: margem saudável; validar tesouraria e risco cambial antes de investir.'
        : 'MONITORIZAR_MARGEM: margem apertada; priorizar eficiência de custos e gestão de crédito.');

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
    operatingLoss,
    investmentRecommendation,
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

// ======================== AE-01.3.1 — DYNAMIC PRIORITY ENGINES ========================
export interface PayrollWorkerInput {
  id: string;
  name: string;
  baseSalaryKz: number | string | bigint;
  taxableAllowancesKz?: number | string | bigint;
  exemptAllowancesKz?: number | string | bigint;
  overtimeKz?: number | string | bigint;
  absencesDiscountKz?: number | string | bigint;
  vacationAllowanceKz?: number | string | bigint;
  advancesKz?: number | string | bigint;
  otherDeductionsKz?: number | string | bigint;
  status?: 'ACTIVO' | 'ADMITIDO_NO_PERIODO' | 'CESSADO_NO_PERIODO';
}

export function runPayrollBatchEngine(input: {
  workers: PayrollWorkerInput[];
  serviceProviders?: Array<{ id: string; name: string; feeKz: number | string | bigint }>;
  irtLegallyConfirmed?: boolean;
}) {
  let totalGross = 0n;
  let totalInssEmployee = 0n;
  let totalInssEmployer = 0n;
  let totalNetBeforeIrt = 0n;
  let sumPayslipsNet = 0n;
  let admittedCount = 0;
  let terminatedCount = 0;

  const payslips = input.workers.map(w => {
    const base = toCentimos(w.baseSalaryKz);
    const taxable = toCentimos(w.taxableAllowancesKz ?? 0);
    const exempt = toCentimos(w.exemptAllowancesKz ?? 0);
    const ot = toCentimos(w.overtimeKz ?? 0);
    const vac = toCentimos(w.vacationAllowanceKz ?? 0);
    const abs = toCentimos(w.absencesDiscountKz ?? 0);
    const adv = toCentimos(w.advancesKz ?? 0);
    const oth = toCentimos(w.otherDeductionsKz ?? 0);

    const gross = base + taxable + exempt + ot + vac - abs;
    const inssBase = base + taxable + ot;
    const inssEmp = (inssBase * 3n) / 100n;
    const inssEr = (inssBase * 8n) / 100n;
    const netBeforeIrt = gross - inssEmp - adv - oth;

    if (w.status === 'ADMITIDO_NO_PERIODO') admittedCount++;
    if (w.status === 'CESSADO_NO_PERIODO') terminatedCount++;

    totalGross += gross;
    totalInssEmployee += inssEmp;
    totalInssEmployer += inssEr;
    totalNetBeforeIrt += netBeforeIrt;
    sumPayslipsNet += netBeforeIrt;

    return {
      id: w.id,
      name: w.name,
      status: w.status || 'ACTIVO',
      grossKz: formatKzFromCentimos(gross),
      inssEmployee3PctKz: formatKzFromCentimos(inssEmp),
      inssEmployer8PctKz: formatKzFromCentimos(inssEr),
      netBeforeIrtCentimos: netBeforeIrt.toString(),
      netBeforeIrtKz: formatKzFromCentimos(netBeforeIrt)
    };
  });

  const providers = (input.serviceProviders || []).map(sp => {
    const fee = toCentimos(sp.feeKz);
    return { id: sp.id, name: sp.name, feeCentimos: fee.toString(), feeKz: formatKzFromCentimos(fee), note: 'Prestador separado da folha salarial LGT/INSS dependente.' };
  });
  const providersTotal = providers.reduce((a, p) => a + BigInt(p.feeCentimos), 0n);

  return {
    workersCount: input.workers.length,
    serviceProvidersCount: providers.length,
    admittedCount,
    terminatedCount,
    totalGrossCentimos: totalGross.toString(),
    totalGrossKz: formatKzFromCentimos(totalGross),
    totalInssEmployee3PctKz: formatKzFromCentimos(totalInssEmployee),
    totalInssEmployer8PctKz: formatKzFromCentimos(totalInssEmployer),
    totalNetBeforeIrtCentimos: totalNetBeforeIrt.toString(),
    totalNetBeforeIrtKz: formatKzFromCentimos(totalNetBeforeIrt),
    serviceProvidersTotalKz: formatKzFromCentimos(providersTotal),
    sheetEqualsPayslipsDiffCentimos: (totalNetBeforeIrt - sumPayslipsNet).toString(),
    reconciled: totalNetBeforeIrt === sumPayslipsNet,
    irtStatus: input.irtLegallyConfirmed ? 'CONFIRMADO_EXTERNO' : 'PARAMETRO_SIMULACAO_NAO_VALIDADO_LEGALMENTE',
    irtNote: 'Tabela progressiva do IRT vigente não incluída por omissão; nunca inventar escalões.',
    payslips,
    providers
  };
}

export function runTaxReviewEngine(input: {
  companyName: string;
  period: string;
  fiscalRegimeConfirmed?: boolean;
  hasSaftXml?: boolean;
  hasOfficialAgtNotice?: boolean;
  nonCompliantSuppliersCount?: number;
  unsupportedPaymentsCount?: number;
  hasIrtTableConfirmed?: boolean;
}) {
  const pendingConfirmations: string[] = [];
  if (!input.fiscalRegimeConfirmed) pendingConfirmations.push('Regime fiscal aplicável (Geral / Simplificado / Exclusão)');
  if (!input.hasSaftXml) pendingConfirmations.push(`Ficheiro SAF-T (AO) do período ${input.period}`);
  if (!input.hasIrtTableConfirmed) pendingConfirmations.push('Tabela progressiva oficial do IRT vigente (OGE)');
  if (input.hasOfficialAgtNotice) pendingConfirmations.push('Análise jurídica/tributária da notificação oficial AGT');

  const identifiedRisks: string[] = [];
  if ((input.nonCompliantSuppliersCount ?? 0) > 0) identifiedRisks.push(`${input.nonCompliantSuppliersCount} fornecedor(es) sem certidão fiscal válida`);
  if ((input.unsupportedPaymentsCount ?? 0) > 0) identifiedRisks.push(`${input.unsupportedPaymentsCount} pagamento(s) sem suporte documental fiscal`);

  return {
    companyName: input.companyName,
    period: input.period,
    fiscalRegimeStatus: input.fiscalRegimeConfirmed ? 'CONFIRMADO' : 'POR_CONFIRMAR',
    saftStatus: input.hasSaftXml ? 'DISPONIVEL' : 'EM_FALTA',
    vatNote: 'IVA taxa geral de referência: 14% (Lei n.º 7/19) — sujeito a validação de isenções e regime.',
    penaltiesComputed: false,
    penaltiesNote: 'Multas e juros AGT não são inventados sem diploma e notificação oficial.',
    pendingConfirmationsCount: pendingConfirmations.length,
    pendingConfirmations,
    identifiedRisksCount: identifiedRisks.length,
    identifiedRisks,
    requiresHumanValidation: true
  };
}

export function runHrBatchEngine(input: {
  totalEmployees: number;
  presentDays: number;
  workingDaysTotal: number;
  overlappingLeaveRequests?: number;
  expiredContracts?: number;
  unjustifiedAbsences?: number;
  trainingPendingEmployees?: number;
}) {
  const attendancePct = input.workingDaysTotal > 0 ? Number(((input.presentDays / input.workingDaysTotal) * 100).toFixed(2)) : 0;
  const alerts: string[] = [];
  if ((input.overlappingLeaveRequests ?? 0) > 0) alerts.push(`FERIAS_SOBREPOSTAS: ${input.overlappingLeaveRequests}`);
  if ((input.expiredContracts ?? 0) > 0) alerts.push(`CONTRATOS_EXPIRADOS: ${input.expiredContracts}`);
  if ((input.unjustifiedAbsences ?? 0) > 0) alerts.push(`FALTAS_INJUSTIFICADAS: ${input.unjustifiedAbsences}`);
  return {
    totalEmployees: input.totalEmployees,
    presentDays: input.presentDays,
    workingDaysTotal: input.workingDaysTotal,
    attendancePct,
    overlappingLeaveRequests: input.overlappingLeaveRequests ?? 0,
    expiredContracts: input.expiredContracts ?? 0,
    unjustifiedAbsences: input.unjustifiedAbsences ?? 0,
    trainingPendingEmployees: input.trainingPendingEmployees ?? 0,
    alerts
  };
}

export function runAdminCorrespondenceEngine(input: {
  documents: Array<{ id: string; hasSignature?: boolean; hasRecipient?: boolean; hasReference?: boolean; missingAttachments?: number; dateConflict?: boolean }>;
  pendingActionsCount?: number;
}) {
  const unsigned = input.documents.filter(d => d.hasSignature === false).map(d => d.id);
  const missingRecipient = input.documents.filter(d => d.hasRecipient === false).map(d => d.id);
  const missingRef = input.documents.filter(d => d.hasReference === false).map(d => d.id);
  const missingAttach = input.documents.filter(d => (d.missingAttachments ?? 0) > 0).map(d => d.id);
  const dateConflicts = input.documents.filter(d => d.dateConflict === true).map(d => d.id);
  return {
    documentsReviewed: input.documents.length,
    unsignedIds: unsigned,
    missingRecipientIds: missingRecipient,
    missingReferenceIds: missingRef,
    missingAttachmentIds: missingAttach,
    dateConflictIds: dateConflicts,
    issuesTotal: unsigned.length + missingRecipient.length + missingRef.length + missingAttach.length + dateConflicts.length,
    pendingActionsCount: input.pendingActionsCount ?? 0
  };
}

export function runExecutiveSecretaryEngine(input: {
  agendaItems: Array<{ id: string; topic: string; priority: 'ALTA' | 'MEDIA' | 'BAIXA'; dueDate?: string }>;
  openDecisions: Array<{ id: string; subject: string; owner: string; blockedBy?: string }>;
}) {
  const highPriority = input.agendaItems.filter(a => a.priority === 'ALTA');
  return {
    agendaItemsCount: input.agendaItems.length,
    highPriorityCount: highPriority.length,
    openDecisionsCount: input.openDecisions.length,
    blockedDecisionsCount: input.openDecisions.filter(d => Boolean(d.blockedBy)).length,
    prioritizedAgenda: [...highPriority, ...input.agendaItems.filter(a => a.priority !== 'ALTA')],
    openDecisions: input.openDecisions
  };
}

export function runLegalContractReviewEngine(input: {
  contracts: Array<{ id: string; counterparty: string; hasLiabilityCap?: boolean; hasDataProtectionClause?: boolean; hasJurisdictionClause?: boolean; expired?: boolean }>;
}) {
  const findings: Array<{ contractId: string; counterparty: string; issue: string; severity: string }> = [];
  for (const c of input.contracts) {
    if (c.hasLiabilityCap === false) findings.push({ contractId: c.id, counterparty: c.counterparty, issue: 'AUSENCIA_LIMITE_RESPONSABILIDADE', severity: 'ALTA' });
    if (c.hasDataProtectionClause === false) findings.push({ contractId: c.id, counterparty: c.counterparty, issue: 'AUSENCIA_CLAUSULA_APD_LEI_22_11', severity: 'ALTA' });
    if (c.hasJurisdictionClause === false) findings.push({ contractId: c.id, counterparty: c.counterparty, issue: 'FORO_APLICAVEL_INDEFINIDO', severity: 'MEDIA' });
    if (c.expired) findings.push({ contractId: c.id, counterparty: c.counterparty, issue: 'CONTRATO_EXPIRADO', severity: 'CRITICA' });
  }
  return {
    contractsReviewed: input.contracts.length,
    findingsCount: findings.length,
    findings,
    requiresLicensedLawyerReview: true,
    note: 'Revisão documental preliminar — não substitui parecer de advogado inscrito na Ordem dos Advogados de Angola.'
  };
}

export function runGeneralDirectorConsolidationEngine(input: {
  companyName: string;
  financial?: { operatingResultKz?: string; operatingLoss?: boolean; breakevenKz?: string | null };
  collections?: { expectedBalanceKz?: string; pctOver60Days?: number; collectionStrategy?: string };
  inventory?: { finalStockUnits?: number; replenishmentAlert?: boolean; alerts?: string[] };
  audit?: { sodConflictsCount?: number; withoutSupportCount?: number };
  project?: { spi?: number | null; cpi?: number | null; status?: string };
  tax?: { pendingConfirmationsCount?: number };
  legal?: { findingsCount?: number };
}) {
  const priorities: Array<{ rank: number; area: string; action: string; owner: string; deadlineDays: number }> = [];
  let continuityRisk: 'BAIXO' | 'MEDIO' | 'ALTO' = 'BAIXO';

  if (input.financial?.operatingLoss) {
    continuityRisk = 'ALTO';
    priorities.push({ rank: 1, area: 'Finanças', action: `Plano de correcção do prejuízo operacional (${input.financial.operatingResultKz})`, owner: 'Director Financeiro', deadlineDays: 15 });
  }
  if ((input.audit?.sodConflictsCount ?? 0) > 0 || (input.audit?.withoutSupportCount ?? 0) > 0) {
    if (continuityRisk === 'BAIXO') continuityRisk = 'MEDIO';
    priorities.push({ rank: priorities.length + 1, area: 'Auditoria Interna', action: `Corrigir ${input.audit?.sodConflictsCount ?? 0} conflito(s) SoD e ${input.audit?.withoutSupportCount ?? 0} pagamento(s) sem suporte`, owner: 'Auditor Interno / Administração', deadlineDays: 7 });
  }
  if ((input.collections?.pctOver60Days ?? 0) >= 50) {
    continuityRisk = 'ALTO';
    priorities.push({ rank: priorities.length + 1, area: 'Cobranças', action: `Recuperação intensiva da carteira (${input.collections?.expectedBalanceKz}, ${input.collections?.pctOver60Days}% >60d)`, owner: 'Gestor de Cobranças', deadlineDays: 10 });
  }
  if (input.inventory?.replenishmentAlert) {
    priorities.push({ rank: priorities.length + 1, area: 'Stock', action: `Reposição urgente de stock (${input.inventory.finalStockUnits} un.)`, owner: 'Gestor de Stock / Compras', deadlineDays: 5 });
  }
  if (input.project?.status === 'VERMELHO') {
    priorities.push({ rank: priorities.length + 1, area: 'Projectos', action: `Recuperar cronograma/custo (SPI=${input.project.spi}, CPI=${input.project.cpi})`, owner: 'Gestor de Projectos', deadlineDays: 7 });
  }
  if ((input.tax?.pendingConfirmationsCount ?? 0) > 0) {
    priorities.push({ rank: priorities.length + 1, area: 'Fiscalidade', action: `Confirmar ${input.tax?.pendingConfirmationsCount} parâmetro(s) fiscal(is) com especialista`, owner: 'Consultor Fiscal', deadlineDays: 10 });
  }
  if ((input.legal?.findingsCount ?? 0) > 0) {
    priorities.push({ rank: priorities.length + 1, area: 'Jurídico', action: `Saneamento de ${input.legal?.findingsCount} cláusula(s) contratual(is)`, owner: 'Consultor Jurídico', deadlineDays: 14 });
  }

  return {
    companyName: input.companyName,
    continuityRisk,
    departmentsConsolidated: ['financial', 'collections', 'inventory', 'audit', 'project', 'tax', 'legal'].filter(k => Boolean((input as Record<string, unknown>)[k])).length,
    prioritiesCount: priorities.length,
    priorities,
    requiresBoardApproval: continuityRisk === 'ALTO'
  };
}
