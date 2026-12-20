import { createHash } from 'node:crypto';
import {
  buildContactLine,
  buildZipArchive,
  CompanyBrandingConfig,
  escapeXml,
  formatDatePt,
  normalizeHexColor
} from './documentExportService.js';
import { buildXlsxNativeChartParts } from './chartBuilderService.js';

export type FiscalValidationType = 'INSS_PAYROLL' | 'IRT_PAYROLL' | 'SAFT_IVA';

export interface PayrollWorkerInput {
  name: string;
  taxId?: string; // NIF ou NISS
  baseSalary: number;
  taxableAllowances?: number;
  declaredEmployeeInss?: number;
  declaredEmployerInss?: number;
  declaredIrt?: number;
}

export interface SaftInvoiceInput {
  invoiceNo: string;
  invoiceDate: string;
  customerId?: string;
  customerName?: string;
  netTotal: number;
  taxRate?: number; // ex.: 0.14, 0.07, 0.05, 0
  taxPayable: number;
  grossTotal: number;
}

export interface FiscalValidationInput {
  validationType: FiscalValidationType;
  companyName?: string;
  companyNif?: string;
  period: string; // YYYY-MM
  currency?: string;
  submissionDate?: string;
  workers?: PayrollWorkerInput[];
  invoices?: SaftInvoiceInput[];
  saftXml?: string;
  declaredTotalEntries?: number;
  declaredTotalCredit?: number;
}

export interface FiscalValidationIssue {
  severity: 'CRITICO' | 'AVISO';
  code: string;
  reference: string;
  message: string;
  expected?: number;
  declared?: number;
  difference?: number;
}

export interface FiscalValidationComputation {
  validationType: FiscalValidationType;
  companyName: string;
  companyNif: string;
  period: string;
  currency: string;
  deadlineDate: string;
  isLate: boolean;
  status: 'CONFORME' | 'COM_DIVERGENCIAS' | 'CRITICO';
  rows: Array<Record<string, string | number>>;
  columns: Array<{ key: string; label: string; isNumeric?: boolean }>;
  totals: Record<string, number>;
  issues: FiscalValidationIssue[];
  hitlNotice: string;
  validationSha256: string;
  computedAt: string;
}

