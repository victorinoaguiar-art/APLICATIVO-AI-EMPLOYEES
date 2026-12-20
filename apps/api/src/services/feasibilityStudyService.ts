import { createHash } from 'node:crypto';
import {
  buildContactLine,
  buildZipArchive,
  CompanyBrandingConfig,
  escapeXml,
  normalizeHexColor
} from './documentExportService.js';

export interface CapexItemInput {
  name: string;
  category: string;
  amount: number;
  usefulLifeYears: number;
}

export interface RevenueStreamInput {
  name: string;
  unitPrice: number;
  initialAnnualUnits: number;
  annualGrowthRate: number; // ex.: 0.08
  variableCostRatio: number; // ex.: 0.35
}

export interface FeasibilityFinancingInput {
  equityAmount: number;
  loanAmount: number;
  annualInterestRate: number; // ex.: 0.16
  loanTermYears: number;
  gracePeriodYears?: number;
}

export interface FeasibilityOpexInput {
  fixedMonthlyOpex: number;
  monthlyPayrollGross: number;
  annualOpexInflation?: number;
}

export interface FeasibilityStudyInput {
  projectName: string;
  sector?: string;
  location?: string;
  currency?: string;
  horizonYears?: number; // 3, 5 ou 10
  discountRate?: number; // TMA / WACC
  corporateTaxRate?: number; // Imposto Industrial (default 0.25)
  inssEmployerRate?: number; // default 0.08
  workingCapital?: number;
  capexItems: CapexItemInput[];
  financing: FeasibilityFinancingInput;
  revenueStreams: RevenueStreamInput[];
  opex: FeasibilityOpexInput;
}

export interface DebtScheduleYear {
  year: number;
  openingBalance: number;
  interest: number;
  principal: number;
  totalPayment: number;
  closingBalance: number;
}

export interface ProjectionYearRow {
  year: number;
  revenue: number;
  variableCosts: number;
  grossMargin: number;
  fixedOpex: number;
  payrollWithInss: number;
  ebitda: number;
  ebitdaMarginPct: number;
  depreciation: number;
  ebit: number;
  interest: number;
  ebt: number;
  corporateTax: number;
  netIncome: number;
  freeCashFlow: number;
  cumulativeFcf: number;
  discountedFcf: number;
  cumulativeDiscountedFcf: number;
  debtService: number;
  dscr: number | null;
}

export interface FeasibilityIndicators {
  totalCapex: number;
  workingCapital: number;
  totalInvestment: number;
  npv: number;
  irr: number | null;
  profitabilityIndex: number;
  simplePaybackYears: number | null;
  simplePaybackLabel: string;
  discountedPaybackYears: number | null;
  discountedPaybackLabel: string;
  breakEvenRevenueYear1: number;
  breakEvenPctYear1: number;
  minDscr: number | null;
  avgDscr: number | null;
  verdict: 'VIAVEL' | 'VIAVEL_COM_RESSALVAS' | 'INVIAVEL';
  verdictReason: string;
}

export interface FeasibilityScenarioRow {
  scenario: 'BASE' | 'OPTIMISTA' | 'PESSIMISTA';
  description: string;
  npv: number;
  irr: number | null;
  simplePaybackLabel: string;
  minDscr: number | null;
  verdict: 'VIAVEL' | 'VIAVEL_COM_RESSALVAS' | 'INVIAVEL';
}

export interface FeasibilityStudyComputation {
  projectName: string;
  sector: string;
  location: string;
  currency: string;
  horizonYears: number;
  discountRate: number;
  corporateTaxRate: number;
  inssEmployerRate: number;
  capexItems: Array<CapexItemInput & { annualDepreciation: number }>;
  financing: FeasibilityFinancingInput;
  debtSchedule: DebtScheduleYear[];
  projections: ProjectionYearRow[];
  indicators: FeasibilityIndicators;
  scenarios: FeasibilityScenarioRow[];
  calculationSha256: string;
  computedAt: string;
}

