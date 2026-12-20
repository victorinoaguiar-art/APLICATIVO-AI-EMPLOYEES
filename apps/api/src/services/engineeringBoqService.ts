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

export interface BoqLineItemInput {
  code: string;
  chapter: string;
  description: string;
  unit: string;
  contractQty: number;
  unitPrice: number;
  previousMeasuredQty?: number;
  currentMeasuredQty?: number;
}

export interface CurveSPeriodInput {
  period: string;
  plannedValue: number;
  actualValue: number;
}

export interface EngineeringBoqInput {
  projectName: string;
  contractRef?: string;
  contractorName?: string;
  location?: string;
  currency?: string;
  measurementNumber?: number;
  measurementPeriod?: string;
  vatRate?: number;
  retentionRate?: number;
  advanceRecoveryRate?: number;
  items: BoqLineItemInput[];
  schedule?: CurveSPeriodInput[];
}

export type BoqDeviationStatus = 'EXCEDIDO' | 'CONCLUIDO' | 'EM_CURSO' | 'NAO_INICIADO';

export interface ComputedBoqItem {
  code: string;
  chapter: string;
  description: string;
  unit: string;
  contractQty: number;
  unitPrice: number;
  contractAmount: number;
  previousMeasuredQty: number;
  previousAmount: number;
  currentMeasuredQty: number;
  currentAmount: number;
  cumulativeQty: number;
  cumulativeAmount: number;
  balanceQty: number;
  balanceAmount: number;
  executionPct: number;
  deviationStatus: BoqDeviationStatus;
  overrunAmount: number;
}

export interface BoqChapterSummary {
  chapter: string;
  itemsCount: number;
  contractAmount: number;
  previousAmount: number;
  currentAmount: number;
  cumulativeAmount: number;
  balanceAmount: number;
  executionPct: number;
  overrunAmount: number;
}

export interface ComputedCurveSRow {
  period: string;
  plannedValue: number;
  actualValue: number;
  plannedCumulative: number;
  actualCumulative: number;
  plannedCumPct: number;
  actualCumPct: number;
  varianceValue: number;
  spi: number;
}

export interface EngineeringBoqComputation {
  projectName: string;
  contractRef: string;
  contractorName: string;
  location: string;
  currency: string;
  measurementNumber: number;
  measurementPeriod: string;
  items: ComputedBoqItem[];
  chapters: BoqChapterSummary[];
  overrunItems: ComputedBoqItem[];
  totals: {
    totalContract: number;
    totalPrevious: number;
    totalCurrent: number;
    totalCumulative: number;
    totalBalance: number;
    physicalExecutionPct: number;
    totalOverrunAmount: number;
    overrunItemsCount: number;
  };
  financials: {
    vatRate: number;
    vatAmount: number;
    grossCurrentWithVat: number;
    retentionRate: number;
    retentionAmount: number;
    advanceRecoveryRate: number;
    advanceRecoveryAmount: number;
    netPayableCurrent: number;
  };
  curveS: ComputedCurveSRow[];
  calculationSha256: string;
  computedAt: string;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function round4(n: number): number {
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

function assertNonNegativeFinite(val: unknown, field: string, rowIdx: number): number {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error(`Item #${rowIdx + 1}: '${field}' deve ser um número finito não negativo.`);
  }
  return num;
}

function normalizeRate(val: unknown, defaultRate: number, field: string): number {
  if (val === undefined || val === null || val === '') return defaultRate;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0 || num > 1) {
    throw new Error(`Taxa '${field}' deve estar entre 0 e 1 (ex: 0.14 para 14%).`);
  }
  return round4(num);
}

