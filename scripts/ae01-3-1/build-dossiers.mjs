import * as fs from 'node:fs';
import * as path from 'node:path';

const OUT = path.join(process.cwd(), 'tests', 'fixtures', 'dossiers');
fs.mkdirSync(OUT, { recursive: true });

const PGC_CHART = [
  '11.1 Imobilizado Corpóreo',
  '22.1 Mercadorias/Materiais',
  '31.1 Clientes',
  '32.1 Fornecedores',
  '37.9 Outras Contas a Pagar',
  '43.1 Bancos',
  '45.1 Regularizações Bancárias',
  '61.1 Vendas/Prestações',
  '61.2 Prestações de Serviços',
  '61.9 Devoluções/Notas de Crédito',
  '75.2 Custos Operacionais',
  '75.9 Outros Custos/Regularizações'
];

function makeWorkers(prefix, count, baseStart) {
  const statuses = ['ACTIVO', 'ACTIVO', 'ACTIVO', 'ADMITIDO_NO_PERIODO', 'CESSADO_NO_PERIODO'];
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}-W${String(i + 1).padStart(2, '0')}`,
    name: `Trabalhador Sintético ${prefix} ${i + 1}`,
    baseSalaryKz: baseStart + (i % 5) * 35000,
    taxableAllowancesKz: i % 2 === 0 ? 30000 : 15000,
    exemptAllowancesKz: 20000,
    overtimeKz: i % 4 === 0 ? 12000 : 0,
    absencesDiscountKz: i % 7 === 0 ? 8000 : 0,
    vacationAllowanceKz: i === 2 ? 40000 : 0,
    advancesKz: i % 6 === 0 ? 25000 : 0,
    otherDeductionsKz: 0,
    status: i < 2 ? statuses[i + 3] : 'ACTIVO'
  }));
}

function makeDocs({ prefix, period, eligibleCount, dupCount, incompleteCount, outOfPeriodCount }) {
  const types = ['COMPRA', 'VENDA', 'SERVICO', 'RECIBO', 'PAGAMENTO', 'DESPESA', 'ACTIVO', 'INVENTARIO', 'NOTA_CREDITO', 'MOV_BANCARIO', 'REGULARIZACAO'];
  const docs = [];
  for (let i = 0; i < eligibleCount; i++) {
    docs.push({
      id: `${prefix}-DOC-${String(i + 1).padStart(2, '0')}`,
      entity: i % 2 === 0 ? `Fornecedor ${prefix}-${(i % 4) + 1}` : `Cliente ${prefix}-${(i % 4) + 1}`,
      documentNumber: `${prefix}/2026/${100 + i}`,
      date: `${period}-${String((i % 24) + 1).padStart(2, '0')}`,
      type: types[i % types.length],
      amountKz: 100000 + (i % 8) * 50000,
      hasSupportDocument: true
    });
  }
  for (let i = 0; i < dupCount; i++) {
    const src = docs[i];
    docs.push({
      ...src,
      id: `${prefix}-DUP-${String(i + 1).padStart(2, '0')}`
    });
  }
  for (let i = 0; i < incompleteCount; i++) {
    docs.push({
      id: `${prefix}-INC-${String(i + 1).padStart(2, '0')}`,
      entity: '',
      documentNumber: `${prefix}/INC/${i + 1}`,
      date: `${period}-15`,
      type: 'COMPRA',
      amountKz: null,
      hasSupportDocument: true
    });
  }
  for (let i = 0; i < outOfPeriodCount; i++) {
    docs.push({
      id: `${prefix}-OOP-${String(i + 1).padStart(2, '0')}`,
      entity: `Fornecedor OOP-${i + 1}`,
      documentNumber: `${prefix}/OOP/2025/${i + 1}`,
      date: '2026-10-12',
      type: 'DESPESA',
      amountKz: 175000,
      hasSupportDocument: true
    });
  }
  return docs;
}

const horizonte = {
  id: 'dossier_horizonte',
  company: { name: 'EMPRESA TESTE HORIZONTE, LDA.', nif: '5000999888', activity: 'Comércio e Prestação de Serviços', jurisdiction: 'Angola', currency: 'AOA', period: '2026-12', city: 'Luanda' },
  validChartAccounts: PGC_CHART,
  openingBalances: null,
  accountingDocs: makeDocs({ prefix: 'HOR', period: '2026-12', eligibleCount: 18, dupCount: 2, incompleteCount: 0, outOfPeriodCount: 0 }),
  bank: { bookBalanceKz: 2450000, bankStatementBalanceKz: 2600000, outstandingChecksKz: 200000, depositsInTransitKz: 50000 },
  collections: {
    invoicesIssuedKz: 5000000, receiptsKz: 3250000, creditNotesKz: 250000, cutoffDate: '2026-12-26',
    openDocuments: [
      { id: 'HOR-FT-1', customer: 'Cliente Horizonte A', dueDate: '2026-12-01', amountKz: 300000 },
      { id: 'HOR-FT-2', customer: 'Cliente Horizonte B', dueDate: '2026-10-19', amountKz: 800000 },
      { id: 'HOR-FT-3', customer: 'Cliente Horizonte C', dueDate: '2026-08-28', amountKz: 400000 }
    ]
  },
  inventory: {
    inventoryModel: 'COMERCIO_SERVICOS', valuationPolicy: 'CMP',
    openingStockUnits: 100, entriesUnits: 250, exitsUnits: 180, customerReturnsUnits: 10, supplierReturnsUnits: 20,
    minStockUnits: 120, maxStockUnits: 400, physicalStockUnits: 158, slowMovingItemsCount: 1,
    avgDailyConsumption: 10, leadTimeDays: 12, safetyStockUnits: 60, unitCostKz: 12500
  },
  financials: {
    revenueKz: 12000000, variableCostsKz: 7200000, fixedCostsKz: 3000000,
    currentAssetsKz: 9500000, inventoriesKz: 2000000, currentLiabilitiesKz: 5000000,
    equityKz: 11000000, totalAssetsKz: 18000000, totalLiabilitiesKz: 7000000
  },
  procurementQuotes: [
    { supplier: 'Fornecedor A', priceKz: 1000000, transportKz: 150000, deliveryDays: 15, warrantyMonths: 12, taxCompliant: true },
    { supplier: 'Fornecedor B', priceKz: 1080000, transportKz: 30000, deliveryDays: 10, warrantyMonths: 24, taxCompliant: true },
    { supplier: 'Fornecedor C', priceKz: 990000, transportKz: 200000, deliveryDays: 20, warrantyMonths: 12, taxCompliant: false }
  ],
  payrollBatch: {
    workers: makeWorkers('HOR', 10, 280000),
    serviceProviders: [{ id: 'HOR-SP1', name: 'Consultor Externo 1', feeKz: 450000 }, { id: 'HOR-SP2', name: 'Técnico TI Externo', feeKz: 300000 }],
    irtLegallyConfirmed: false
  },
  tax: { companyName: 'EMPRESA TESTE HORIZONTE, LDA.', period: '2026-12', fiscalRegimeConfirmed: false, hasSaftXml: false, hasOfficialAgtNotice: false, nonCompliantSuppliersCount: 1, unsupportedPaymentsCount: 2, hasIrtTableConfirmed: false },
  hr: { totalEmployees: 10, presentDays: 210, workingDaysTotal: 220, overlappingLeaveRequests: 2, expiredContracts: 0, unjustifiedAbsences: 1, trainingPendingEmployees: 3 },
  admin: {
    documents: [
      { id: 'HOR-ADM-1', hasSignature: false, hasRecipient: true, hasReference: true, missingAttachments: 0, dateConflict: false },
      { id: 'HOR-ADM-2', hasSignature: true, hasRecipient: true, hasReference: true, missingAttachments: 1, dateConflict: false },
      { id: 'HOR-ADM-3', hasSignature: true, hasRecipient: false, hasReference: true, missingAttachments: 0, dateConflict: true }
    ],
    pendingActionsCount: 4
  },
  executive: {
    agendaItems: [
      { id: 'HOR-AG1', topic: 'Fecho contabilístico Dez/2026', priority: 'ALTA', dueDate: '2026-12-30' },
      { id: 'HOR-AG2', topic: 'Renovação seguro frota', priority: 'MEDIA', dueDate: '2027-01-10' }
    ],
    openDecisions: [
      { id: 'HOR-DEC1', subject: 'Adjudicação Fornecedor B', owner: 'Direcção', blockedBy: 'Aprovação HITL' },
      { id: 'HOR-DEC2', subject: 'Regularização PAG-01', owner: 'Administração' }
    ]
  },
  auditItems: [
    { id: 'HOR-PAG-01', amountKz: 2500000, hasFiscalSupport: false, creator: 'user_x', approver: 'user_x' },
    { id: 'HOR-PAG-02', amountKz: 2100000, hasFiscalSupport: true, creator: 'user_a', approver: 'user_b' },
    { id: 'HOR-PAG-03', amountKz: 1800000, hasFiscalSupport: false, creator: 'user_a', approver: 'user_b' },
    { id: 'HOR-PAG-04', amountKz: 950000, hasFiscalSupport: true, creator: 'user_a', approver: 'user_b' }
  ],
  commercial: { grossMonthlyKz: 850000, discountPct: 10, monthlyCostKz: 520000, minMarginPct: 25, months: 12 },
  legal: {
    contracts: [
      { id: 'HOR-CT-01', counterparty: 'Prestador Serviços Alpha', hasLiabilityCap: false, hasDataProtectionClause: false, hasJurisdictionClause: true, expired: false },
      { id: 'HOR-CT-02', counterparty: 'Fornecedor B', hasLiabilityCap: true, hasDataProtectionClause: true, hasJurisdictionClause: true, expired: false }
    ]
  },
  project: { plannedValueKz: 10000000, earnedValueKz: 8800000, actualCostKz: 9600000, budgetAtCompletionKz: 15000000 }
};

const atlantico = {
  id: 'dossier_atlantico',
  company: { name: 'EMPRESA TESTE ATLÂNTICO, LDA.', nif: '5000777666', activity: 'Distribuição e Comércio Grossista', jurisdiction: 'Angola', currency: 'AOA', period: '2026-12', city: 'Lobito' },
  validChartAccounts: PGC_CHART,
  openingBalances: null,
  accountingDocs: makeDocs({ prefix: 'ATL', period: '2026-12', eligibleCount: 45, dupCount: 3, incompleteCount: 2, outOfPeriodCount: 0 }),
  bank: { bookBalanceKz: 6850000, bankStatementBalanceKz: 7100000, outstandingChecksKz: 400000, depositsInTransitKz: 150000 },
  collections: {
    invoicesIssuedKz: 12000000, receiptsKz: 7450000, creditNotesKz: 550000, cutoffDate: '2026-12-26',
    openDocuments: [
      { id: 'ATL-FT-1', customer: 'Supermercado Benguela', dueDate: '2027-01-10', amountKz: 2500000 }, // NOT due
      { id: 'ATL-FT-2', customer: 'Distribuidora Sul', dueDate: '2026-12-12', amountKz: 1500000 }    // 14 days
    ]
  },
  inventory: {
    inventoryModel: 'DISTRIBUICAO_GROSSISTA', valuationPolicy: 'FIFO',
    openingStockUnits: 850, entriesUnits: 1200, exitsUnits: 1450, customerReturnsUnits: 25, supplierReturnsUnits: 75,
    minStockUnits: 400, maxStockUnits: 1500, physicalStockUnits: 550, slowMovingItemsCount: 4,
    avgDailyConsumption: 48, leadTimeDays: 10, safetyStockUnits: 150, unitCostKz: 8500
  },
  financials: {
    revenueKz: 25000000, variableCostsKz: 17500000, fixedCostsKz: 4500000,
    currentAssetsKz: 18500000, inventoriesKz: 4675000, currentLiabilitiesKz: 10000000,
    equityKz: 16000000, totalAssetsKz: 30000000, totalLiabilitiesKz: 14000000
  },
  procurementQuotes: [
    { supplier: 'Transitário Norte', priceKz: 4200000, transportKz: 650000, deliveryDays: 12, warrantyMonths: 12, taxCompliant: true },
    { supplier: 'Grossista Porto', priceKz: 4350000, transportKz: 250000, deliveryDays: 7, warrantyMonths: 18, taxCompliant: true },
    { supplier: 'Importadora Rápida', priceKz: 4100000, transportKz: 800000, deliveryDays: 18, warrantyMonths: 6, taxCompliant: true }
  ],
  payrollBatch: {
    workers: makeWorkers('ATL', 25, 220000),
    serviceProviders: [{ id: 'ATL-SP1', name: 'Logística Externa 1', feeKz: 950000 }, { id: 'ATL-SP2', name: 'Manutenção Frio', feeKz: 400000 }, { id: 'ATL-SP3', name: 'Auditoria Stock', feeKz: 350000 }],
    irtLegallyConfirmed: false
  },
  tax: { companyName: 'EMPRESA TESTE ATLÂNTICO, LDA.', period: '2026-12', fiscalRegimeConfirmed: true, hasSaftXml: true, hasOfficialAgtNotice: false, nonCompliantSuppliersCount: 0, unsupportedPaymentsCount: 0, hasIrtTableConfirmed: false },
  hr: { totalEmployees: 25, presentDays: 530, workingDaysTotal: 550, overlappingLeaveRequests: 1, expiredContracts: 1, unjustifiedAbsences: 2, trainingPendingEmployees: 6 },
  admin: {
    documents: [
      { id: 'ATL-ADM-1', hasSignature: true, hasRecipient: true, hasReference: true, missingAttachments: 0, dateConflict: false },
      { id: 'ATL-ADM-2', hasSignature: true, hasRecipient: true, hasReference: false, missingAttachments: 2, dateConflict: false }
    ],
    pendingActionsCount: 2
  },
  executive: {
    agendaItems: [
      { id: 'ATL-AG1', topic: 'Plano de expansão frota Lobito', priority: 'ALTA', dueDate: '2027-01-20' },
      { id: 'ATL-AG2', topic: 'Revisão limites crédito clientes', priority: 'ALTA', dueDate: '2027-01-05' },
      { id: 'ATL-AG3', topic: 'Inventário físico anual', priority: 'MEDIA', dueDate: '2026-12-31' }
    ],
    openDecisions: [{ id: 'ATL-DEC1', subject: 'Aumentar crédito Supermercado Benguela', owner: 'CFO' }]
  },
  auditItems: [
    { id: 'ATL-PAG-01', amountKz: 3800000, hasFiscalSupport: true, creator: 'user_1', approver: 'user_2' },
    { id: 'ATL-PAG-02', amountKz: 1450000, hasFiscalSupport: true, creator: 'user_1', approver: 'user_2' },
    { id: 'ATL-PAG-03', amountKz: 600000, hasFiscalSupport: false, creator: 'user_3', approver: 'user_4' }
  ],
  commercial: { grossMonthlyKz: 2200000, discountPct: 8, monthlyCostKz: 1500000, minMarginPct: 22, months: 12 },
  legal: {
    contracts: [
      { id: 'ATL-CT-01', counterparty: 'Armazéns Lobito SA', hasLiabilityCap: true, hasDataProtectionClause: true, hasJurisdictionClause: true, expired: false },
      { id: 'ATL-CT-02', counterparty: 'Transportadora Sul', hasLiabilityCap: true, hasDataProtectionClause: false, hasJurisdictionClause: true, expired: true }
    ]
  },
  project: { plannedValueKz: 18000000, earnedValueKz: 17400000, actualCostKz: 17100000, budgetAtCompletionKz: 22000000 }
};

const kilamba = {
  id: 'dossier_kilamba',
  company: { name: 'EMPRESA TESTE KILAMBA, LDA.', nif: '5000555444', activity: 'Prestação de Serviços e Execução de Projectos', jurisdiction: 'Angola', currency: 'AOA', period: '2026-12', city: 'Luanda (Kilamba)' },
  validChartAccounts: PGC_CHART,
  openingBalances: null,
  accountingDocs: makeDocs({ prefix: 'KIL', period: '2026-12', eligibleCount: 28, dupCount: 2, incompleteCount: 3, outOfPeriodCount: 2 }),
  bank: { bookBalanceKz: 920000, bankStatementBalanceKz: 1050000, outstandingChecksKz: 180000, depositsInTransitKz: 50000 },
  collections: {
    invoicesIssuedKz: 6000000, receiptsKz: 1850000, creditNotesKz: 150000, cutoffDate: '2026-12-26',
    openDocuments: [
      { id: 'KIL-FT-1', customer: 'Empreiteiro Central', dueDate: '2026-08-10', amountKz: 2200000 }, // 138 days
      { id: 'KIL-FT-2', customer: 'Obra Norte Lda', dueDate: '2026-09-20', amountKz: 1200000 },      // 97 days
      { id: 'KIL-FT-3', customer: 'Consórcio Sul', dueDate: '2026-10-15', amountKz: 600000 }        // 72 days
    ]
  },
  inventory: {
    inventoryModel: 'MATERIAIS_PROJECTO', valuationPolicy: 'CMP',
    openingStockUnits: 300, entriesUnits: 125, exitsUnits: 390, customerReturnsUnits: 5, supplierReturnsUnits: 10,
    minStockUnits: 100, maxStockUnits: 450, physicalStockUnits: 26, slowMovingItemsCount: 0,
    avgDailyConsumption: 13, leadTimeDays: 14, safetyStockUnits: 50, unitCostKz: 18000
  },
  financials: {
    revenueKz: 8000000, variableCostsKz: 5600000, fixedCostsKz: 3200000,
    currentAssetsKz: 5200000, inventoriesKz: 540000, currentLiabilitiesKz: 6800000,
    equityKz: 4500000, totalAssetsKz: 13500000, totalLiabilitiesKz: 9000000
  },
  procurementQuotes: [
    { supplier: 'Materiais Luanda', priceKz: 1400000, transportKz: 120000, deliveryDays: 25, warrantyMonths: 6, taxCompliant: false },
    { supplier: 'Equipamentos Viana', priceKz: 1480000, transportKz: 90000, deliveryDays: 8, warrantyMonths: 18, taxCompliant: true },
    { supplier: 'Supply Angola', priceKz: 1550000, transportKz: 60000, deliveryDays: 10, warrantyMonths: 12, taxCompliant: true }
  ],
  payrollBatch: {
    workers: makeWorkers('KIL', 15, 310000),
    serviceProviders: [
      { id: 'KIL-SP1', name: 'Engenheiro Residente', feeKz: 800000 },
      { id: 'KIL-SP2', name: 'Topógrafo Externo', feeKz: 450000 },
      { id: 'KIL-SP3', name: 'Consultor SST', feeKz: 300000 },
      { id: 'KIL-SP4', name: 'Electricista Certificado', feeKz: 280000 }
    ],
    irtLegallyConfirmed: false
  },
  tax: { companyName: 'EMPRESA TESTE KILAMBA, LDA.', period: '2026-12', fiscalRegimeConfirmed: false, hasSaftXml: false, hasOfficialAgtNotice: true, nonCompliantSuppliersCount: 1, unsupportedPaymentsCount: 3, hasIrtTableConfirmed: false },
  hr: { totalEmployees: 15, presentDays: 295, workingDaysTotal: 330, overlappingLeaveRequests: 3, expiredContracts: 2, unjustifiedAbsences: 4, trainingPendingEmployees: 7 },
  admin: {
    documents: [
      { id: 'KIL-ADM-1', hasSignature: false, hasRecipient: false, hasReference: false, missingAttachments: 3, dateConflict: true },
      { id: 'KIL-ADM-2', hasSignature: false, hasRecipient: true, hasReference: true, missingAttachments: 1, dateConflict: false }
    ],
    pendingActionsCount: 7
  },
  executive: {
    agendaItems: [
      { id: 'KIL-AG1', topic: 'Plano de recuperação de prejuízo (-800k)', priority: 'ALTA', dueDate: '2026-12-28' },
      { id: 'KIL-AG2', topic: 'Cobrança urgente 4M (>60d)', priority: 'ALTA', dueDate: '2026-12-29' },
      { id: 'KIL-AG3', topic: 'Reposição crítica de materiais (30 un.)', priority: 'ALTA', dueDate: '2026-12-30' }
    ],
    openDecisions: [
      { id: 'KIL-DEC1', subject: 'Aprovar reestruturação custos fixos', owner: 'Administração', blockedBy: 'Estudo tesouraria' },
      { id: 'KIL-DEC2', subject: 'Acordo de pagamento Empreiteiro Central', owner: 'Jurídico' }
    ]
  },
  auditItems: [
    { id: 'KIL-PAG-01', amountKz: 1900000, hasFiscalSupport: false, creator: 'user_k', approver: 'user_k' },
    { id: 'KIL-PAG-02', amountKz: 1100000, hasFiscalSupport: false, creator: 'user_k', approver: 'user_m' },
    { id: 'KIL-PAG-03', amountKz: 750000, hasFiscalSupport: false, creator: 'user_k', approver: 'user_k' },
    { id: 'KIL-PAG-04', amountKz: 500000, hasFiscalSupport: true, creator: 'user_a', approver: 'user_b' }
  ],
  commercial: { grossMonthlyKz: 950000, discountPct: 20, monthlyCostKz: 650000, minMarginPct: 25, months: 6 },
  legal: {
    contracts: [
      { id: 'KIL-CT-01', counterparty: 'Subempreiteiro Norte', hasLiabilityCap: false, hasDataProtectionClause: false, hasJurisdictionClause: false, expired: true },
      { id: 'KIL-CT-02', counterparty: 'Fornecedor Materiais', hasLiabilityCap: false, hasDataProtectionClause: false, hasJurisdictionClause: true, expired: false }
    ]
  },
  project: { plannedValueKz: 14000000, earnedValueKz: 10500000, actualCostKz: 13200000, budgetAtCompletionKz: 18000000 }
};

// STRICTLY SEPARATE independent reference oracles (NEVER imported by engines/runtime!)
const independentOracles = {
  horizonte: {
    accounting: { totalDocumentsAnalyzed: 20, duplicatesCount: 2, incompleteCount: 0, outOfPeriodCount: 0, eligibleCount: 18, differenceCentimos: '0' },
    financials: { contributionMarginCentimos: '480000000', contributionMarginPct: 40, operatingResultCentimos: '180000000', operatingLoss: false, breakevenCentimos: '750000000' },
    collections: { expectedBalanceCentimos: '150000000', expectedBalanceKz: '1 500 000,00 Kz' },
    inventory: { finalStockUnits: 160 }
  },
  atlantico: {
    accounting: { totalDocumentsAnalyzed: 50, duplicatesCount: 3, incompleteCount: 2, outOfPeriodCount: 0, eligibleCount: 45, differenceCentimos: '0' },
    financials: { contributionMarginCentimos: '750000000', contributionMarginPct: 30, operatingResultCentimos: '300000000', operatingLoss: false, breakevenCentimos: '1500000000' },
    collections: { expectedBalanceCentimos: '400000000', expectedBalanceKz: '4 000 000,00 Kz', collectionStrategy: 'ACOMPANHAMENTO_CORDIAL_CURTO_PRAZO' },
    inventory: { finalStockUnits: 550 }
  },
  kilamba: {
    accounting: { totalDocumentsAnalyzed: 35, duplicatesCount: 2, incompleteCount: 3, outOfPeriodCount: 2, eligibleCount: 28, differenceCentimos: '0' },
    financials: { contributionMarginCentimos: '240000000', contributionMarginPct: 30, operatingResultCentimos: '-80000000', operatingLoss: true, breakevenCentimos: '1066666667', breakevenKz: '10 666 666,67 Kz' },
    collections: { expectedBalanceCentimos: '400000000', expectedBalanceKz: '4 000 000,00 Kz', collectionStrategy: 'RECUPERACAO_INTENSIVA_PRIORITARIA' },
    inventory: { finalStockUnits: 30 }
  }
};

fs.writeFileSync(path.join(OUT, 'horizonte.dossier.json'), JSON.stringify(horizonte, null, 2), 'utf8');
fs.writeFileSync(path.join(OUT, 'atlantico.dossier.json'), JSON.stringify(atlantico, null, 2), 'utf8');
fs.writeFileSync(path.join(OUT, 'kilamba.dossier.json'), JSON.stringify(kilamba, null, 2), 'utf8');
fs.writeFileSync(path.join(OUT, 'independentOracles.json'), JSON.stringify(independentOracles, null, 2), 'utf8');
console.log(JSON.stringify({ event: 'DOSSIERS_BUILT', count: 3, files: ['horizonte.dossier.json', 'atlantico.dossier.json', 'kilamba.dossier.json', 'independentOracles.json'] }));