const r2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;
const fmtMoney = (n: number, cur: string): string =>
  `${r2(n).toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;

function formatPayback(years: number | null, horizon: number): string {
  if (years === null || !Number.isFinite(years) || years > horizon) {
    return `Superior a ${horizon} anos`;
  }
  const wholeYears = Math.floor(years);
  const months = Math.round((years - wholeYears) * 12);
  if (months === 12) return `${wholeYears + 1} ano(s)`;
  return `${wholeYears} ano(s) e ${months} mês(es)`;
}

function calcNpv(rate: number, cashFlows: number[]): number {
  let sum = 0;
  for (let t = 0; t < cashFlows.length; t++) {
    sum += cashFlows[t] / Math.pow(1 + rate, t);
  }
  return r2(sum);
}

function calcIrr(cashFlows: number[]): number | null {
  const hasPos = cashFlows.some(v => v > 0);
  const hasNeg = cashFlows.some(v => v < 0);
  if (!hasPos || !hasNeg) return null;

  let lo = -0.95;
  let hi = 5.0;
  const f = (r: number) => cashFlows.reduce((acc, cf, t) => acc + cf / Math.pow(1 + r, t), 0);
  let fLo = f(lo);
  let fHi = f(hi);
  if (fLo * fHi > 0) {
    hi = 15.0;
    fHi = f(hi);
    if (fLo * fHi > 0) return null;
  }

  for (let iter = 0; iter < 120; iter++) {
    const mid = (lo + hi) / 2;
    const fMid = f(mid);
    if (Math.abs(fMid) < 1e-6 || (hi - lo) < 1e-7) {
      return Math.round(mid * 10000) / 10000;
    }
    if (fLo * fMid <= 0) {
      hi = mid;
      fHi = fMid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return Math.round(((lo + hi) / 2) * 10000) / 10000;
}

function buildDebtSchedule(fin: FeasibilityFinancingInput, horizon: number, interestDelta = 0): DebtScheduleYear[] {
  const principalTotal = Math.max(0, Number(fin.loanAmount) || 0);
  const term = Math.max(0, Math.round(Number(fin.loanTermYears) || 0));
  const grace = Math.max(0, Math.min(Math.round(Number(fin.gracePeriodYears) || 0), Math.max(0, term - 1)));
  const rate = Math.max(0, (Number(fin.annualInterestRate) || 0) + interestDelta);

  const schedule: DebtScheduleYear[] = [];
  if (principalTotal <= 0 || term <= 0) return schedule;

  const amortYears = Math.max(1, term - grace);
  const pmt = rate > 0
    ? (principalTotal * rate) / (1 - Math.pow(1 + rate, -amortYears))
    : principalTotal / amortYears;

  let balance = principalTotal;
  const maxYears = Math.max(horizon, term);
  for (let y = 1; y <= maxYears; y++) {
    if (balance <= 0.01) break;
    const opening = r2(balance);
    const interest = r2(opening * rate);
    let principal = 0;
    let totalPayment = 0;
    if (y <= grace) {
      principal = 0;
      totalPayment = interest;
    } else {
      principal = r2(Math.min(opening, Math.max(0, pmt - interest)));
      if (y === term) principal = opening;
      totalPayment = r2(principal + interest);
    }
    balance = r2(Math.max(0, opening - principal));
    schedule.push({ year: y, openingBalance: opening, interest, principal, totalPayment, closingBalance: balance });
  }
  return schedule;
}

function runCoreModel(
  input: FeasibilityStudyInput,
  revenueFactor: number,
  costFactor: number,
  interestDelta: number
): {
  capexItems: Array<CapexItemInput & { annualDepreciation: number }>;
  debtSchedule: DebtScheduleYear[];
  projections: ProjectionYearRow[];
  indicators: FeasibilityIndicators;
} {
  const horizon = Math.min(10, Math.max(3, Math.round(Number(input.horizonYears) || 5)));
  const discountRate = Math.max(0.01, Math.min(Number(input.discountRate ?? 0.18), 0.9));
  const taxRate = Math.max(0, Math.min(Number(input.corporateTaxRate ?? 0.25), 0.6));
  const inssEr = Math.max(0, Math.min(Number(input.inssEmployerRate ?? 0.08), 0.3));
  const workingCapital = Math.max(0, Number(input.workingCapital) || 0);

  const capexItems = input.capexItems.map(item => {
    const life = Math.max(1, Number(item.usefulLifeYears) || 5);
    const amt = Math.max(0, Number(item.amount) || 0);
    return { ...item, amount: r2(amt), usefulLifeYears: life, annualDepreciation: r2(amt / life) };
  });
  const totalCapex = r2(capexItems.reduce((s, c) => s + c.amount, 0));
  const totalInvestment = r2(totalCapex + workingCapital);
  const debtSchedule = buildDebtSchedule(input.financing, horizon, interestDelta);
  const debtByYear = new Map(debtSchedule.map(d => [d.year, d]));

  const opexInflation = Number(input.opex.annualOpexInflation ?? 0.05);
  const projections: ProjectionYearRow[] = [];
  const cashFlows: number[] = [-totalInvestment];

  let cumFcf = -totalInvestment;
  let cumDiscFcf = -totalInvestment;
  let simplePayback: number | null = null;
  let discPayback: number | null = null;
  const dscrValues: number[] = [];

  for (let y = 1; y <= horizon; y++) {
    let revenue = 0;
    let variableCosts = 0;
    for (const s of input.revenueStreams) {
      const units = s.initialAnnualUnits * Math.pow(1 + (s.annualGrowthRate || 0), y - 1);
      const rev = units * s.unitPrice * revenueFactor;
      revenue += rev;
      variableCosts += rev * Math.min(0.98, Math.max(0, s.variableCostRatio * costFactor));
    }
    revenue = r2(revenue);
    variableCosts = r2(variableCosts);
    const grossMargin = r2(revenue - variableCosts);

    const infl = Math.pow(1 + opexInflation, y - 1);
    const fixedOpex = r2(Math.max(0, input.opex.fixedMonthlyOpex) * 12 * infl * costFactor);
    const payrollWithInss = r2(Math.max(0, input.opex.monthlyPayrollGross) * 12 * (1 + inssEr) * infl * costFactor);
    const ebitda = r2(grossMargin - fixedOpex - payrollWithInss);
    const ebitdaMarginPct = revenue > 0 ? r2((ebitda / revenue) * 100) : 0;

    let depreciation = 0;
    for (const c of capexItems) {
      if (y <= c.usefulLifeYears) depreciation += c.annualDepreciation;
    }
    depreciation = r2(depreciation);
    const ebit = r2(ebitda - depreciation);
    const debt = debtByYear.get(y);
    const interest = debt ? debt.interest : 0;
    const ebt = r2(ebit - interest);
    const corporateTax = ebt > 0 ? r2(ebt * taxRate) : 0;
    const netIncome = r2(ebt - corporateTax);

    // FCF do projecto (unlevered) com recuperação do fundo de maneio no último ano
    const wcRecovery = y === horizon ? workingCapital : 0;
    const ebitTax = ebit > 0 ? ebit * taxRate : 0;
    const freeCashFlow = r2(ebit - ebitTax + depreciation + wcRecovery);
    cashFlows.push(freeCashFlow);

    const prevCum = cumFcf;
    cumFcf = r2(cumFcf + freeCashFlow);
    if (simplePayback === null && cumFcf >= 0 && freeCashFlow > 0) {
      simplePayback = r2((y - 1) + Math.abs(prevCum) / freeCashFlow);
    }

    const discFcf = r2(freeCashFlow / Math.pow(1 + discountRate, y));
    const prevDiscCum = cumDiscFcf;
    cumDiscFcf = r2(cumDiscFcf + discFcf);
    if (discPayback === null && cumDiscFcf >= 0 && discFcf > 0) {
      discPayback = r2((y - 1) + Math.abs(prevDiscCum) / discFcf);
    }

    const debtService = debt ? debt.totalPayment : 0;
    const dscr = debtService > 0 ? r2((ebitda - corporateTax) / debtService) : null;
    if (dscr !== null) dscrValues.push(dscr);

    projections.push({
      year: y,
      revenue,
      variableCosts,
      grossMargin,
      fixedOpex,
      payrollWithInss,
      ebitda,
      ebitdaMarginPct,
      depreciation,
      ebit,
      interest,
      ebt,
      corporateTax,
      netIncome,
      freeCashFlow,
      cumulativeFcf: cumFcf,
      discountedFcf: discFcf,
      cumulativeDiscountedFcf: cumDiscFcf,
      debtService,
      dscr
    });
  }

  const npv = calcNpv(discountRate, cashFlows);
  const irr = calcIrr(cashFlows);
  const profitabilityIndex = totalInvestment > 0 ? r2((npv + totalInvestment) / totalInvestment) : 0;

  const y1 = projections[0];
  const fixedYear1 = y1 ? r2(y1.fixedOpex + y1.payrollWithInss + y1.depreciation) : 0;
  const cmRatioYear1 = y1 && y1.revenue > 0 ? y1.grossMargin / y1.revenue : 0;
  const breakEvenRevenueYear1 = cmRatioYear1 > 0.01 ? r2(fixedYear1 / cmRatioYear1) : 0;
  const breakEvenPctYear1 = y1 && y1.revenue > 0 ? r2((breakEvenRevenueYear1 / y1.revenue) * 100) : 0;

  const minDscr = dscrValues.length > 0 ? Math.min(...dscrValues) : null;
  const avgDscr = dscrValues.length > 0 ? r2(dscrValues.reduce((s, v) => s + v, 0) / dscrValues.length) : null;

  let verdict: FeasibilityIndicators['verdict'];
  let verdictReason: string;
  if (npv <= 0 || (irr !== null && irr < discountRate)) {
    verdict = 'INVIAVEL';
    verdictReason = 'VAL negativo ou TIR inferior à taxa de desconto (TMA) exigida.';
  } else if (minDscr !== null && minDscr < 1.2) {
    verdict = 'VIAVEL_COM_RESSALVAS';
    verdictReason = `Projecto gera valor (VAL > 0), mas o DSCR mínimo (${minDscr.toFixed(2)}x) está abaixo do limite bancário típico (1.20x).`;
  } else {
    verdict = 'VIAVEL';
    verdictReason = 'Projecto cria valor económico (VAL > 0, TIR > TMA) com cobertura adequada do serviço da dívida.';
  }

  return {
    capexItems,
    debtSchedule,
    projections,
    indicators: {
      totalCapex,
      workingCapital,
      totalInvestment,
      npv,
      irr,
      profitabilityIndex,
      simplePaybackYears: simplePayback,
      simplePaybackLabel: formatPayback(simplePayback, horizon),
      discountedPaybackYears: discPayback,
      discountedPaybackLabel: formatPayback(discPayback, horizon),
      breakEvenRevenueYear1,
      breakEvenPctYear1,
      minDscr,
      avgDscr,
      verdict,
      verdictReason
    }
  };
}

export function computeFeasibilityStudy(input: FeasibilityStudyInput): FeasibilityStudyComputation {
  const projectName = String(input.projectName || '').trim();
  if (!projectName) throw new Error('Indique o nome do projecto.');
  if (!Array.isArray(input.capexItems) || input.capexItems.length === 0) {
    throw new Error('Adicione pelo menos 1 item de investimento (CAPEX).');
  }
  if (!Array.isArray(input.revenueStreams) || input.revenueStreams.length === 0) {
    throw new Error('Adicione pelo menos 1 linha de receita.');
  }

  const horizonYears = Math.min(10, Math.max(3, Math.round(Number(input.horizonYears) || 5)));
  const currency = String(input.currency || 'AOA').trim().toUpperCase();
  const discountRate = Math.max(0.01, Math.min(Number(input.discountRate ?? 0.18), 0.9));
  const corporateTaxRate = Math.max(0, Math.min(Number(input.corporateTaxRate ?? 0.25), 0.6));
  const inssEmployerRate = Math.max(0, Math.min(Number(input.inssEmployerRate ?? 0.08), 0.3));

  const base = runCoreModel(input, 1.0, 1.0, 0);
  const opt = runCoreModel(input, 1.15, 0.95, 0);
  const pess = runCoreModel(input, 0.80, 1.15, 0.03);

  const scenarios: FeasibilityScenarioRow[] = [
    {
      scenario: 'BASE',
      description: 'Pressupostos centrais declarados',
      npv: base.indicators.npv,
      irr: base.indicators.irr,
      simplePaybackLabel: base.indicators.simplePaybackLabel,
      minDscr: base.indicators.minDscr,
      verdict: base.indicators.verdict
    },
    {
      scenario: 'OPTIMISTA',
      description: 'Receitas +15% e custos -5%',
      npv: opt.indicators.npv,
      irr: opt.indicators.irr,
      simplePaybackLabel: opt.indicators.simplePaybackLabel,
      minDscr: opt.indicators.minDscr,
      verdict: opt.indicators.verdict
    },
    {
      scenario: 'PESSIMISTA',
      description: 'Receitas -20%, custos +15%, juro +3 p.p.',
      npv: pess.indicators.npv,
      irr: pess.indicators.irr,
      simplePaybackLabel: pess.indicators.simplePaybackLabel,
      minDscr: pess.indicators.minDscr,
      verdict: pess.indicators.verdict
    }
  ];

  const calculationSha256 = `sha256:${createHash('sha256').update(JSON.stringify({ projectName, horizonYears, npv: base.indicators.npv, irr: base.indicators.irr })).digest('hex')}`;

  return {
    projectName,
    sector: String(input.sector || 'Serviços & Indústria'),
    location: String(input.location || 'Luanda, Angola'),
    currency,
    horizonYears,
    discountRate,
    corporateTaxRate,
    inssEmployerRate,
    capexItems: base.capexItems,
    financing: input.financing,
    debtSchedule: base.debtSchedule,
    projections: base.projections,
    indicators: base.indicators,
    scenarios,
    calculationSha256,
    computedAt: new Date().toISOString()
  };
}

export function buildFeasibilityMarkdown(id: string, c: FeasibilityStudyComputation): string {
  const ind = c.indicators;
  const irrLabel = ind.irr !== null ? `${(ind.irr * 100).toFixed(2)}%` : 'N/A';
  const lines = [
    `# Estudo de Viabilidade Económico-Financeira (EVEF) — ${c.projectName}`,
    '',
    '## 1. Resumo Executivo e Veredicto Bancário',
    `- **Referência:** ${id}`,
    `- **Sector / Localização:** ${c.sector} · ${c.location}`,
    `- **Horizonte:** ${c.horizonYears} anos · **TMA:** ${(c.discountRate * 100).toFixed(1)}% · **Imposto Industrial:** ${(c.corporateTaxRate * 100).toFixed(0)}%`,
    `- **Investimento Total:** ${fmtMoney(ind.totalInvestment, c.currency)} (CAPEX: ${fmtMoney(ind.totalCapex, c.currency)} + Fundo de Maneio: ${fmtMoney(ind.workingCapital, c.currency)})`,
    `- **Veredicto:** **${ind.verdict}** — ${ind.verdictReason}`,
    `- **Integridade Determinística:** \`${c.calculationSha256}\``,
    '',
    '## 2. Indicadores de Rentabilidade e Bancabilidade',
    '| Indicador | Resultado |',
    '|---|---|',
    `| VAL (NPV) | ${fmtMoney(ind.npv, c.currency)} |`,
    `| TIR (IRR) | ${irrLabel} |`,
    `| Índice de Rentabilidade (IR) | ${ind.profitabilityIndex.toFixed(2)}x |`,
    `| Payback Simples | ${ind.simplePaybackLabel} |`,
    `| Payback Descontado | ${ind.discountedPaybackLabel} |`,
    `| Ponto de Equilíbrio (Ano 1) | ${fmtMoney(ind.breakEvenRevenueYear1, c.currency)} (${ind.breakEvenPctYear1}%) |`,
    `| DSCR Mínimo / Médio | ${ind.minDscr !== null ? `${ind.minDscr.toFixed(2)}x / ${ind.avgDscr?.toFixed(2)}x` : 'Sem dívida'} |`,
    '',
    '## 3. Demonstração de Resultados e Fluxo de Caixa Livre',
    '| Ano | Receita | EBITDA | Margem | Imposto Ind. | Res. Líquido | FCF | DSCR |',
    '|---|---|---|---|---|---|---|---|',
    ...c.projections.map(p =>
      `| Ano ${p.year} | ${r2(p.revenue).toLocaleString('pt-PT')} | ${r2(p.ebitda).toLocaleString('pt-PT')} | ${p.ebitdaMarginPct}% | ${r2(p.corporateTax).toLocaleString('pt-PT')} | ${r2(p.netIncome).toLocaleString('pt-PT')} | ${r2(p.freeCashFlow).toLocaleString('pt-PT')} | ${p.dscr !== null ? `${p.dscr.toFixed(2)}x` : '—'} |`
    ),
    '',
    '## 4. Análise de Cenários e Sensibilidade',
    '| Cenário | Pressuposto | VAL (NPV) | TIR (IRR) | Payback | DSCR Mín. | Veredicto |',
    '|---|---|---|---|---|---|---|',
    ...c.scenarios.map(s =>
      `| ${s.scenario} | ${s.description} | ${fmtMoney(s.npv, c.currency)} | ${s.irr !== null ? `${(s.irr * 100).toFixed(2)}%` : 'N/A'} | ${s.simplePaybackLabel} | ${s.minDscr !== null ? `${s.minDscr.toFixed(2)}x` : '—'} | ${s.verdict} |`
    )
  ];

  if (c.debtSchedule.length > 0) {
    lines.push(
      '',
      '## 5. Plano de Serviço da Dívida',
      '| Ano | Saldo Inicial | Juros | Amortização | Prestação Total | Saldo Final |',
      '|---|---|---|---|---|---|',
      ...c.debtSchedule.map(d =>
        `| Ano ${d.year} | ${r2(d.openingBalance).toLocaleString('pt-PT')} | ${r2(d.interest).toLocaleString('pt-PT')} | ${r2(d.principal).toLocaleString('pt-PT')} | ${r2(d.totalPayment).toLocaleString('pt-PT')} | ${r2(d.closingBalance).toLocaleString('pt-PT')} |`
      )
    );
  }

  return lines.join('\n');
}