export function computeEngineeringBoq(input: EngineeringBoqInput): EngineeringBoqComputation {
  const projectName = typeof input?.projectName === 'string' ? input.projectName.trim() : '';
  if (!projectName) {
    throw new Error('projectName é obrigatório.');
  }
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error('items deve conter pelo menos 1 artigo do Mapa de Quantidades (BOQ).');
  }
  if (input.items.length > 200) {
    throw new Error('Máximo de 200 artigos por Auto de Medição.');
  }

  const currency = typeof input.currency === 'string' && input.currency.trim()
    ? input.currency.trim().toUpperCase().slice(0, 8)
    : 'AOA';
  const contractRef = typeof input.contractRef === 'string' && input.contractRef.trim()
    ? input.contractRef.trim().slice(0, 80)
    : 'SEM-REF';
  const contractorName = typeof input.contractorName === 'string' && input.contractorName.trim()
    ? input.contractorName.trim().slice(0, 120)
    : 'Não especificado';
  const location = typeof input.location === 'string' && input.location.trim()
    ? input.location.trim().slice(0, 120)
    : 'Luanda, Angola';
  const measurementNumber = Number.isFinite(Number(input.measurementNumber)) && Number(input.measurementNumber) >= 1
    ? Math.round(Number(input.measurementNumber))
    : 1;
  const measurementPeriod = typeof input.measurementPeriod === 'string' && input.measurementPeriod.trim()
    ? input.measurementPeriod.trim().slice(0, 60)
    : new Date().toISOString().slice(0, 7);

  const items: ComputedBoqItem[] = input.items.map((raw, idx) => {
    const code = typeof raw?.code === 'string' && raw.code.trim() ? raw.code.trim().slice(0, 32) : `ART-${idx + 1}`;
    const chapter = typeof raw?.chapter === 'string' && raw.chapter.trim() ? raw.chapter.trim().slice(0, 80) : 'Geral';
    const description = typeof raw?.description === 'string' && raw.description.trim() ? raw.description.trim().slice(0, 240) : '';
    if (!description) {
      throw new Error(`Item #${idx + 1} (${code}): 'description' é obrigatório.`);
    }
    const unit = typeof raw?.unit === 'string' && raw.unit.trim() ? raw.unit.trim().slice(0, 16) : 'un';

    const contractQty = assertNonNegativeFinite(raw.contractQty, 'contractQty', idx);
    const unitPrice = assertNonNegativeFinite(raw.unitPrice, 'unitPrice', idx);
    const previousMeasuredQty = assertNonNegativeFinite(raw.previousMeasuredQty, 'previousMeasuredQty', idx);
    const currentMeasuredQty = assertNonNegativeFinite(raw.currentMeasuredQty, 'currentMeasuredQty', idx);

    const contractAmount = round2(contractQty * unitPrice);
    const previousAmount = round2(previousMeasuredQty * unitPrice);
    const currentAmount = round2(currentMeasuredQty * unitPrice);
    const cumulativeQty = round4(previousMeasuredQty + currentMeasuredQty);
    const cumulativeAmount = round2(cumulativeQty * unitPrice);
    const balanceQty = round4(contractQty - cumulativeQty);
    const balanceAmount = round2(contractAmount - cumulativeAmount);
    const executionPct = contractQty > 0 ? round4(cumulativeQty / contractQty) : (cumulativeQty > 0 ? 1 : 0);

    let deviationStatus: BoqDeviationStatus;
    if (cumulativeQty > contractQty + 1e-6) {
      deviationStatus = 'EXCEDIDO';
    } else if (contractQty > 0 && Math.abs(cumulativeQty - contractQty) <= 1e-6) {
      deviationStatus = 'CONCLUIDO';
    } else if (cumulativeQty > 0) {
      deviationStatus = 'EM_CURSO';
    } else {
      deviationStatus = 'NAO_INICIADO';
    }
    const overrunAmount = deviationStatus === 'EXCEDIDO'
      ? round2((cumulativeQty - contractQty) * unitPrice)
      : 0;

    return {
      code,
      chapter,
      description,
      unit,
      contractQty: round4(contractQty),
      unitPrice: round2(unitPrice),
      contractAmount,
      previousMeasuredQty: round4(previousMeasuredQty),
      previousAmount,
      currentMeasuredQty: round4(currentMeasuredQty),
      currentAmount,
      cumulativeQty,
      cumulativeAmount,
      balanceQty,
      balanceAmount,
      executionPct,
      deviationStatus,
      overrunAmount
    };
  });

  // Chapter subtotals (preserve insertion order)
  const chapterMap = new Map<string, BoqChapterSummary>();
  for (const it of items) {
    let ch = chapterMap.get(it.chapter);
    if (!ch) {
      ch = {
        chapter: it.chapter,
        itemsCount: 0,
        contractAmount: 0,
        previousAmount: 0,
        currentAmount: 0,
        cumulativeAmount: 0,
        balanceAmount: 0,
        executionPct: 0,
        overrunAmount: 0
      };
      chapterMap.set(it.chapter, ch);
    }
    ch.itemsCount += 1;
    ch.contractAmount = round2(ch.contractAmount + it.contractAmount);
    ch.previousAmount = round2(ch.previousAmount + it.previousAmount);
    ch.currentAmount = round2(ch.currentAmount + it.currentAmount);
    ch.cumulativeAmount = round2(ch.cumulativeAmount + it.cumulativeAmount);
    ch.balanceAmount = round2(ch.balanceAmount + it.balanceAmount);
    ch.overrunAmount = round2(ch.overrunAmount + it.overrunAmount);
  }
  const chapters: BoqChapterSummary[] = Array.from(chapterMap.values()).map(ch => ({
    ...ch,
    executionPct: ch.contractAmount > 0 ? round4(ch.cumulativeAmount / ch.contractAmount) : 0
  }));

  const totalContract = round2(items.reduce((s, i) => s + i.contractAmount, 0));
  const totalPrevious = round2(items.reduce((s, i) => s + i.previousAmount, 0));
  const totalCurrent = round2(items.reduce((s, i) => s + i.currentAmount, 0));
  const totalCumulative = round2(items.reduce((s, i) => s + i.cumulativeAmount, 0));
  const totalBalance = round2(totalContract - totalCumulative);
  const physicalExecutionPct = totalContract > 0 ? round4(totalCumulative / totalContract) : 0;
  const overrunItems = items.filter(i => i.deviationStatus === 'EXCEDIDO');
  const totalOverrunAmount = round2(overrunItems.reduce((s, i) => s + i.overrunAmount, 0));

  const vatRate = normalizeRate(input.vatRate, 0.14, 'vatRate');
  const retentionRate = normalizeRate(input.retentionRate, 0.05, 'retentionRate');
  const advanceRecoveryRate = normalizeRate(input.advanceRecoveryRate, 0, 'advanceRecoveryRate');

  const vatAmount = round2(totalCurrent * vatRate);
  const grossCurrentWithVat = round2(totalCurrent + vatAmount);
  const retentionAmount = round2(totalCurrent * retentionRate);
  const advanceRecoveryAmount = round2(totalCurrent * advanceRecoveryRate);
  const netPayableCurrent = round2(grossCurrentWithVat - retentionAmount - advanceRecoveryAmount);

  // Curva S (uses provided schedule or builds deterministic 6-month S-curve baseline)
  let rawSchedule: CurveSPeriodInput[];
  if (Array.isArray(input.schedule) && input.schedule.length >= 2) {
    rawSchedule = input.schedule.slice(0, 36).map((p, idx) => ({
      period: typeof p?.period === 'string' && p.period.trim() ? p.period.trim().slice(0, 24) : `Mês ${idx + 1}`,
      plannedValue: round2(assertNonNegativeFinite(p?.plannedValue, 'plannedValue', idx)),
      actualValue: round2(assertNonNegativeFinite(p?.actualValue, 'actualValue', idx))
    }));
  } else {
    const weights = [0.08, 0.16, 0.24, 0.24, 0.18, 0.10];
    const activeMonths = Math.max(1, Math.min(6, measurementNumber));
    const prevMonths = Math.max(0, activeMonths - 1);
    let allocatedPlanned = 0;
    rawSchedule = weights.map((w, idx) => {
      const m = idx + 1;
      let planned = round2(totalContract * w);
      if (idx === weights.length - 1) {
        planned = round2(totalContract - allocatedPlanned);
      } else {
        allocatedPlanned = round2(allocatedPlanned + planned);
      }
      let actual = 0;
      if (m < activeMonths && prevMonths > 0) {
        actual = round2(totalPrevious / prevMonths);
      } else if (m === activeMonths) {
        actual = totalCurrent;
      }
      return {
        period: `Mês ${m}`,
        plannedValue: Math.max(0, planned),
        actualValue: Math.max(0, actual)
      };
    });
  }

  let plannedCum = 0;
  let actualCum = 0;
  const totalPlannedRef = rawSchedule.reduce((s, r) => s + r.plannedValue, 0) || totalContract || 1;
  const curveS: ComputedCurveSRow[] = rawSchedule.map(row => {
    plannedCum = round2(plannedCum + row.plannedValue);
    actualCum = round2(actualCum + row.actualValue);
    const plannedCumPct = round4(plannedCum / totalPlannedRef);
    const actualCumPct = round4(actualCum / totalPlannedRef);
    const varianceValue = round2(actualCum - plannedCum);
    const spi = plannedCum > 0 ? round4(actualCum / plannedCum) : 0;
    return {
      period: row.period,
      plannedValue: row.plannedValue,
      actualValue: row.actualValue,
      plannedCumulative: plannedCum,
      actualCumulative: actualCum,
      plannedCumPct,
      actualCumPct,
      varianceValue,
      spi
    };
  });

  const totals = {
    totalContract,
    totalPrevious,
    totalCurrent,
    totalCumulative,
    totalBalance,
    physicalExecutionPct,
    totalOverrunAmount,
    overrunItemsCount: overrunItems.length
  };
  const financials = {
    vatRate,
    vatAmount,
    grossCurrentWithVat,
    retentionRate,
    retentionAmount,
    advanceRecoveryRate,
    advanceRecoveryAmount,
    netPayableCurrent
  };

  const calculationSha256 =
    'sha256:' +
    createHash('sha256')
      .update(JSON.stringify({ projectName, contractRef, items, totals, financials, curveS }), 'utf8')
      .digest('hex');

  return {
    projectName,
    contractRef,
    contractorName,
    location,
    currency,
    measurementNumber,
    measurementPeriod,
    items,
    chapters,
    overrunItems,
    totals,
    financials,
    curveS,
    calculationSha256,
    computedAt: new Date().toISOString()
  };
}