const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;
const fmtMoney = (n: number, cur = 'AOA'): string =>
  `${round2(n).toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;

// Escalões progressivos IRT Grupo A (Angola) — matéria colectável mensal após dedução de 3% INSS
const IRT_BRACKETS: Array<{ min: number; max: number; fixed: number; rate: number; excessOver: number }> = [
  { min: 0, max: 100000, fixed: 0, rate: 0, excessOver: 0 },
  { min: 100000, max: 150000, fixed: 0, rate: 0.13, excessOver: 100000 },
  { min: 150000, max: 200000, fixed: 12500, rate: 0.16, excessOver: 150000 },
  { min: 200000, max: 300000, fixed: 31250, rate: 0.18, excessOver: 200000 },
  { min: 300000, max: 500000, fixed: 49250, rate: 0.19, excessOver: 300000 },
  { min: 500000, max: 1000000, fixed: 87250, rate: 0.20, excessOver: 500000 },
  { min: 1000000, max: 1500000, fixed: 187250, rate: 0.21, excessOver: 1000000 },
  { min: 1500000, max: 2000000, fixed: 292250, rate: 0.22, excessOver: 1500000 },
  { min: 2000000, max: 2500000, fixed: 402250, rate: 0.23, excessOver: 2000000 },
  { min: 2500000, max: 5000000, fixed: 517250, rate: 0.24, excessOver: 2500000 },
  { min: 5000000, max: 10000000, fixed: 1117250, rate: 0.245, excessOver: 5000000 },
  { min: 10000000, max: Infinity, fixed: 2342250, rate: 0.25, excessOver: 10000000 }
];

export function computeMonthlyIrtAngola(taxableIncome: number): number {
  const inc = Math.max(0, Number(taxableIncome) || 0);
  if (inc <= 100000) return 0;
  for (const b of IRT_BRACKETS) {
    if (inc > b.min && inc <= b.max) {
      return round2(b.fixed + (inc - b.excessOver) * b.rate);
    }
  }
  const last = IRT_BRACKETS[IRT_BRACKETS.length - 1];
  return round2(last.fixed + (inc - last.excessOver) * last.rate);
}

function isValidAngolaTaxId(id?: string): boolean {
  if (!id) return false;
  const cleaned = id.trim();
  if (cleaned === '999999999') return true; // consumidor final
  return /^[0-9A-Za-z]{6,15}$/.test(cleaned);
}

function computeDeadline(period: string, type: FiscalValidationType): string {
  const m = String(period || '').match(/^(\d{4})-(\d{2})$/);
  const now = new Date();
  const year = m ? Number(m[1]) : now.getUTCFullYear();
  const month = m ? Number(m[2]) : now.getUTCMonth() + 1;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  if (type === 'INSS_PAYROLL') {
    return `${nextYear}-${String(nextMonth).padStart(2, '0')}-10`;
  }
  // Último dia do mês seguinte para IRT e IVA
  const lastDay = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

function xmlTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i');
  const m = block.match(re);
  return m ? m[1].trim() : '';
}

function parseSaftXml(xml: string): {
  companyName?: string;
  companyNif?: string;
  period?: string;
  declaredEntries?: number;
  declaredTotalCredit?: number;
  invoices: SaftInvoiceInput[];
} {
  const header = xmlTag(xml, 'Header');
  const companyName = xmlTag(header, 'CompanyName') || undefined;
  const companyNif = xmlTag(header, 'TaxRegistrationNumber') || undefined;
  const startDate = xmlTag(header, 'StartDate');
  const period = startDate && startDate.length >= 7 ? startDate.slice(0, 7) : undefined;

  const salesSection = xmlTag(xml, 'SalesInvoices') || xml;
  const entriesRaw = xmlTag(salesSection, 'NumberOfEntries');
  const totalCreditRaw = xmlTag(salesSection, 'TotalCredit');
  const declaredEntries = entriesRaw ? Number(entriesRaw) : undefined;
  const declaredTotalCredit = totalCreditRaw ? Number(totalCreditRaw) : undefined;

  const invoices: SaftInvoiceInput[] = [];
  const invRe = /<Invoice(?:\s[^>]*)?>([\s\S]*?)<\/Invoice>/gi;
  let m: RegExpExecArray | null;
  while ((m = invRe.exec(salesSection)) !== null) {
    const blk = m[1];
    const totals = xmlTag(blk, 'DocumentTotals') || blk;
    const taxRateStr = xmlTag(blk, 'TaxPercentage');
    const netTotal = Number(xmlTag(totals, 'NetTotal')) || 0;
    const taxPayable = Number(xmlTag(totals, 'TaxPayable')) || 0;
    const grossTotal = Number(xmlTag(totals, 'GrossTotal')) || 0;
    const taxRate = taxRateStr !== '' ? Number(taxRateStr) / 100 : (netTotal > 0 ? round2(taxPayable / netTotal) : 0);
    invoices.push({
      invoiceNo: xmlTag(blk, 'InvoiceNo') || `INV-${invoices.length + 1}`,
      invoiceDate: xmlTag(blk, 'InvoiceDate') || '',
      customerId: xmlTag(blk, 'CustomerID') || xmlTag(blk, 'CustomerTaxID') || '',
      netTotal,
      taxRate,
      taxPayable,
      grossTotal
    });
  }

  return { companyName, companyNif, period, declaredEntries, declaredTotalCredit, invoices };
}

export function computeFiscalValidation(input: FiscalValidationInput): FiscalValidationComputation {
  const type = input.validationType;
  if (type !== 'INSS_PAYROLL' && type !== 'IRT_PAYROLL' && type !== 'SAFT_IVA') {
    throw new Error(`Tipo de validação inválido: '${type}'. Use INSS_PAYROLL, IRT_PAYROLL ou SAFT_IVA.`);
  }

  let saftParsed: ReturnType<typeof parseSaftXml> | null = null;
  if (type === 'SAFT_IVA' && input.saftXml && input.saftXml.trim()) {
    saftParsed = parseSaftXml(input.saftXml);
  }

  const companyName = String(input.companyName || saftParsed?.companyName || 'Empresa Activa').trim();
  const companyNif = String(input.companyNif || saftParsed?.companyNif || '').trim();
  const period = String(input.period || saftParsed?.period || new Date().toISOString().slice(0, 7)).trim();
  const currency = String(input.currency || 'AOA').trim().toUpperCase();
  const deadlineDate = computeDeadline(period, type);
  const checkDate = input.submissionDate || new Date().toISOString().slice(0, 10);
  const isLate = checkDate > deadlineDate;

  const issues: FiscalValidationIssue[] = [];
  if (isLate) {
    issues.push({
      severity: 'AVISO',
      code: 'PRAZO_ULTRAPASSADO',
      reference: period,
      message: `Data de conferência (${checkDate}) posterior ao prazo legal (${deadlineDate}). Podem aplicar-se juros/multas.`
    });
  }

  const rows: Array<Record<string, string | number>> = [];
  let columns: Array<{ key: string; label: string; isNumeric?: boolean }> = [];
  const totals: Record<string, number> = {};

  if (type === 'INSS_PAYROLL') {
    const workers = Array.isArray(input.workers) ? input.workers : [];
    if (workers.length === 0) throw new Error('Adicione pelo menos 1 trabalhador para validar o mapa INSS.');

    columns = [
      { key: 'name', label: 'Trabalhador' },
      { key: 'taxId', label: 'NISS/NIF' },
      { key: 'gross', label: 'Remuneração Sujeita', isNumeric: true },
      { key: 'calcEmp', label: 'INSS Trab. 3%', isNumeric: true },
      { key: 'declEmp', label: 'Declarado 3%', isNumeric: true },
      { key: 'calcEr', label: 'INSS Ent. 8%', isNumeric: true },
      { key: 'declEr', label: 'Declarado 8%', isNumeric: true },
      { key: 'totalDue', label: 'Total 11%', isNumeric: true },
      { key: 'status', label: 'Estado' }
    ];

    let sumGross = 0;
    let sumCalcEmp = 0;
    let sumDeclEmp = 0;
    let sumCalcEr = 0;
    let sumDeclEr = 0;
    let sumDiff = 0;

    for (const w of workers) {
      const gross = round2((Number(w.baseSalary) || 0) + (Number(w.taxableAllowances) || 0));
      const calcEmp = round2(gross * 0.03);
      const calcEr = round2(gross * 0.08);
      const declEmp = w.declaredEmployeeInss !== undefined ? round2(w.declaredEmployeeInss) : calcEmp;
      const declEr = w.declaredEmployerInss !== undefined ? round2(w.declaredEmployerInss) : calcEr;
      const diffEmp = round2(declEmp - calcEmp);
      const diffEr = round2(declEr - calcEr);
      const totalDue = round2(calcEmp + calcEr);

      let rowStatus = 'OK';
      if (!isValidAngolaTaxId(w.taxId)) {
        rowStatus = 'NISS_INVALIDO';
        issues.push({
          severity: 'AVISO',
          code: 'NISS_AUSENTE_OU_INVALIDO',
          reference: w.name,
          message: `Identificação NISS/NIF ausente ou em formato inválido para "${w.name}".`
        });
      }
      if (Math.abs(diffEmp) > 0.02) {
        rowStatus = 'DIVERGENCIA';
        issues.push({
          severity: 'CRITICO',
          code: 'INSS_TRABALHADOR_DIVERGENTE',
          reference: w.name,
          message: `Desconto INSS trabalhador (3%) divergente para "${w.name}": esperado ${calcEmp}, declarado ${declEmp}.`,
          expected: calcEmp,
          declared: declEmp,
          difference: diffEmp
        });
      }
      if (Math.abs(diffEr) > 0.02) {
        rowStatus = 'DIVERGENCIA';
        issues.push({
          severity: 'CRITICO',
          code: 'INSS_ENTIDADE_DIVERGENTE',
          reference: w.name,
          message: `Contribuição entidade (8%) divergente para "${w.name}": esperado ${calcEr}, declarado ${declEr}.`,
          expected: calcEr,
          declared: declEr,
          difference: diffEr
        });
      }

      sumGross = round2(sumGross + gross);
      sumCalcEmp = round2(sumCalcEmp + calcEmp);
      sumDeclEmp = round2(sumDeclEmp + declEmp);
      sumCalcEr = round2(sumCalcEr + calcEr);
      sumDeclEr = round2(sumDeclEr + declEr);
      sumDiff = round2(sumDiff + Math.abs(diffEmp) + Math.abs(diffEr));

      rows.push({
        name: w.name,
        taxId: w.taxId || '—',
        gross,
        calcEmp,
        declEmp,
        calcEr,
        declEr,
        totalDue,
        status: rowStatus
      });
    }

    totals.totalBase = sumGross;
    totals.totalEmployeeInss = sumCalcEmp;
    totals.totalEmployerInss = sumCalcEr;
    totals.totalInss11Pct = round2(sumCalcEmp + sumCalcEr);
    totals.totalDeclaredInss = round2(sumDeclEmp + sumDeclEr);
    totals.totalAbsoluteVariance = sumDiff;
    totals.recordsCount = workers.length;
  } else if (type === 'IRT_PAYROLL') {
    const workers = Array.isArray(input.workers) ? input.workers : [];
    if (workers.length === 0) throw new Error('Adicione pelo menos 1 trabalhador para validar o mapa IRT.');

    columns = [
      { key: 'name', label: 'Trabalhador' },
      { key: 'taxId', label: 'NIF' },
      { key: 'gross', label: 'Bruto', isNumeric: true },
      { key: 'inss3', label: 'INSS 3%', isNumeric: true },
      { key: 'taxable', label: 'Mat. Colectável', isNumeric: true },
      { key: 'calcIrt', label: 'IRT Calculado', isNumeric: true },
      { key: 'declIrt', label: 'IRT Retido', isNumeric: true },
      { key: 'diff', label: 'Diferença', isNumeric: true },
      { key: 'status', label: 'Estado' }
    ];

    let sumGross = 0;
    let sumInss = 0;
    let sumTaxable = 0;
    let sumCalcIrt = 0;
    let sumDeclIrt = 0;

    for (const w of workers) {
      const gross = round2((Number(w.baseSalary) || 0) + (Number(w.taxableAllowances) || 0));
      const inss3 = round2(gross * 0.03);
      const taxable = round2(Math.max(0, gross - inss3));
      const calcIrt = computeMonthlyIrtAngola(taxable);
      const declIrt = w.declaredIrt !== undefined ? round2(w.declaredIrt) : calcIrt;
      const diff = round2(declIrt - calcIrt);

      let rowStatus = 'OK';
      if (!isValidAngolaTaxId(w.taxId)) {
        rowStatus = 'NIF_INVALIDO';
        issues.push({
          severity: 'AVISO',
          code: 'NIF_AUSENTE_OU_INVALIDO',
          reference: w.name,
          message: `NIF ausente ou inválido para "${w.name}".`
        });
      }
      if (Math.abs(diff) > 0.05) {
        rowStatus = 'DIVERGENCIA';
        issues.push({
          severity: 'CRITICO',
          code: 'IRT_DIVERGENTE',
          reference: w.name,
          message: `IRT retido divergente para "${w.name}": calculado ${calcIrt}, retido ${declIrt}.`,
          expected: calcIrt,
          declared: declIrt,
          difference: diff
        });
      }

      sumGross = round2(sumGross + gross);
      sumInss = round2(sumInss + inss3);
      sumTaxable = round2(sumTaxable + taxable);
      sumCalcIrt = round2(sumCalcIrt + calcIrt);
      sumDeclIrt = round2(sumDeclIrt + declIrt);

      rows.push({
        name: w.name,
        taxId: w.taxId || '—',
        gross,
        inss3,
        taxable,
        calcIrt,
        declIrt,
        diff,
        status: rowStatus
      });
    }

    totals.totalBase = sumGross;
    totals.totalInssDeduction = sumInss;
    totals.totalTaxableIncome = sumTaxable;
    totals.totalIrtCalculated = sumCalcIrt;
    totals.totalIrtDeclared = sumDeclIrt;
    totals.totalAbsoluteVariance = round2(Math.abs(sumDeclIrt - sumCalcIrt));
    totals.recordsCount = workers.length;
  } else {
    const invoices = saftParsed?.invoices?.length ? saftParsed.invoices : (Array.isArray(input.invoices) ? input.invoices : []);
    if (invoices.length === 0) throw new Error('Forneça facturas em JSON ou um ficheiro SAF-T (AO) XML válido.');

    columns = [
      { key: 'invoiceNo', label: 'N.º Factura' },
      { key: 'invoiceDate', label: 'Data' },
      { key: 'customerId', label: 'NIF Cliente' },
      { key: 'netTotal', label: 'Base Tributável', isNumeric: true },
      { key: 'taxRatePct', label: 'Taxa %', isNumeric: true },
      { key: 'expectedVat', label: 'IVA Esperado', isNumeric: true },
      { key: 'taxPayable', label: 'IVA Declarado', isNumeric: true },
      { key: 'grossTotal', label: 'Total Bruto', isNumeric: true },
      { key: 'status', label: 'Estado' }
    ];

    const seenNumbers = new Set<string>();
    let sumNet = 0;
    let sumExpectedVat = 0;
    let sumDeclaredVat = 0;
    let sumGross = 0;

    for (const inv of invoices) {
      const rate = inv.taxRate !== undefined ? Number(inv.taxRate) : 0.14;
      const net = round2(inv.netTotal);
      const declVat = round2(inv.taxPayable);
      const gross = round2(inv.grossTotal);
      const expectedVat = round2(net * rate);
      const expectedGross = round2(net + declVat);
      let rowStatus = 'OK';

      if (seenNumbers.has(inv.invoiceNo)) {
        rowStatus = 'DUPLICADA';
        issues.push({
          severity: 'CRITICO',
          code: 'FACTURA_DUPLICADA',
          reference: inv.invoiceNo,
          message: `Número de factura duplicado detectado no SAF-T: "${inv.invoiceNo}".`
        });
      }
      seenNumbers.add(inv.invoiceNo);

      if (Math.abs(gross - expectedGross) > 0.05) {
        rowStatus = 'SOMA_INVALIDA';
        issues.push({
          severity: 'CRITICO',
          code: 'TOTAL_BRUTO_DIVERGENTE',
          reference: inv.invoiceNo,
          message: `GrossTotal (${gross}) não corresponde a NetTotal + TaxPayable (${expectedGross}) na factura "${inv.invoiceNo}".`,
          expected: expectedGross,
          declared: gross,
          difference: round2(gross - expectedGross)
        });
      }

      if (Math.abs(declVat - expectedVat) > 0.05) {
        rowStatus = 'IVA_DIVERGENTE';
        issues.push({
          severity: 'CRITICO',
          code: 'IVA_TAXA_DIVERGENTE',
          reference: inv.invoiceNo,
          message: `IVA declarado (${declVat}) diverge da taxa ${(rate * 100).toFixed(0)}% (${expectedVat}) na factura "${inv.invoiceNo}".`,
          expected: expectedVat,
          declared: declVat,
          difference: round2(declVat - expectedVat)
        });
      }

      if (!isValidAngolaTaxId(inv.customerId)) {
        if (rowStatus === 'OK') rowStatus = 'NIF_AVISO';
        issues.push({
          severity: 'AVISO',
          code: 'NIF_CLIENTE_INVALIDO',
          reference: inv.invoiceNo,
          message: `NIF de cliente ausente ou inválido na factura "${inv.invoiceNo}".`
        });
      }

      sumNet = round2(sumNet + net);
      sumExpectedVat = round2(sumExpectedVat + expectedVat);
      sumDeclaredVat = round2(sumDeclaredVat + declVat);
      sumGross = round2(sumGross + gross);

      rows.push({
        invoiceNo: inv.invoiceNo,
        invoiceDate: inv.invoiceDate || '—',
        customerId: inv.customerId || '—',
        netTotal: net,
        taxRatePct: round2(rate * 100),
        expectedVat,
        taxPayable: declVat,
        grossTotal: gross,
        status: rowStatus
      });
    }

    const declaredEntries = input.declaredTotalEntries ?? saftParsed?.declaredEntries;
    if (declaredEntries !== undefined && declaredEntries !== invoices.length) {
      issues.push({
        severity: 'CRITICO',
        code: 'NUMBER_OF_ENTRIES_MISMATCH',
        reference: 'HEADER',
        message: `NumberOfEntries (${declaredEntries}) difere do total de facturas lidas (${invoices.length}).`,
        expected: invoices.length,
        declared: declaredEntries,
        difference: declaredEntries - invoices.length
      });
    }

    const declaredCredit = input.declaredTotalCredit ?? saftParsed?.declaredTotalCredit;
    if (declaredCredit !== undefined && Math.abs(declaredCredit - sumNet) > 0.05) {
      issues.push({
        severity: 'CRITICO',
        code: 'TOTAL_CREDIT_MISMATCH',
        reference: 'HEADER',
        message: `TotalCredit do cabeçalho (${declaredCredit}) diverge da soma NetTotal (${sumNet}).`,
        expected: sumNet,
        declared: declaredCredit,
        difference: round2(declaredCredit - sumNet)
      });
    }

    totals.totalNetSales = sumNet;
    totals.totalVatExpected = sumExpectedVat;
    totals.totalVatDeclared = sumDeclaredVat;
    totals.totalGrossSales = sumGross;
    totals.totalAbsoluteVariance = round2(Math.abs(sumDeclaredVat - sumExpectedVat));
    totals.recordsCount = invoices.length;
  }

  const criticalCount = issues.filter(i => i.severity === 'CRITICO').length;
  const status: FiscalValidationComputation['status'] =
    criticalCount > 0 ? 'CRITICO' : issues.length > 0 ? 'COM_DIVERGENCIAS' : 'CONFORME';

  const computedAt = new Date().toISOString();
  const payloadStr = JSON.stringify({ type, period, totals, issuesCount: issues.length });
  const validationSha256 = `sha256:${createHash('sha256').update(payloadStr, 'utf8').digest('hex')}`;

  return {
    validationType: type,
    companyName,
    companyNif: companyNif || 'Não indicado',
    period,
    currency,
    deadlineDate,
    isLate,
    status,
    rows,
    columns,
    totals,
    issues,
    hitlNotice: 'Submissão no Portal do Contribuinte (AGT) ou Portal INSS exige validação e acção humana obrigatória (HITL).',
    validationSha256,
    computedAt
  };
}

export function buildFiscalValidationMarkdown(id: string, c: FiscalValidationComputation): string {
  const typeLabel =
    c.validationType === 'INSS_PAYROLL'
      ? 'Mapa de Remunerações INSS (3% + 8% = 11%)'
      : c.validationType === 'IRT_PAYROLL'
        ? 'Mapa de Retenção IRT (Tabela Progressiva Angola)'
        : 'Conferência SAF-T (AO) & IVA';

  const lines: string[] = [
    `# Dossier de Validação Fiscal — ${typeLabel}`,
    '',
    `## 1. Identificação e Prazo Legal`,
    `- **Referência:** ${id}`,
    `- **Entidade:** ${c.companyName} (NIF: ${c.companyNif})`,
    `- **Período:** ${c.period}`,
    `- **Prazo Legal de Entrega:** ${c.deadlineDate}${c.isLate ? ' (ULTRAPASSADO)' : ' (Dentro do prazo)'}`,
    `- **Resultado da Auditoria:** **${c.status}** (${c.issues.length} ocorrência(s))`,
    `- **Integridade Determinística:** \`${c.validationSha256}\``,
    '',
    `## 2. Resumo Quantitativo (${c.currency})`,
    '| Indicador | Valor |',
    '|---|---|',
    ...Object.entries(c.totals).map(([k, v]) => `| ${k} | ${k === 'recordsCount' ? v : fmtMoney(v, c.currency)} |`),
    '',
    `## 3. Detalhe Validado`,
    `| ${c.columns.map(col => col.label).join(' | ')} |`,
    `| ${c.columns.map(() => '---').join(' | ')} |`,
    ...c.rows.map(r => `| ${c.columns.map(col => (col.isNumeric ? round2(Number(r[col.key] || 0)).toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(r[col.key] ?? ''))).join(' | ')} |`),
    '',
    `## 4. Ocorrências e Divergências Detectadas (${c.issues.length})`
  ];

  if (c.issues.length === 0) {
    lines.push('Nenhuma divergência detectada. O mapa encontra-se aritmeticamente conforme.');
  } else {
    for (const iss of c.issues) {
      lines.push(`- **[${iss.severity}] ${iss.code}** (${iss.reference}): ${iss.message}`);
    }
  }

  lines.push('', `## 5. Controlo Humano Obrigatório (HITL)`, c.hitlNotice);
  return lines.join('\n');
}