export function buildFeasibilityAiPromptContext(id: string, c: FeasibilityStudyComputation): string {
  return [
    'UTILIZE RIGOROSAMENTE OS NÚMEROS DETERMINÍSTICOS ABAIXO (ZERO ALTERAÇÕES ARITMÉTICAS):',
    buildFeasibilityMarkdown(id, c),
    '',
    'Redija uma análise estratégica, de mercado, operacional, de riscos e recomendações para investidores e banca comercial em Português claro e executivo.'
  ].join('\n');
}

function colRef(colIdx: number, row: number): string {
  return `${String.fromCharCode(65 + colIdx)}${row}`;
}

export function buildFeasibilityXlsxBuffer(
  id: string,
  c: FeasibilityStudyComputation,
  branding: CompanyBrandingConfig
): { buffer: Buffer; fileName: string; mimeType: string; sha256: string; sizeBytes: number } {
  const accent = normalizeHexColor(branding.primaryColor).replace('#', '').toUpperCase();
  const sHdr = (r: number, cols: string[]) =>
    `<row r="${r}">${cols.map((t, i) => `<c r="${colRef(i, r)}" s="1" t="inlineStr"><is><t>${escapeXml(t)}</t></is></c>`).join('')}</row>`;
  const sTxt = (r: number, vals: Array<string | number>) =>
    `<row r="${r}">${vals.map((v, i) => (typeof v === 'number' ? `<c r="${colRef(i, r)}" s="2"><v>${r2(v)}</v></c>` : `<c r="${colRef(i, r)}" t="inlineStr"><is><t>${escapeXml(v)}</t></is></c>`)).join('')}</row>`;

  const sheet1 = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
    ${sHdr(1, [branding.companyName, `EVEF — ${c.projectName}`])}
    ${sTxt(2, ['Referencia', id])}
    ${sTxt(3, ['Contactos', buildContactLine(branding)])}
    ${sTxt(4, ['Moeda', c.currency])}
    ${sTxt(5, ['Horizonte (anos)', c.horizonYears])}
    ${sTxt(6, ['TMA (taxa desconto)', c.discountRate])}
    ${sTxt(7, ['Imposto Industrial', c.corporateTaxRate])}
    ${sTxt(8, ['INSS Patronal', c.inssEmployerRate])}
    ${sTxt(9, ['Investimento Total', c.indicators.totalInvestment])}
    ${sTxt(10, ['Veredicto', c.indicators.verdict])}
  </sheetData></worksheet>`;

  const capRows = c.capexItems.map((it, i) => sTxt(3 + i, [it.name, it.category, it.amount, it.usefulLifeYears, it.annualDepreciation])).join('');
  const capTotRow = 3 + c.capexItems.length;
  const debtStart = capTotRow + 3;
  const debtRows = c.debtSchedule.map((d, i) => sTxt(debtStart + i, [`Ano ${d.year}`, d.openingBalance, d.interest, d.principal, d.totalPayment, d.closingBalance])).join('');
  const sheet2 = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
    ${sHdr(1, ['CAPEX e Depreciacoes'])}
    ${sHdr(2, ['Item', 'Categoria', 'Valor', 'Vida Util', 'Deprec. Anual'])}
    ${capRows}
    <row r="${capTotRow}"><c r="A${capTotRow}" s="1" t="inlineStr"><is><t>TOTAL CAPEX</t></is></c><c r="C${capTotRow}" s="3"><f>SUM(C3:C${capTotRow - 1})</f></c><c r="E${capTotRow}" s="3"><f>SUM(E3:E${capTotRow - 1})</f></c></row>
    ${sHdr(debtStart - 1, ['Ano', 'Saldo Inicial', 'Juros', 'Amortizacao', 'Prestacao', 'Saldo Final'])}
    ${debtRows}
  </sheetData></worksheet>`;

  const drRows = c.projections.map((p, i) =>
    sTxt(2 + i, [`Ano ${p.year}`, p.revenue, p.variableCosts, p.grossMargin, p.fixedOpex, p.payrollWithInss, p.ebitda, p.depreciation, p.ebit, p.interest, p.corporateTax, p.netIncome])
  ).join('');
  const drTot = 2 + c.projections.length;
  const sheet3 = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
    ${sHdr(1, ['Ano', 'Receita', 'Custos Var.', 'Margem Bruta', 'OPEX Fixo', 'Pessoal+INSS', 'EBITDA', 'Deprec.', 'EBIT', 'Juros', 'Imposto Ind.', 'Res. Liquido'])}
    ${drRows}
    <row r="${drTot}"><c r="A${drTot}" s="1" t="inlineStr"><is><t>TOTAL</t></is></c><c r="B${drTot}" s="3"><f>SUM(B2:B${drTot - 1})</f></c><c r="G${drTot}" s="3"><f>SUM(G2:G${drTot - 1})</f></c><c r="L${drTot}" s="3"><f>SUM(L2:L${drTot - 1})</f></c></row>
  </sheetData></worksheet>`;

  const cfYear0 = `<row r="2"><c r="A2" t="inlineStr"><is><t>Ano 0</t></is></c><c r="B2" s="2"><v>${-c.indicators.totalInvestment}</v></c><c r="C2" s="2"><v>${-c.indicators.totalInvestment}</v></c><c r="D2" s="2"><v>${-c.indicators.totalInvestment}</v></c><c r="E2" s="2"><v>${-c.indicators.totalInvestment}</v></c><c r="F2" s="2"><v>0</v></c></row>`;
  const cfRows = c.projections.map((p, i) =>
    sTxt(3 + i, [`Ano ${p.year}`, p.freeCashFlow, p.cumulativeFcf, p.discountedFcf, p.cumulativeDiscountedFcf, p.dscr ?? 0])
  ).join('');
  const lastCfRow = 2 + c.projections.length;
  const kpiStart = lastCfRow + 2;
  const sheet4 = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
    ${sHdr(1, ['Ano', 'FCF', 'FCF Acum.', 'FCF Desc.', 'FCF Desc. Acum.', 'DSCR'])}
    ${cfYear0}
    ${cfRows}
    <row r="${kpiStart}"><c r="A${kpiStart}" s="1" t="inlineStr"><is><t>VAL (NPV)</t></is></c><c r="B${kpiStart}" s="3"><f>B2+NPV(Pressupostos!B6,B3:B${lastCfRow})</f></c></row>
    <row r="${kpiStart + 1}"><c r="A${kpiStart + 1}" s="1" t="inlineStr"><is><t>TIR (IRR)</t></is></c><c r="B${kpiStart + 1}" s="3"><f>IRR(B2:B${lastCfRow})</f></c></row>
    ${sTxt(kpiStart + 2, ['Payback Simples', c.indicators.simplePaybackLabel])}
    ${sTxt(kpiStart + 3, ['Payback Descontado', c.indicators.discountedPaybackLabel])}
    ${sTxt(kpiStart + 4, ['Break-Even Ano 1', c.indicators.breakEvenRevenueYear1])}
  </sheetData></worksheet>`;

  const scRows = c.scenarios.map((s, i) =>
    sTxt(2 + i, [s.scenario, s.description, s.npv, s.irr !== null ? r2(s.irr * 100) : 0, s.simplePaybackLabel, s.minDscr ?? 0, s.verdict])
  ).join('');
  const sheet5 = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
    ${sHdr(1, ['Cenario', 'Descricao', 'VAL', 'TIR %', 'Payback', 'DSCR Min.', 'Veredicto'])}
    ${scRows}
  </sheetData></worksheet>`;

  const styles = `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="10"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF${accent}"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="4" applyNumberFormat="1"/><xf numFmtId="4" fontId="1" fillId="2" applyNumberFormat="1" applyFont="1" applyFill="1"/></cellXfs></styleSheet>`;

  const buffer = buildZipArchive([
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet4.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet5.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>` },
    { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Pressupostos" sheetId="1" r:id="rId1"/><sheet name="CAPEX_Divida" sheetId="2" r:id="rId2"/><sheet name="DR_Projecao" sheetId="3" r:id="rId3"/><sheet name="FluxoCaixa_VAL_TIR" sheetId="4" r:id="rId4"/><sheet name="Sensibilidade" sheetId="5" r:id="rId5"/></sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet4.xml"/><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet5.xml"/><Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: styles },
    { name: 'xl/worksheets/sheet1.xml', data: sheet1 },
    { name: 'xl/worksheets/sheet2.xml', data: sheet2 },
    { name: 'xl/worksheets/sheet3.xml', data: sheet3 },
    { name: 'xl/worksheets/sheet4.xml', data: sheet4 },
    { name: 'xl/worksheets/sheet5.xml', data: sheet5 }
  ]);

  const sha256 = `sha256:${createHash('sha256').update(buffer).digest('hex')}`;
  return {
    buffer,
    fileName: `estudo_viabilidade_${id}.xlsx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    sha256,
    sizeBytes: buffer.length
  };
}
