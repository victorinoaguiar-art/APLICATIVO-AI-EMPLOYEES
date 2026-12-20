import { createHash } from 'node:crypto';
import {
  buildContactLine,
  buildZipArchive,
  CompanyBrandingConfig,
  escapeXml,
  normalizeHexColor
} from './documentExportService.js';

export interface ScheduleTaskInput {
  code: string;
  name: string;
  chapter: string;
  startMonth: number; // 1-based
  durationMonths: number;
  plannedValue: number;
  progressPct: number; // 0..100
  predecessorCode?: string;
}

export interface EngineeringScheduleInput {
  projectName: string;
  location?: string;
  currency?: string;
  totalMonths?: number;
  tasks: ScheduleTaskInput[];
}

export interface ScheduleMonthlyRow {
  month: number;
  label: string;
  plannedMonthly: number;
  actualMonthly: number;
  plannedCum: number;
  actualCum: number;
  plannedCumPct: number;
  actualCumPct: number;
  spi: number;
}

export interface EngineeringScheduleComputation {
  projectName: string;
  location: string;
  currency: string;
  totalMonths: number;
  tasks: Array<ScheduleTaskInput & { endMonth: number; actualValue: number; isCritical: boolean }>;
  monthly: ScheduleMonthlyRow[];
  totalPlanned: number;
  totalActual: number;
  overallProgressPct: number;
  latestSpi: number;
  criticalPathCodes: string[];
  ganttSvg: string;
  curveSSvg: string;
  calculationSha256: string;
  computedAt: string;
}