function safeFileSlug(raw: string): string {
  return String(raw || 'obra')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase()
    .slice(0, 48) || 'obra';
}

export function buildEngineeringBoqXlsxBuffer(
  boqId: string,
  computed: EngineeringBoqComputation,
  branding: CompanyBrandingConfig
): { buffer: Buffer; fileName: string; mimeType: string; sha256: string; sizeBytes: number } {
  const brandHex = normalizeHexColor(branding.primaryColor);
  const contactLine = buildContactLine(branding);

  const shared: string[] = [];
  const sharedMap = new Map<string, number>();
  const sIdx = (val: string): number => {
    const clean = String(val || '');
    const existing = sharedMap.get(clean);
    if (existing !== undefined) return existing;
    const idx = shared.length;
    shared.push(clean);
    sharedMap.set(clean, idx);
    return idx;
  };

  // Styles:
  // 0: default text
  // 1: header (white bold on brand color)
  // 2: subheader/total label (bold on slate-200)
  // 3: currency/number (#,##0.00)
  // 4: bold total number (#,##0.00 on slate-200)
  // 5: percentage (0.00%)
  // 6: bold total percentage (0.00% on slate-200)
  // 7: alert overrun (bold red on light red)
  const strCell = (ref: string, val: string, style = 0) =>
    `<c r="${ref}" t="s" s="${style}"><v>${sIdx(val)}</v></c>`;
  const numCell = (ref: string, val: number, style = 3) =>
    `<c r="${ref}" s="${style}"><v>${val}</v></c>`;
  const formulaCell = (ref: string, formula: string, cachedVal: number, style = 3) =>
    `<c r="${ref}" s="${style}"><f>${escapeXml(formula)}</f><v>${cachedVal}</v></c>`;

  // ========== SHEET 1: Mapa_Quantidades_BOQ ==========
  const s1Rows: string[] = [];
  s1Rows.push(
    `<row r="1" ht="26" customHeight="1">${strCell('A1', branding.companyName, 1)}${strCell('B1', `Mapa de Quantidades (BOQ) & Auto n.º ${computed.measurementNumber}`, 1)}${strCell('C1', computed.projectName, 1)}</row>`
  );
  s1Rows.push(
    `<row r="2">${strCell('A2', 'Contrato / Empreiteiro', 2)}${strCell('B2', `${computed.contractRef} · ${computed.contractorName}`, 0)}${strCell('C2', 'Localização', 2)}${strCell('D2', computed.location, 0)}${strCell('E2', 'Moeda', 2)}${strCell('F2', computed.currency, 0)}${strCell('G2', 'Período', 2)}${strCell('H2', computed.measurementPeriod, 0)}</row>`
  );
  s1Rows.push(
    `<row r="3">${strCell('A3', 'Referência / SHA-256', 2)}${strCell('B3', `${boqId} · ${computed.calculationSha256}`, 0)}${strCell('C3', 'Papel Timbrado', 2)}${strCell('D3', contactLine || branding.companyName, 0)}</row>`
  );

  const s1Headers = [
    'Código',
    'Capítulo',
    'Descrição do Artigo',
    'Un.',
    'Qtd. Contratada',
    `Preço Unit. (${computed.currency})`,
    `Valor Contratado (${computed.currency})`,
    'Qtd. Anterior',
    'Qtd. Período',
    'Qtd. Acumulada',
    `Valor Período (${computed.currency})`,
    `Valor Acumulado (${computed.currency})`,
    '% Execução',
    'Estado'
  ];
  s1Rows.push(`<row r="5" ht="24" customHeight="1">${s1Headers.map((h, ci) => strCell(`${String.fromCharCode(65 + ci)}5`, h, 1)).join('')}</row>`);

  const dataStart = 6;
  computed.items.forEach((it, idx) => {
    const r = dataStart + idx;
    const statusStyle = it.deviationStatus === 'EXCEDIDO' ? 7 : 0;
    s1Rows.push(
      `<row r="${r}">` +
        strCell(`A${r}`, it.code, 0) +
        strCell(`B${r}`, it.chapter, 0) +
        strCell(`C${r}`, it.description, 0) +
        strCell(`D${r}`, it.unit, 0) +
        numCell(`E${r}`, it.contractQty, 3) +
        numCell(`F${r}`, it.unitPrice, 3) +
        formulaCell(`G${r}`, `E${r}*F${r}`, it.contractAmount, 3) +
        numCell(`H${r}`, it.previousMeasuredQty, 3) +
        numCell(`I${r}`, it.currentMeasuredQty, 3) +
        formulaCell(`J${r}`, `H${r}+I${r}`, it.cumulativeQty, 3) +
        formulaCell(`K${r}`, `I${r}*F${r}`, it.currentAmount, 3) +
        formulaCell(`L${r}`, `J${r}*F${r}`, it.cumulativeAmount, 3) +
        formulaCell(`M${r}`, `IF(E${r}>0,J${r}/E${r},0)`, it.executionPct, 5) +
        strCell(`N${r}`, it.deviationStatus, statusStyle) +
      `</row>`
    );
  });

  const dataEnd = dataStart + computed.items.length - 1;
  const totalRow = dataEnd + 1;
  s1Rows.push(
    `<row r="${totalRow}" ht="22" customHeight="1">` +
      strCell(`A${totalRow}`, '', 2) +
      strCell(`B${totalRow}`, '', 2) +
      strCell(`C${totalRow}`, 'TOTAL GERAL DA EMPREITADA', 2) +
      strCell(`D${totalRow}`, '', 2) +
      strCell(`E${totalRow}`, '', 2) +
      strCell(`F${totalRow}`, '', 2) +
      formulaCell(`G${totalRow}`, `SUM(G${dataStart}:G${dataEnd})`, computed.totals.totalContract, 4) +
      strCell(`H${totalRow}`, '', 2) +
      strCell(`I${totalRow}`, '', 2) +
      strCell(`J${totalRow}`, '', 2) +
      formulaCell(`K${totalRow}`, `SUM(K${dataStart}:K${dataEnd})`, computed.totals.totalCurrent, 4) +
      formulaCell(`L${totalRow}`, `SUM(L${dataStart}:L${dataEnd})`, computed.totals.totalCumulative, 4) +
      formulaCell(`M${totalRow}`, `IF(G${totalRow}>0,L${totalRow}/G${totalRow},0)`, computed.totals.physicalExecutionPct, 6) +
      strCell(`N${totalRow}`, computed.totals.overrunItemsCount > 0 ? `${computed.totals.overrunItemsCount} EXCED.` : 'OK', computed.totals.overrunItemsCount > 0 ? 7 : 2) +
    `</row>`
  );

  const sheet1Xml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<cols>' +
      '<col min="1" max="1" width="13" customWidth="1"/>' +
      '<col min="2" max="2" width="24" customWidth="1"/>' +
      '<col min="3" max="3" width="42" customWidth="1"/>' +
      '<col min="4" max="4" width="8" customWidth="1"/>' +
      '<col min="5" max="12" width="16" customWidth="1"/>' +
      '<col min="13" max="14" width="13" customWidth="1"/>' +
    '</cols>' +
    `<sheetData>${s1Rows.join('')}</sheetData></worksheet>`;

  // ========== SHEET 2: Auto_Medicao_Resumo ==========
  const s2Rows: string[] = [];
  let r2 = 1;
  s2Rows.push(`<row r="${r2}" ht="26" customHeight="1">${strCell(`A${r2}`, `${branding.companyName} — Resumo do Auto de Medição n.º ${computed.measurementNumber}`, 1)}${strCell(`B${r2}`, computed.projectName, 1)}</row>`);
  r2++;
  s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, 'Emitido em', 2)}${strCell(`B${r2}`, formatDatePt(computed.computedAt), 0)}${strCell(`C${r2}`, 'Contrato', 2)}${strCell(`D${r2}`, computed.contractRef, 0)}</row>`);
  r2 += 2;

  // Chapter summary table
  s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, 'RESUMO POR CAPÍTULO', 2)}</row>`);
  r2++;
  const chHeaders = ['Capítulo', 'Artigos', `Valor Contratado (${computed.currency})`, `Medido Anterior (${computed.currency})`, `Medido Período (${computed.currency})`, `Acumulado (${computed.currency})`, `Saldo (${computed.currency})`, '% Execução', `Excedido (${computed.currency})`];
  s2Rows.push(`<row r="${r2}" ht="22" customHeight="1">${chHeaders.map((h, ci) => strCell(`${String.fromCharCode(65 + ci)}${r2}`, h, 1)).join('')}</row>`);
  r2++;
  const chStart = r2;
  for (const ch of computed.chapters) {
    s2Rows.push(
      `<row r="${r2}">` +
        strCell(`A${r2}`, ch.chapter, 0) +
        numCell(`B${r2}`, ch.itemsCount, 0) +
        numCell(`C${r2}`, ch.contractAmount, 3) +
        numCell(`D${r2}`, ch.previousAmount, 3) +
        numCell(`E${r2}`, ch.currentAmount, 3) +
        numCell(`F${r2}`, ch.cumulativeAmount, 3) +
        formulaCell(`G${r2}`, `C${r2}-F${r2}`, ch.balanceAmount, 3) +
        formulaCell(`H${r2}`, `IF(C${r2}>0,F${r2}/C${r2},0)`, ch.executionPct, 5) +
        numCell(`I${r2}`, ch.overrunAmount, ch.overrunAmount > 0 ? 7 : 3) +
      `</row>`
    );
    r2++;
  }
  const chEnd = r2 - 1;
  s2Rows.push(
    `<row r="${r2}">` +
      strCell(`A${r2}`, 'TOTAL', 2) +
      formulaCell(`B${r2}`, `SUM(B${chStart}:B${chEnd})`, computed.items.length, 2) +
      formulaCell(`C${r2}`, `SUM(C${chStart}:C${chEnd})`, computed.totals.totalContract, 4) +
      formulaCell(`D${r2}`, `SUM(D${chStart}:D${chEnd})`, computed.totals.totalPrevious, 4) +
      formulaCell(`E${r2}`, `SUM(E${chStart}:E${chEnd})`, computed.totals.totalCurrent, 4) +
      formulaCell(`F${r2}`, `SUM(F${chStart}:F${chEnd})`, computed.totals.totalCumulative, 4) +
      formulaCell(`G${r2}`, `C${r2}-F${r2}`, computed.totals.totalBalance, 4) +
      formulaCell(`H${r2}`, `IF(C${r2}>0,F${r2}/C${r2},0)`, computed.totals.physicalExecutionPct, 6) +
      formulaCell(`I${r2}`, `SUM(I${chStart}:I${chEnd})`, computed.totals.totalOverrunAmount, 4) +
    `</row>`
  );
  r2 += 2;

  // Financial calculation block with live cross-sheet formula referencing Sheet 1!
  s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, 'APURAMENTO FINANCEIRO DO AUTO DE MEDIÇÃO', 1)}${strCell(`B${r2}`, 'Taxa', 1)}${strCell(`C${r2}`, `Valor (${computed.currency})`, 1)}</row>`);
  r2++;
  const finSubRow = r2;
  s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, 'Subtotal Trabalhos Medidos no Período', 0)}${strCell(`B${r2}`, '-', 0)}${formulaCell(`C${r2}`, `Mapa_Quantidades_BOQ!K${totalRow}`, computed.totals.totalCurrent, 3)}</row>`); r2++;
  const finVatRow = r2;
  s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, 'IVA (Imposto sobre o Valor Acrescentado)', 0)}${numCell(`B${r2}`, computed.financials.vatRate, 5)}${formulaCell(`C${r2}`, `C${finSubRow}*B${finVatRow}`, computed.financials.vatAmount, 3)}</row>`); r2++;
  const finGrossRow = r2;
  s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, 'Total Bruto com IVA', 2)}${strCell(`B${r2}`, '-', 2)}${formulaCell(`C${r2}`, `C${finSubRow}+C${finVatRow}`, computed.financials.grossCurrentWithVat, 4)}</row>`); r2++;
  const finRetRow = r2;
  s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, '(-) Retenção de Garantia / Caução', 0)}${numCell(`B${r2}`, computed.financials.retentionRate, 5)}${formulaCell(`C${r2}`, `C${finSubRow}*B${finRetRow}`, computed.financials.retentionAmount, 3)}</row>`); r2++;
  const finAdvRow = r2;
  s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, '(-) Recuperação de Adiantamento', 0)}${numCell(`B${r2}`, computed.financials.advanceRecoveryRate, 5)}${formulaCell(`C${r2}`, `C${finSubRow}*B${finAdvRow}`, computed.financials.advanceRecoveryAmount, 3)}</row>`); r2++;
  s2Rows.push(`<row r="${r2}" ht="22" customHeight="1">${strCell(`A${r2}`, 'VALOR LÍQUIDO A FACTURAR / PAGAR', 2)}${strCell(`B${r2}`, '-', 2)}${formulaCell(`C${r2}`, `C${finGrossRow}-C${finRetRow}-C${finAdvRow}`, computed.financials.netPayableCurrent, 4)}</row>`);
  r2 += 2;

  // Overrun / Trabalhos a Mais section
  s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, 'ARTIGOS EXCEDIDOS / TRABALHOS A MAIS (ALERTA DE DESVIO)', 2)}</row>`);
  r2++;
  if (computed.overrunItems.length > 0) {
    s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, 'Código', 1)}${strCell(`B${r2}`, 'Descrição', 1)}${strCell(`C${r2}`, 'Qtd. Contratada', 1)}${strCell(`D${r2}`, 'Qtd. Acumulada', 1)}${strCell(`E${r2}`, `Excesso (${computed.currency})`, 1)}</row>`);
    r2++;
    for (const ov of computed.overrunItems) {
      s2Rows.push(
        `<row r="${r2}">` +
          strCell(`A${r2}`, ov.code, 7) +
          strCell(`B${r2}`, ov.description, 0) +
          numCell(`C${r2}`, ov.contractQty, 3) +
          numCell(`D${r2}`, ov.cumulativeQty, 3) +
          numCell(`E${r2}`, ov.overrunAmount, 7) +
        `</row>`
      );
      r2++;
    }
  } else {
    s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, 'Nenhum artigo excedeu a quantidade contratada neste Auto.', 0)}</row>`);
    r2++;
  }
  r2 += 2;

  // HITL Signatures Block
  s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, 'TERMO DE VALIDAÇÃO E APROVAÇÃO HUMANA (HITL)', 2)}</row>`); r2++;
  s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, 'Empreiteiro / Director de Obra: __________________________', 0)}${strCell(`D${r2}`, 'Fiscalização / Eng.º Inscrito: __________________________', 0)}</row>`); r2++;
  s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, 'Dono da Obra / Administração: __________________________', 0)}${strCell(`D${r2}`, 'Data de Aprovação: ____/____/20____', 0)}</row>`);

  const boqChart = computed.chapters.length >= 2
    ? buildXlsxNativeChartParts({
        title: `Execução Acumulada por Capítulo (${computed.currency})`,
        sheetName: 'Auto_Medicao_Resumo',
        labelRange: `$A$${chStart}:$A$${chEnd}`,
        valueRange: `$F$${chStart}:$F$${chEnd}`,
        fromCol: 0,
        fromRow: r2 + 2,
        toCol: 7,
        toRow: r2 + 18,
        brandHex
      })
    : null;

  const sheet2Xml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<cols>' +
      '<col min="1" max="1" width="38" customWidth="1"/>' +
      '<col min="2" max="2" width="18" customWidth="1"/>' +
      '<col min="3" max="9" width="18" customWidth="1"/>' +
    '</cols>' +
    `<sheetData>${s2Rows.join('')}</sheetData>${boqChart ? '<drawing r:id="rId1"/>' : ''}</worksheet>`;

  // ========== SHEET 3: Curva_S_Cronograma ==========
  const s3Rows: string[] = [];
  s3Rows.push(`<row r="1" ht="26" customHeight="1">${strCell('A1', `${branding.companyName} — Curva S / Cronograma Físico-Financeiro`, 1)}${strCell('B1', computed.projectName, 1)}</row>`);
  s3Rows.push(`<row r="2">${strCell('A2', 'Valor Base do Contrato', 2)}${numCell('B2', computed.totals.totalContract, 4)}${strCell('C2', 'Moeda', 2)}${strCell('D2', computed.currency, 0)}</row>`);
  const s3Headers = [
    'Período',
    `Previsto Período (${computed.currency})`,
    `Realizado Período (${computed.currency})`,
    `Previsto Acum. (${computed.currency})`,
    `Realizado Acum. (${computed.currency})`,
    '% Prev. Acum.',
    '% Real. Acum.',
    `Desvio (${computed.currency})`,
    'SPI (Índice Prazo)'
  ];
  s3Rows.push(`<row r="4" ht="24" customHeight="1">${s3Headers.map((h, ci) => strCell(`${String.fromCharCode(65 + ci)}4`, h, 1)).join('')}</row>`);
  const csStart = 5;
  computed.curveS.forEach((row, idx) => {
    const r = csStart + idx;
    s3Rows.push(
      `<row r="${r}">` +
        strCell(`A${r}`, row.period, 0) +
        numCell(`B${r}`, row.plannedValue, 3) +
        numCell(`C${r}`, row.actualValue, 3) +
        formulaCell(`D${r}`, `SUM($B$${csStart}:B${r})`, row.plannedCumulative, 3) +
        formulaCell(`E${r}`, `SUM($C$${csStart}:C${r})`, row.actualCumulative, 3) +
        formulaCell(`F${r}`, `IF($B$2>0,D${r}/$B$2,0)`, row.plannedCumPct, 5) +
        formulaCell(`G${r}`, `IF($B$2>0,E${r}/$B$2,0)`, row.actualCumPct, 5) +
        formulaCell(`H${r}`, `E${r}-D${r}`, row.varianceValue, 3) +
        formulaCell(`I${r}`, `IF(D${r}>0,E${r}/D${r},0)`, row.spi, 3) +
      `</row>`
    );
  });

  const sheet3Xml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<cols>' +
      '<col min="1" max="1" width="16" customWidth="1"/>' +
      '<col min="2" max="9" width="20" customWidth="1"/>' +
    '</cols>' +
    `<sheetData>${s3Rows.join('')}</sheetData></worksheet>`;

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="4">' +
    '<font><sz val="10"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="10"/><color rgb="FF991B1B"/><name val="Calibri"/></font>' +
    '</fonts>' +
    '<fills count="5">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    `<fill><patternFill patternType="solid"><fgColor rgb="FF${brandHex}"/></patternFill></fill>` +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="2">' +
    '<border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>' +
    '</borders>' +
    '<cellXfs count="8">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="1"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="0" fontId="2" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="4" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1"/>' +
    '<xf numFmtId="4" fontId="2" fillId="3" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="10" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1"/>' +
    '<xf numFmtId="10" fontId="2" fillId="3" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="4" fontId="3" fillId="4" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '</cellXfs></styleSheet>';

  const sharedStringsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${shared.length}" uniqueCount="${shared.length}">` +
    shared.map(s => `<si><t xml:space="preserve">${escapeXml(s)}</t></si>`).join('') +
    '</sst>';

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheets>' +
    '<sheet name="Mapa_Quantidades_BOQ" sheetId="1" r:id="rId1"/>' +
    '<sheet name="Auto_Medicao_Resumo" sheetId="2" r:id="rId2"/>' +
    '<sheet name="Curva_S_Cronograma" sheetId="3" r:id="rId3"/>' +
    '</sheets></workbook>';

  const workbookRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>' +
    '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>' +
    '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '<Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>' +
    '</Relationships>';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
    (boqChart
      ? '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' +
        '<Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>'
      : '') +
    '</Types>';

  const zipParts: Array<{ name: string; data: Buffer | string }> = [
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: rootRelsXml },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml },
    { name: 'xl/workbook.xml', data: workbookXml },
    { name: 'xl/styles.xml', data: stylesXml },
    { name: 'xl/sharedStrings.xml', data: sharedStringsXml },
    { name: 'xl/worksheets/sheet1.xml', data: sheet1Xml },
    { name: 'xl/worksheets/sheet2.xml', data: sheet2Xml },
    { name: 'xl/worksheets/sheet3.xml', data: sheet3Xml }
  ];
  if (boqChart) {
    zipParts.push(
      { name: 'xl/worksheets/_rels/sheet2.xml.rels', data: boqChart.sheetRelsXml },
      { name: 'xl/drawings/drawing1.xml', data: boqChart.drawingXml },
      { name: 'xl/drawings/_rels/drawing1.xml.rels', data: boqChart.drawingRelsXml },
      { name: 'xl/charts/chart1.xml', data: boqChart.chartXml }
    );
  }
  const buffer = buildZipArchive(zipParts);

  const sha256 = 'sha256:' + createHash('sha256').update(buffer).digest('hex');
  return {
    buffer,
    fileName: `auto_medicao_${safeFileSlug(computed.projectName)}_${computed.measurementNumber}.xlsx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    sha256,
    sizeBytes: buffer.length
  };
}

function fmtMoney(n: number): string {
  return n.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function buildEngineeringBoqMarkdown(boqId: string, computed: EngineeringBoqComputation): string {
  const c = computed.currency;
  const lines: string[] = [
    `# Auto de Medição n.º ${computed.measurementNumber} — ${computed.projectName}`,
    '',
    `**Referência BOQ:** ${boqId} · **Contrato:** ${computed.contractRef}`,
    `**Empreiteiro:** ${computed.contractorName} · **Localização:** ${computed.location}`,
    `**Período de Medição:** ${computed.measurementPeriod} · **Moeda:** ${c}`,
    `**Hash Determinístico:** ${computed.calculationSha256}`,
    '',
    '## 1. Resumo Executivo e Apuramento Financeiro',
    '',
    '| Indicador | Valor |',
    '| --- | --- |',
    `| Valor Base Contratado | ${fmtMoney(computed.totals.totalContract)} ${c} |`,
    `| Medido Anteriormente | ${fmtMoney(computed.totals.totalPrevious)} ${c} |`,
    `| Medido no Período | ${fmtMoney(computed.totals.totalCurrent)} ${c} |`,
    `| Total Acumulado | ${fmtMoney(computed.totals.totalCumulative)} ${c} |`,
    `| Execução Física | ${(computed.totals.physicalExecutionPct * 100).toFixed(2)}% |`,
    `| IVA (${(computed.financials.vatRate * 100).toFixed(1)}%) | ${fmtMoney(computed.financials.vatAmount)} ${c} |`,
    `| Retenção de Garantia (${(computed.financials.retentionRate * 100).toFixed(1)}%) | -${fmtMoney(computed.financials.retentionAmount)} ${c} |`,
    `| Recuperação Adiantamento (${(computed.financials.advanceRecoveryRate * 100).toFixed(1)}%) | -${fmtMoney(computed.financials.advanceRecoveryAmount)} ${c} |`,
    `| **Valor Líquido a Facturar** | **${fmtMoney(computed.financials.netPayableCurrent)} ${c}** |`,
    '',
    '## 2. Resumo por Capítulo',
    '',
    '| Capítulo | Artigos | Contratado | Período | Acumulado | Saldo | % Exec. |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...computed.chapters.map(
      ch =>
        `| ${ch.chapter} | ${ch.itemsCount} | ${fmtMoney(ch.contractAmount)} | ${fmtMoney(ch.currentAmount)} | ${fmtMoney(ch.cumulativeAmount)} | ${fmtMoney(ch.balanceAmount)} | ${(ch.executionPct * 100).toFixed(1)}% |`
    ),
    '',
    '## 3. Alertas de Desvio (Trabalhos a Mais / Excedidos)',
    ''
  ];

  if (computed.overrunItems.length === 0) {
    lines.push('Nenhum artigo excedeu a quantidade contratada neste Auto de Medição.');
  } else {
    lines.push('| Código | Descrição | Contratada | Acumulada | Excesso (' + c + ') |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const ov of computed.overrunItems) {
      lines.push(`| ${ov.code} | ${ov.description} | ${ov.contractQty} ${ov.unit} | ${ov.cumulativeQty} ${ov.unit} | ${fmtMoney(ov.overrunAmount)} |`);
    }
  }

  lines.push('', '## 4. Mapa de Quantidades Detalhado', '', '| Código | Descrição | Un. | Qtd. Contr. | Qtd. Acum. | Valor Período | % Exec. | Estado |', '| --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const it of computed.items) {
    lines.push(
      `| ${it.code} | ${it.description} | ${it.unit} | ${it.contractQty} | ${it.cumulativeQty} | ${fmtMoney(it.currentAmount)} | ${(it.executionPct * 100).toFixed(1)}% | ${it.deviationStatus} |`
    );
  }

  lines.push('', '## 5. Curva S / Cronograma Físico-Financeiro', '', '| Período | Previsto | Realizado | Prev. Acum. | Real. Acum. | SPI |', '| --- | --- | --- | --- | --- | --- |');
  for (const row of computed.curveS) {
    lines.push(
      `| ${row.period} | ${fmtMoney(row.plannedValue)} | ${fmtMoney(row.actualValue)} | ${fmtMoney(row.plannedCumulative)} | ${fmtMoney(row.actualCumulative)} | ${row.spi.toFixed(2)} |`
    );
  }

  lines.push(
    '',
    '## 6. Termo de Responsabilidade e Aprovação Humana (HITL)',
    '',
    'Este cálculo foi executado de forma **determinística** pelo servidor (sem aritmética por LLM). A aprovação financeira, validação técnica de medições em obra e assinatura do Auto exigem revisão de engenheiro/fiscalização inscrito na respectiva Ordem.'
  );

  return lines.join('\n');
}