function colLetter(idx: number): string {
  let n = idx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function buildFiscalValidationXlsxBuffer(
  id: string,
  c: FiscalValidationComputation,
  branding: CompanyBrandingConfig
): { buffer: Buffer; fileName: string; mimeType: string; sha256: string; sizeBytes: number } {
  const primary = normalizeHexColor(branding.primaryColor).replace('#', '').toUpperCase();

  const headerCells = c.columns
    .map((col, ci) => `<c r="${colLetter(ci)}3" s="1" t="inlineStr"><is><t>${escapeXml(col.label)}</t></is></c>`)
    .join('');

  const dataRowsXml = c.rows
    .map((row, ri) => {
      const rNum = ri + 4;
      const cells = c.columns
        .map((col, ci) => {
          const ref = `${colLetter(ci)}${rNum}`;
          if (col.isNumeric) {
            return `<c r="${ref}" s="2"><v>${round2(Number(row[col.key] || 0))}</v></c>`;
          }
          return `<c r="${ref}" s="0" t="inlineStr"><is><t>${escapeXml(String(row[col.key] ?? ''))}</t></is></c>`;
        })
        .join('');
      return `<row r="${rNum}">${cells}</row>`;
    })
    .join('');

  const totalRowNum = c.rows.length + 4;
  const totalCells = c.columns
    .map((col, ci) => {
      const ref = `${colLetter(ci)}${totalRowNum}`;
      if (ci === 0) return `<c r="${ref}" s="1" t="inlineStr"><is><t>TOTAL</t></is></c>`;
      if (col.isNumeric && c.rows.length > 0) {
        return `<c r="${ref}" s="3"><f>SUM(${colLetter(ci)}4:${colLetter(ci)}${totalRowNum - 1})</f></c>`;
      }
      return `<c r="${ref}" s="1" t="inlineStr"><is><t></t></is></c>`;
    })
    .join('');

  const sheet1 = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1"><c r="A1" s="1" t="inlineStr"><is><t>${escapeXml(`${branding.companyName} — ${c.validationType} (${c.period})`)}</t></is></c></row>
    <row r="2"><c r="A2" t="inlineStr"><is><t>${escapeXml(`${buildContactLine(branding)} | Ref: ${id} | Estado: ${c.status}`)}</t></is></c></row>
    <row r="3">${headerCells}</row>
    ${dataRowsXml}
    <row r="${totalRowNum}">${totalCells}</row>
  </sheetData>
</worksheet>`;

  const issueRowsXml = c.issues
    .map((iss, ri) => {
      const rNum = ri + 3;
      return `<row r="${rNum}">
        <c r="A${rNum}" t="inlineStr"><is><t>${escapeXml(iss.severity)}</t></is></c>
        <c r="B${rNum}" t="inlineStr"><is><t>${escapeXml(iss.code)}</t></is></c>
        <c r="C${rNum}" t="inlineStr"><is><t>${escapeXml(iss.reference)}</t></is></c>
        <c r="D${rNum}" t="inlineStr"><is><t>${escapeXml(iss.message)}</t></is></c>
        <c r="E${rNum}" s="2"><v>${round2(iss.expected || 0)}</v></c>
        <c r="F${rNum}" s="2"><v>${round2(iss.declared || 0)}</v></c>
      </row>`;
    })
    .join('');

  const sheet2 = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1"><c r="A1" s="1" t="inlineStr"><is><t>Ocorrências e Divergências (${c.issues.length}) — ${escapeXml(formatDatePt(c.computedAt))}</t></is></c></row>
    <row r="2">
      <c r="A2" s="1" t="inlineStr"><is><t>Severidade</t></is></c>
      <c r="B2" s="1" t="inlineStr"><is><t>Código</t></is></c>
      <c r="C2" s="1" t="inlineStr"><is><t>Referência</t></is></c>
      <c r="D2" s="1" t="inlineStr"><is><t>Descrição</t></is></c>
      <c r="E2" s="1" t="inlineStr"><is><t>Esperado</t></is></c>
      <c r="F2" s="1" t="inlineStr"><is><t>Declarado</t></is></c>
    </row>
    ${issueRowsXml}
  </sheetData>
</worksheet>`;

  const chartSeriesEntries = Object.entries(c.totals).filter(([k, v]) => k !== 'recordsCount' && v > 0).slice(0, 6);
  const chartParts = chartSeriesEntries.length > 0
    ? buildXlsxNativeChartParts({
        title: `Resumo ${c.validationType} (${c.currency})`,
        sheetName: 'Resumo_Grafico',
        labelRange: `Resumo_Grafico!$A$1:$A$${chartSeriesEntries.length}`,
        valueRange: `Resumo_Grafico!$B$1:$B$${chartSeriesEntries.length}`,
        brandHex: primary
      })
    : null;

  const sheet3 = chartParts
    ? `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetData>
    ${chartSeriesEntries.map(([k, v], i) => `<row r="${i + 1}"><c r="A${i + 1}" t="inlineStr"><is><t>${escapeXml(k)}</t></is></c><c r="B${i + 1}" s="2"><v>${round2(v)}</v></c></row>`).join('')}
  </sheetData>
  <drawing r:id="rId1"/>
</worksheet>`
    : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Resumo</t></is></c></row></sheetData></worksheet>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="10"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF${primary}"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border/>
    <border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="4" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1"/>
    <xf numFmtId="4" fontId="1" fillId="2" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
  </cellXfs>
</styleSheet>`;

  const entries: Array<{ name: string; data: Buffer | string }> = [
    {
      name: '[Content_Types].xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  ${chartParts ? '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/><Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>' : ''}
</Types>`
    },
    {
      name: '_rels/.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
    },
    {
      name: 'xl/workbook.xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Validacao" sheetId="1" r:id="rId1"/>
    <sheet name="Divergencias" sheetId="2" r:id="rId2"/>
    <sheet name="Resumo_Grafico" sheetId="3" r:id="rId3"/>
  </sheets>
</workbook>`
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
    },
    { name: 'xl/styles.xml', data: stylesXml },
    { name: 'xl/worksheets/sheet1.xml', data: sheet1 },
    { name: 'xl/worksheets/sheet2.xml', data: sheet2 },
    { name: 'xl/worksheets/sheet3.xml', data: sheet3 }
  ];

  if (chartParts) {
    entries.push(
      {
        name: 'xl/worksheets/_rels/sheet3.xml.rels',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>
</Relationships>`
      },
      { name: 'xl/drawings/drawing1.xml', data: chartParts.drawingXml },
      { name: 'xl/drawings/_rels/drawing1.xml.rels', data: chartParts.drawingRelsXml },
      { name: 'xl/charts/chart1.xml', data: chartParts.chartXml }
    );
  }

  const buffer = buildZipArchive(entries);
  const sha256 = `sha256:${createHash('sha256').update(buffer).digest('hex')}`;
  return {
    buffer,
    fileName: `validacao_${c.validationType.toLowerCase()}_${c.period}.xlsx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    sha256,
    sizeBytes: buffer.length
  };
}