const r2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;
const escSvg = (s: string): string =>
  String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function renderGanttSvg(
  projectName: string,
  totalMonths: number,
  tasks: Array<ScheduleTaskInput & { endMonth: number; isCritical: boolean }>
): string {
  const left = 225;
  const monthW = Math.max(36, Math.min(64, Math.floor(460 / Math.max(1, totalMonths))));
  const w = left + monthW * totalMonths + 30;
  const rowH = 30;
  const top = 60;
  const h = top + tasks.length * rowH + 46;

  const gridLines: string[] = [];
  for (let m = 1; m <= totalMonths; m++) {
    const x = left + (m - 1) * monthW;
    gridLines.push(`<line x1="${x}" y1="${top - 16}" x2="${x}" y2="${top + tasks.length * rowH}" stroke="#e2e8f0" stroke-width="1"/>`);
    gridLines.push(`<text x="${x + monthW / 2}" y="${top - 22}" text-anchor="middle" font-size="10" font-family="Arial" font-weight="700" fill="#475569">M${m}</text>`);
  }

  const rows = tasks.map((t, idx) => {
    const y = top + idx * rowH;
    const xStart = left + (t.startMonth - 1) * monthW + 2;
    const barW = Math.max(10, t.durationMonths * monthW - 4);
    const progW = Math.max(0, Math.round(barW * (Math.min(100, Math.max(0, t.progressPct)) / 100)));
    const barBg = t.isCritical ? '#fee2e2' : '#dbeafe';
    const barStroke = t.isCritical ? '#dc2626' : '#2563eb';
    const progFill = t.isCritical ? '#dc2626' : '#16a34a';
    const label = `${t.code} ${t.name}`.slice(0, 30);
    return `<text x="12" y="${y + 18}" font-size="10.5" font-family="Arial" fill="#0f172a">${escSvg(label)}</text>
  <rect x="${xStart}" y="${y + 6}" width="${barW}" height="16" rx="4" fill="${barBg}" stroke="${barStroke}" stroke-width="1"/>
  <rect x="${xStart}" y="${y + 6}" width="${progW}" height="16" rx="4" fill="${progFill}"/>
  <text x="${xStart + barW + 5}" y="${y + 18}" font-size="9.5" font-family="Arial" fill="#334155">${Math.round(t.progressPct)}%</text>`;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <rect width="${w}" height="${h}" fill="#ffffff" stroke="#cbd5e1"/>
  <text x="12" y="24" font-size="13" font-family="Arial" font-weight="700" fill="#0f172a">Cronograma de Gantt — ${escSvg(projectName)}</text>
  ${gridLines.join('\n  ')}
  ${rows.join('\n  ')}
  <rect x="12" y="${h - 24}" width="12" height="10" rx="2" fill="#16a34a"/>
  <text x="28" y="${h - 15}" font-size="9.5" font-family="Arial" fill="#475569">Progresso executado</text>
  <rect x="140" y="${h - 24}" width="12" height="10" rx="2" fill="#fee2e2" stroke="#dc2626"/>
  <text x="156" y="${h - 15}" font-size="9.5" font-family="Arial" fill="#475569">Caminho crítico</text>
</svg>`;
}

function renderCurveSSvg(projectName: string, monthly: ScheduleMonthlyRow[]): string {
  const w = 680, h = 290, padL = 52, padR = 24, padT = 42, padB = 42;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const count = Math.max(1, monthly.length);
  const xFor = (i: number) => (count === 1 ? padL + plotW / 2 : padL + (i / (count - 1)) * plotW);
  const yFor = (pct: number) => padT + plotH - Math.min(100, Math.max(0, pct)) / 100 * plotH;

  const plannedPts = monthly.map((m, i) => `${r2(xFor(i))},${r2(yFor(m.plannedCumPct * 100))}`).join(' ');
  const actualPts = monthly.map((m, i) => `${r2(xFor(i))},${r2(yFor(m.actualCumPct * 100))}`).join(' ');

  const gridY = [0, 25, 50, 75, 100].map(pct => {
    const y = r2(yFor(pct));
    return `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="#e2e8f0" stroke-width="1"/>
  <text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="9.5" font-family="Arial" fill="#64748b">${pct}%</text>`;
  });

  const xLabels = monthly.map((m, i) =>
    `<text x="${r2(xFor(i))}" y="${h - padB + 16}" text-anchor="middle" font-size="9.5" font-family="Arial" fill="#475569">${escSvg(m.label)}</text>`
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <rect width="${w}" height="${h}" fill="#ffffff" stroke="#cbd5e1"/>
  <text x="16" y="24" font-size="13" font-family="Arial" font-weight="700" fill="#0f172a">Curva S Físico-Financeira — ${escSvg(projectName)}</text>
  ${gridY.join('\n  ')}
  ${xLabels.join('\n  ')}
  <polyline points="${plannedPts}" fill="none" stroke="#2563eb" stroke-width="2.5" stroke-dasharray="6,4"/>
  <polyline points="${actualPts}" fill="none" stroke="#16a34a" stroke-width="2.8"/>
  <line x1="16" y1="${h - 14}" x2="36" y2="${h - 14}" stroke="#2563eb" stroke-width="2.5" stroke-dasharray="6,4"/>
  <text x="42" y="${h - 10}" font-size="10" font-family="Arial" fill="#334155">Previsto acumulado</text>
  <line x1="160" y1="${h - 14}" x2="180" y2="${h - 14}" stroke="#16a34a" stroke-width="2.8"/>
  <text x="186" y="${h - 10}" font-size="10" font-family="Arial" fill="#334155">Realizado acumulado</text>
</svg>`;
}

export function computeEngineeringSchedule(input: EngineeringScheduleInput): EngineeringScheduleComputation {
  const projectName = String(input.projectName || '').trim();
  if (!projectName) throw new Error('Indique o nome da obra / projecto.');
  const rawTasks = Array.isArray(input.tasks) ? input.tasks : [];
  if (rawTasks.length === 0) throw new Error('Adicione pelo menos 1 actividade ao cronograma.');

  const currency = String(input.currency || 'AOA').trim().toUpperCase();
  const normalized = rawTasks.map(t => {
    const startMonth = Math.max(1, Math.round(Number(t.startMonth) || 1));
    const durationMonths = Math.max(1, Math.round(Number(t.durationMonths) || 1));
    const plannedValue = Math.max(0, Number(t.plannedValue) || 0);
    const progressPct = Math.min(100, Math.max(0, Number(t.progressPct) || 0));
    return {
      code: String(t.code || 'ACT'),
      name: String(t.name || 'Actividade'),
      chapter: String(t.chapter || 'Geral'),
      startMonth,
      durationMonths,
      plannedValue: r2(plannedValue),
      progressPct: r2(progressPct),
      predecessorCode: t.predecessorCode ? String(t.predecessorCode) : undefined,
      endMonth: startMonth + durationMonths - 1,
      actualValue: r2(plannedValue * (progressPct / 100))
    };
  });

  const maxEnd = Math.max(...normalized.map(t => t.endMonth));
  const totalMonths = Math.max(maxEnd, Math.round(Number(input.totalMonths) || maxEnd));

  // Caminho crítico aproximado: actividades que terminam no prazo máximo ou são predecessoras dele
  const byCode = new Map(normalized.map(t => [t.code, t]));
  const criticalSet = new Set<string>();
  const trace = (code: string) => {
    if (criticalSet.has(code)) return;
    criticalSet.add(code);
    const cur = byCode.get(code);
    if (cur?.predecessorCode && byCode.has(cur.predecessorCode)) trace(cur.predecessorCode);
  };
  for (const t of normalized) {
    if (t.endMonth === maxEnd) trace(t.code);
  }

  const tasks = normalized.map(t => ({ ...t, isCritical: criticalSet.has(t.code) }));
  const totalPlanned = r2(tasks.reduce((s, t) => s + t.plannedValue, 0));
  const totalActual = r2(tasks.reduce((s, t) => s + t.actualValue, 0));
  const overallProgressPct = totalPlanned > 0 ? r2((totalActual / totalPlanned) * 100) : 0;

  const monthly: ScheduleMonthlyRow[] = [];
  let pCum = 0;
  let aCum = 0;
  for (let m = 1; m <= totalMonths; m++) {
    let pMonth = 0;
    let aMonth = 0;
    for (const t of tasks) {
      if (m >= t.startMonth && m <= t.endMonth) {
        pMonth += t.plannedValue / t.durationMonths;
        aMonth += t.actualValue / t.durationMonths;
      }
    }
    pCum = r2(pCum + pMonth);
    aCum = r2(aCum + aMonth);
    const plannedCumPct = totalPlanned > 0 ? r2(pCum / totalPlanned) : 0;
    const actualCumPct = totalPlanned > 0 ? r2(aCum / totalPlanned) : 0;
    const spi = pCum > 0 ? r2(aCum / pCum) : 1;
    monthly.push({
      month: m,
      label: `Mês ${m}`,
      plannedMonthly: r2(pMonth),
      actualMonthly: r2(aMonth),
      plannedCum: pCum,
      actualCum: aCum,
      plannedCumPct,
      actualCumPct,
      spi
    });
  }

  const latestSpi = monthly.length > 0 ? monthly[monthly.length - 1].spi : 1;
  const ganttSvg = renderGanttSvg(projectName, totalMonths, tasks);
  const curveSSvg = renderCurveSSvg(projectName, monthly);
  const calculationSha256 = `sha256:${createHash('sha256').update(JSON.stringify({ projectName, totalMonths, totalPlanned, totalActual })).digest('hex')}`;

  return {
    projectName,
    location: String(input.location || 'Luanda, Angola'),
    currency,
    totalMonths,
    tasks,
    monthly,
    totalPlanned,
    totalActual,
    overallProgressPct,
    latestSpi,
    criticalPathCodes: Array.from(criticalSet),
    ganttSvg,
    curveSSvg,
    calculationSha256,
    computedAt: new Date().toISOString()
  };
}

export function buildScheduleMarkdown(id: string, c: EngineeringScheduleComputation): string {
  return [
    `# Cronograma Físico-Financeiro — ${c.projectName}`,
    '',
    '## 1. Resumo Executivo',
    `- **Referência:** ${id}`,
    `- **Localização:** ${c.location}`,
    `- **Prazo Total:** ${c.totalMonths} meses`,
    `- **Valor Planeado:** ${c.totalPlanned.toLocaleString('pt-PT', { minimumFractionDigits: 2 })} ${c.currency}`,
    `- **Valor Executado:** ${c.totalActual.toLocaleString('pt-PT', { minimumFractionDigits: 2 })} ${c.currency} (${c.overallProgressPct}%)`,
    `- **Índice SPI:** ${c.latestSpi.toFixed(2)}`,
    `- **Caminho Crítico:** ${c.criticalPathCodes.join(' -> ') || '—'}`,
    `- **Integridade:** \`${c.calculationSha256}\``,
    '',
    '## 2. Plano de Actividades (Gantt)',
    '| Código | Actividade | Início | Duração | Fim | Valor Planeado | % Exec. | Crítico |',
    '|---|---|---|---|---|---|---|---|',
    ...c.tasks.map(t => `| ${t.code} | ${t.name} | M${t.startMonth} | ${t.durationMonths} m | M${t.endMonth} | ${r2(t.plannedValue).toLocaleString('pt-PT')} | ${t.progressPct}% | ${t.isCritical ? 'SIM' : 'NÃO'} |`),
    '',
    '## 3. Curva S Mensal (Previsto vs Realizado)',
    '| Período | Prev. Mensal | Real Mensal | Prev. Acum. % | Real Acum. % | SPI |',
    '|---|---|---|---|---|---|',
    ...c.monthly.map(m => `| ${m.label} | ${r2(m.plannedMonthly).toLocaleString('pt-PT')} | ${r2(m.actualMonthly).toLocaleString('pt-PT')} | ${(m.plannedCumPct * 100).toFixed(1)}% | ${(m.actualCumPct * 100).toFixed(1)}% | ${m.spi.toFixed(2)} |`)
  ].join('\n');
}

export function buildScheduleXlsxBuffer(
  id: string,
  c: EngineeringScheduleComputation,
  branding: CompanyBrandingConfig
): { buffer: Buffer; fileName: string; mimeType: string; sha256: string; sizeBytes: number } {
  const accent = normalizeHexColor(branding.primaryColor).replace('#', '').toUpperCase();
  const taskRows = c.tasks.map((t, i) => {
    const rn = i + 4;
    return `<row r="${rn}">
      <c r="A${rn}" t="inlineStr"><is><t>${escapeXml(t.code)}</t></is></c>
      <c r="B${rn}" t="inlineStr"><is><t>${escapeXml(t.name)}</t></is></c>
      <c r="C${rn}"><v>${t.startMonth}</v></c>
      <c r="D${rn}"><v>${t.durationMonths}</v></c>
      <c r="E${rn}"><v>${t.endMonth}</v></c>
      <c r="F${rn}"><v>${r2(t.plannedValue)}</v></c>
      <c r="G${rn}"><v>${r2(t.progressPct)}</v></c>
      <c r="H${rn}"><v>${r2(t.actualValue)}</v></c>
    </row>`;
  }).join('');
  const totR = c.tasks.length + 4;
  const sheetTasks = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
<row r="1"><c r="A1" s="1" t="inlineStr"><is><t>${escapeXml(`${branding.companyName} — Cronograma ${c.projectName}`)}</t></is></c></row>
<row r="2"><c r="A2" t="inlineStr"><is><t>${escapeXml(`${buildContactLine(branding)} | Ref: ${id}`)}</t></is></c></row>
<row r="3"><c r="A3" s="1" t="inlineStr"><is><t>Codigo</t></is></c><c r="B3" s="1" t="inlineStr"><is><t>Actividade</t></is></c><c r="C3" s="1" t="inlineStr"><is><t>Inicio</t></is></c><c r="D3" s="1" t="inlineStr"><is><t>Duracao</t></is></c><c r="E3" s="1" t="inlineStr"><is><t>Fim</t></is></c><c r="F3" s="1" t="inlineStr"><is><t>Planeado</t></is></c><c r="G3" s="1" t="inlineStr"><is><t>Progresso %</t></is></c><c r="H3" s="1" t="inlineStr"><is><t>Executado</t></is></c></row>
${taskRows}
<row r="${totR}"><c r="A${totR}" s="1" t="inlineStr"><is><t>TOTAL</t></is></c><c r="F${totR}" s="1"><f>SUM(F4:F${totR - 1})</f></c><c r="H${totR}" s="1"><f>SUM(H4:H${totR - 1})</f></c></row>
</sheetData></worksheet>`;

  const mRows = c.monthly.map((m, i) => {
    const rn = i + 2;
    return `<row r="${rn}"><c r="A${rn}" t="inlineStr"><is><t>${escapeXml(m.label)}</t></is></c><c r="B${rn}"><v>${m.plannedMonthly}</v></c><c r="C${rn}"><v>${m.actualMonthly}</v></c><c r="D${rn}"><v>${m.plannedCum}</v></c><c r="E${rn}"><v>${m.actualCum}</v></c><c r="F${rn}"><v>${m.spi}</v></c></row>`;
  }).join('');
  const sheetCurve = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
<row r="1"><c r="A1" s="1" t="inlineStr"><is><t>Periodo</t></is></c><c r="B1" s="1" t="inlineStr"><is><t>Prev Mensal</t></is></c><c r="C1" s="1" t="inlineStr"><is><t>Real Mensal</t></is></c><c r="D1" s="1" t="inlineStr"><is><t>Prev Acum</t></is></c><c r="E1" s="1" t="inlineStr"><is><t>Real Acum</t></is></c><c r="F1" s="1" t="inlineStr"><is><t>SPI</t></is></c></row>
${mRows}
</sheetData></worksheet>`;

  const buf = buildZipArchive([
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>` },
    { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Gantt" sheetId="1" r:id="rId1"/><sheet name="Curva_S" sheetId="2" r:id="rId2"/></sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="10"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF${accent}"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs></styleSheet>` },
    { name: 'xl/worksheets/sheet1.xml', data: sheetTasks },
    { name: 'xl/worksheets/sheet2.xml', data: sheetCurve }
  ]);
  const sha256 = `sha256:${createHash('sha256').update(buf).digest('hex')}`;
  return {
    buffer: buf,
    fileName: `cronograma_${id}.xlsx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    sha256,
    sizeBytes: buf.length
  };
}
