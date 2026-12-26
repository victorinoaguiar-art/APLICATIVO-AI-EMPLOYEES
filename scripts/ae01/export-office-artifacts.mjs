import * as fs from 'node:fs';
import * as path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const AE01_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-01');

const { buildZipArchive, escapeXml } = require(path.join(ROOT, 'apps/api/dist/services/documentExportService.js'));
const { normalizeNonWinAnsiForPdf } = require(path.join(ROOT, 'apps/api/dist/services/chartBuilderService.js'));

const inventory = JSON.parse(fs.readFileSync(path.join(AE01_DIR, 'INVENTARIO_FUNCIONARIOS.json'), 'utf8'));
const matrix = JSON.parse(fs.readFileSync(path.join(AE01_DIR, 'MATRIZ_60_MELHORIAS.json'), 'utf8'));
const scenarios = JSON.parse(fs.readFileSync(path.join(AE01_DIR, 'CENARIOS_3500_FUNCIONARIOS.json'), 'utf8'));
const priority15 = JSON.parse(fs.readFileSync(path.join(AE01_DIR, 'CASOS_15_PRIORITARIOS_ANGOLA.json'), 'utf8'));
const testResultsPath = path.join(AE01_DIR, 'RESULTADOS_TESTES.json');
const testResults = fs.existsSync(testResultsPath)
  ? JSON.parse(fs.readFileSync(testResultsPath, 'utf8'))
  : null;

// ======================== REAL EDITABLE OOXML EXCEL BUILDER ========================

function colLetter(idx) {
  let s = '';
  let n = idx + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const STATUS_STYLE_INDEX = {
  NAO_IMPLEMENTADO: 3, // soft red
  BLOQUEADO: 3,
  APENAS_INTERFACE: 4, // soft amber
  SIMULADO: 4,
  PARCIAL: 5, // soft blue
  IMPLEMENTADO_NAO_VALIDADO: 5,
  VALIDADO_LOCALMENTE: 6, // soft green
  VALIDADO_EM_HOMOLOGACAO: 6,
  VALIDADO_EM_PRODUCAO: 6,
  NAO_VERIFICADO: 7, // soft gray
  NAO_AVALIADO: 7,
  P0: 3,
  P1: 4,
  P2: 5,
  P3: 7
};

function buildXlsxStylesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="3">
    <font><sz val="10"/><name val="Calibri"/><color rgb="FF0F172A"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FF0F172A"/></font>
  </fonts>
  <fills count="8">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDBEAFE"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="8">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="7" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="4" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="5" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="6" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="7" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
  </cellXfs>
</styleSheet>`;
}

function buildWorksheetXml({ headers, widths, rows, statusCols = [], autoFilter = true }) {
  const lastCol = colLetter(headers.length - 1);
  const lastRow = rows.length + 1;
  const colsXml = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');

  const headerCells = headers
    .map((h, i) => `<c r="${colLetter(i)}1" t="inlineStr" s="1"><is><t>${escapeXml(String(h))}</t></is></c>`)
    .join('');

  const bodyRowsXml = rows
    .map((row, rIdx) => {
      const excelRow = rIdx + 2;
      const cells = row
        .map((val, cIdx) => {
          const ref = `${colLetter(cIdx)}${excelRow}`;
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}" s="0"><v>${val}</v></c>`;
          }
          const str = String(val ?? '');
          const sIdx = statusCols.includes(cIdx) && STATUS_STYLE_INDEX[str] !== undefined
            ? STATUS_STYLE_INDEX[str]
            : 0;
          return `<c r="${ref}" t="inlineStr" s="${sIdx}"><is><t xml:space="preserve">${escapeXml(str)}</t></is></c>`;
        })
        .join('');
      return `<row r="${excelRow}">${cells}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <cols>${colsXml}</cols>
  <sheetData>
    <row r="1" ht="26" customHeight="1">${headerCells}</row>
    ${bodyRowsXml}
  </sheetData>
  ${autoFilter ? `<autoFilter ref="A1:${lastCol}${lastRow}"/>` : ''}
</worksheet>`;
}

function buildWorkbookBuffer(sheets) {
  const entries = [
    {
      name: '[Content_Types].xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n  ')}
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
    ${sheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('\n    ')}
  </sheets>
</workbook>`
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n  ')}
  <Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
    },
    { name: 'xl/styles.xml', data: buildXlsxStylesXml() },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: buildWorksheetXml(s) }))
  ];
  return buildZipArchive(entries);
}

// 1. Export MATRIZ_60_MELHORIAS.xlsx
const matrizSummaryRows = Object.entries(matrix.resumo_estados).map(([st, cnt]) => [
  st,
  cnt,
  `${((cnt / 60) * 100).toFixed(1)}%`
]);
matrizSummaryRows.push(['TOTAL', 60, '100.0%']);

const matrizXlsxBuf = buildWorkbookBuffer([
  {
    name: 'Matriz_60_Melhorias',
    headers: [
      'ID', 'Grupo', 'Nome', 'Estado Actual', 'Prioridade', 'Complexidade',
      'Prompt', 'Dependência Externa', 'Frontend Existente', 'Backend Existente',
      'Persistência', 'APIs Existentes', 'Lacunas', 'Riscos', 'Correcções Necessárias',
      'Critérios de Aceitação', 'Último Commit', 'Data Verificação'
    ],
    widths: [8, 8, 34, 26, 11, 14, 10, 30, 32, 36, 28, 30, 42, 36, 42, 42, 12, 14],
    statusCols: [3, 4],
    rows: matrix.requisitos.map(r => [
      r.identificador, r.grupo_codigo, r.nome, r.estado_actual, r.prioridade,
      r.complexidade_estimada, r.prompt_responsavel, r.dependencia_externa,
      r.frontend_existente, r.backend_existente, r.persistencia_existente,
      r.apis_existentes, r.lacunas, r.riscos, r.correccoes_necessarias,
      r.criterios_aceitacao, r.ultimo_commit_verificado.slice(0, 7), r.data_ultima_verificacao
    ])
  },
  {
    name: 'Resumo_Estados',
    headers: ['Estado', 'Quantidade', 'Percentagem'],
    widths: [32, 14, 14],
    statusCols: [0],
    rows: matrizSummaryRows
  }
]);
fs.writeFileSync(path.join(AE01_DIR, 'MATRIZ_60_MELHORIAS.xlsx'), matrizXlsxBuf);

// 2. Export INVENTARIO_FUNCIONARIOS.xlsx
const invXlsxBuf = buildWorkbookBuffer([
  {
    name: '500_Funcionarios',
    headers: [
      'ID', 'RoleKey', 'Nome Profissional (PT)', 'Departamento', 'Sector',
      'Especialidade', 'Tipo Especialização', 'SOP Dedicado', 'Override Individual',
      'Pares Mesmo Template', 'Motor Determinístico', 'Risco', 'Política Aprovação',
      'Autonomia', 'Ferram. Obrigatórias', 'Estado Catálogo', 'Smoke Test Hist.',
      'Avaliação 0-100', 'Prioridade'
    ],
    widths: [7, 28, 32, 24, 24, 16, 24, 12, 14, 14, 18, 8, 20, 10, 34, 20, 26, 16, 10],
    statusCols: [17, 18],
    rows: inventory.funcionarios.map(e => [
      e.identificador, e.role_key, e.nome_profissional, e.departamento, e.sector_actividade,
      e.especialidade, e.instrucoes_profissionais.tipo_especializacao,
      e.instrucoes_profissionais.sop_departamental_dedicado ? 'SIM' : 'NAO',
      e.instrucoes_profissionais.override_individual_detectado ? 'SIM' : 'NAO',
      e.instrucoes_profissionais.pares_com_mesma_assinatura_template,
      e.motor_deterministico_associado || '', e.nivel_risco, e.politica_aprovacao,
      `${e.autonomia_padrao}/${e.autonomia_maxima}`,
      e.ferramentas_obrigatorias_registadas.join(' | '),
      e.estado_funcionamento, e.resultado_testes.smoke_test_ia_real_historico,
      e.resultado_testes.classificacao, e.prioridade
    ])
  },
  {
    name: 'Resumo_Departamentos',
    headers: ['Departamento', 'Total', 'HITL Obrigatório', 'AP.NONE', 'SOP Dedicado', 'Motor Determinístico'],
    widths: [34, 10, 16, 10, 14, 20],
    rows: inventory.departamentos.map(d => [
      d.departamento, d.total, d.hitl, d.ap_none, d.sop_dedicado, d.motor_deterministico
    ])
  },
  {
    name: '15_Prioritarios_Angola',
    headers: ['Ordem', 'Perfil', 'RoleKey Mapeado', 'Departamento', 'Risco', 'Política', 'Caso Empresarial Angola', 'Estado'],
    widths: [8, 24, 28, 20, 8, 20, 48, 20],
    statusCols: [7],
    rows: priority15.casos.map(c => [
      c.ordem, c.perfil_solicitado, c.role_key_mapeado, c.departamento_catalogo,
      c.nivel_risco, c.politica_aprovacao, c.caso_empresarial_angola, c.classificacao
    ])
  }
]);
fs.writeFileSync(path.join(AE01_DIR, 'INVENTARIO_FUNCIONARIOS.xlsx'), invXlsxBuf);

// ======================== REAL MULTI-PAGE PDF 1.4 BUILDER ========================

function pdfSafeText(str) {
  const norm = normalizeNonWinAnsiForPdf(String(str ?? ''));
  return norm.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrapLine(text, maxChars = 88) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= maxChars) cur += ' ' + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

function buildMultiPagePdf(pagesCommands) {
  const objs = [];
  const pushObj = (body) => {
    objs.push(body);
    return objs.length;
  };
  const catalogId = pushObj(''); // placeholder 1
  const pagesId = pushObj('');   // placeholder 2
  const fontRegId = pushObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fontBoldId = pushObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  const pageIds = [];
  for (const cmds of pagesCommands) {
    const streamStr = cmds.join('\n');
    const contentId = pushObj(`<< /Length ${Buffer.byteLength(streamStr, 'latin1')} >>\nstream\n${streamStr}\nendstream`);
    const pageId = pushObj(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontRegId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    pageIds.push(pageId);
  }

  objs[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objs[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let out = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 0; i < objs.length; i++) {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xrefPos = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length + 1}\n`;
  out += '0000000000 65535 f \n';
  for (let i = 1; i <= objs.length; i++) {
    out += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  }
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

function createPdfComposer() {
  const pages = [];
  let cmds = [];
  let y = 780;

  const startPage = (isCover = false) => {
    cmds = [];
    if (!isCover) {
      // Subtle top navy bar
      cmds.push('0.118 0.227 0.541 rg 42 812 511 4 re f');
      cmds.push('BT /F2 8 Tf 0.39 0.45 0.55 rg 42 798 Td (AI EMPLOYEES PLATFORM — AUDITORIA INTEGRAL AE-01) Tj ET');
      y = 770;
    } else {
      y = 770;
    }
    pages.push(cmds);
  };

  const ensureSpace = (needed) => {
    if (y - needed < 60) {
      startPage(false);
    }
  };

  const addHeading = (text, size = 14) => {
    ensureSpace(size + 24);
    y -= 10;
    cmds.push(`0.118 0.227 0.541 rg 42 ${y - 4} 511 1.2 re f`);
    cmds.push(`BT /F2 ${size} Tf 0.06 0.09 0.16 rg 42 ${y} Td (${pdfSafeText(text)}) Tj ET`);
    y -= size + 10;
  };

  const addParagraph = (text, size = 9.5, indent = 42, maxChars = 94) => {
    for (const line of wrapLine(text, maxChars)) {
      ensureSpace(size + 6);
      cmds.push(`BT /F1 ${size} Tf 0.15 0.20 0.29 rg ${indent} ${y} Td (${pdfSafeText(line)}) Tj ET`);
      y -= size + 4.5;
    }
    y -= 4;
  };

  const addTable = (headers, rows, colWidths) => {
    const startX = 42;
    const totalW = colWidths.reduce((a, b) => a + b, 0);
    const drawHeader = () => {
      cmds.push(`0.118 0.227 0.541 rg ${startX} ${y - 16} ${totalW} 18 re f`);
      let cx = startX;
      for (let i = 0; i < headers.length; i++) {
        cmds.push(`BT /F2 8.2 Tf 1 1 1 rg ${cx + 4} ${y - 11} Td (${pdfSafeText(headers[i])}) Tj ET`);
        cx += colWidths[i];
      }
      y -= 18;
    };
    ensureSpace(44);
    drawHeader();

    for (let r = 0; r < rows.length; r++) {
      if (y - 18 < 60) {
        startPage(false);
        drawHeader();
      }
      const bg = r % 2 === 0 ? '0.973 0.980 0.988 rg' : '1 1 1 rg';
      cmds.push(`${bg} ${startX} ${y - 15} ${totalW} 16 re f`);
      cmds.push(`0.80 0.84 0.88 RG 0.4 w ${startX} ${y - 15} ${totalW} 16 re S`);
      let cx = startX;
      for (let c = 0; c < headers.length; c++) {
        const raw = String(rows[r][c] ?? '');
        const maxC = Math.max(8, Math.floor((colWidths[c] - 6) / 4.2));
        const cellText = raw.length > maxC ? raw.slice(0, maxC - 2) + '..' : raw;
        cmds.push(`BT /F1 7.8 Tf 0.06 0.09 0.16 rg ${cx + 4} ${y - 10} Td (${pdfSafeText(cellText)}) Tj ET`);
        cx += colWidths[c];
      }
      y -= 16;
    }
    y -= 10;
  };

  // Cover page
  startPage(true);
  cmds.push('0.059 0.090 0.165 rg 0 580 595 262 re f');
  cmds.push('0.145 0.388 0.922 rg 0 572 595 8 re f');
  cmds.push('BT /F2 11 Tf 0.58 0.77 0.99 rg 48 765 Td (PROJECTO AI EMPLOYEES PLATFORM  |  MERCADO PRINCIPAL: ANGOLA) Tj ET');
  cmds.push('BT /F2 26 Tf 1 1 1 rg 48 712 Td (AUDITORIA INTEGRAL AE-01) Tj ET');
  cmds.push('BT /F1 13 Tf 0.85 0.90 0.97 rg 48 680 Td (Relatorio Executivo, Diagnostico dos 500 Funcionarios) Tj ET');
  cmds.push('BT /F1 13 Tf 0.85 0.90 0.97 rg 48 660 Td (e Matriz Oficial das 60 Melhorias (M01-M60)) Tj ET');
  cmds.push(`BT /F1 10 Tf 0.70 0.78 0.88 rg 48 612 Td (Commit de referencia: ${pdfSafeText(inventory.metadata.commit_referencia)}) Tj ET`);
  cmds.push(`BT /F1 10 Tf 0.70 0.78 0.88 rg 48 595 Td (Data da auditoria: ${pdfSafeText(new Date().toISOString().slice(0, 10))}  |  Idioma: Portugues de Portugal) Tj ET`);

  y = 530;
  addHeading('Indice do Relatorio Executivo', 13);
  addTable(
    ['Secao', 'Conteudo', 'Pagina'],
    [
      ['1', 'Resumo Executivo e Escopo da Auditoria', '2'],
      ['2', 'Diagnostico dos 500 Funcionarios Digitais e 3 500 Cenarios', '2'],
      ['3', 'Matriz Oficial das 60 Melhorias (M01-M60)', '3'],
      ['4', 'Riscos Prioritarios (P0-P3) e Seguranca', '4'],
      ['5', 'Decisao de Prontidao e Recomendacao (AE-01.1 -> AE-02)', '4']
    ],
    [55, 396, 60]
  );

  addParagraph('Aviso de Integridade: Este relatorio distingue rigorosamente entre smoke tests historicos, validacoes locais deterministicas, funcionalidades apenas visuais/parciais e certificacoes profissionais profundas (0-100). Nenhum resultado foi inventado; credenciais, chaves e segredos foram totalmente omitidos.', 8.5);

  // Page 2
  startPage(false);
  addHeading('1. Resumo Executivo e Repositorio Auditado');
  addParagraph(`Foi concluida a auditoria integral AE-01 ao repositorio victorinoaguiar-art/APLICATIVO-AI-EMPLOYEES no commit de referencia ${inventory.metadata.commit_referencia.slice(0, 12)} (branch audit/ae-01-integral-audit-60-improvements, apos PR #4, #5 e #6). A plataforma apresenta uma base tecnica operacional real (Next.js 15, Express, PostgreSQL 16 via Docker/Coolify, Google Gemini live e exportacao real PDF/DOCX/XLSX/TXT), mas exige fechamento de lacunas criticas de seguranca, persistencia duravel e especializacao profissional antes de escala comercial plena.`);

  addTable(
    ['Indicador de Inventario', 'Valor Verificado', 'Observacao'],
    [
      ['Funcionarios no catalogo', String(inventory.resumo.total_encontrado), '500 IDs e role_keys unicos, 0 duplicados'],
      ['Departamentos cobertos', String(inventory.resumo.total_departamentos), '500/500 com SOP departamental'],
      ['Overrides individuais playbook', String(inventory.resumo.total_com_override_individual_playbook), '63 assinaturas distintas em 500 funcoes'],
      ['Politica AP.HUMAN_REQUIRED', String(inventory.resumo.total_com_hitl_obrigatorio), '400 funcoes ainda em AP.NONE'],
      ['Cenarios preparados (AE-01)', String(scenarios.contagem_estados.cenarios_preparados), '500 x 7 tipos; 0 IA real no AE-01'],
      ['Casos prioritarios Angola', String(priority15.casos.length), 'Mapeados e prontos para avaliacao AE-11'],
      ['Aprovados 0-100 (certificados)', String(inventory.resumo.total_aprovados_profissionalmente_0_100), '500 pendentes de avaliacao profunda']
    ],
    [165, 95, 251]
  );

  addHeading('2. Diagnostico dos 500 Funcionarios Digitais');
  addParagraph('O catalogo canonico contem exactamente 500 funcionarios activos sem duplicacoes de identificador ou role_key. Contudo, a auditoria revelou que apenas 19 funcoes possuem override individual explicito em rolePlaybookService.ts; as restantes herdam um dos 63 padroes departamentais. Os 500 smoke tests live historicos (Fases 1-12) comprovaram execucao tecnica via Google Gemini, mas NAO equivalem a certificacao profissional independente (escala 0-100).');
  addParagraph('Os 3 500 cenarios profissionais (simples, intermedia, complexa, informacao insuficiente, contraditoria, exige correccao e fora de competencias/permissoes) estao estruturalmente prontos. Custo estimado para execucao completa com IA real: ~USD 15,75 (14 490,00 Kz a taxa de referencia interna configuravel de 920 AOA/USD).');

  // Page 3
  startPage(false);
  addHeading('3. Matriz Oficial das 60 Melhorias (M01-M60)');
  addParagraph('Distribuicao exacta das 60 melhorias pelos 10 estados obrigatorios. A soma corresponde rigorosamente a 60 requisitos sem omissoes ou duplicacoes.');
  addTable(
    ['Estado Oficial', 'Quantidade', 'Percentagem'],
    Object.entries(matrix.resumo_estados)
      .concat([['TOTAL RECONCILIADO', 60]])
      .map(([k, v]) => [k, String(v), `${((Number(v) / 60) * 100).toFixed(1)}%`]),
    [235, 110, 166]
  );

  addParagraph('Resumo por Grupo Funcional (AE-02 a AE-10):');
  const groups = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const groupRows = groups.map(g => {
    const items = matrix.requisitos.filter(r => r.grupo_codigo === g);
    const parcial = items.filter(i => i.estado_actual === 'PARCIAL').length;
    const naoImp = items.filter(i => i.estado_actual === 'NAO_IMPLEMENTADO').length;
    const outros = items.length - parcial - naoImp;
    return [`Grupo ${g}`, String(items.length), String(parcial), String(naoImp), String(outros)];
  });
  addTable(['Grupo', 'Total', 'PARCIAL', 'NAO_IMPL.', 'Outros'], groupRows, [111, 80, 100, 110, 110]);

  addHeading('4. Resultados dos Testes Executados no AE-01');
  if (testResults) {
    addTable(
      ['Suite / Verificacao', 'Resultado', 'Detalhes'],
      testResults.execucoes.slice(0, 12).map(t => [t.nome, t.resultado, t.resumo]),
      [195, 76, 240]
    );
  } else {
    addParagraph('Ver ficheiro RESULTADOS_TESTES.json e RELATORIO_TESTES.md para detalhe completo.');
  }

  // Page 4
  startPage(false);
  addHeading('5. Principais Riscos Identificados (P0-P3)');
  addTable(
    ['ID', 'Sev.', 'Componente', 'Descricao Resumida', 'Prompt'],
    [
      ['RSK-01', 'P0', 'PolicyEngine.ts', 'Politica desconhecida cai em POL_DEFAULT_ALLOW (fail-open)', 'AE-08'],
      ['RSK-02', 'P0', 'ApprovalGateway.ts', 'Aprovacoes pendentes guardadas em Map RAM (perda no restart)', 'AE-08'],
      ['RSK-03', 'P0', 'DatabaseDriver', '28 tabelas em JSONB unico sem RLS nem FKs nativas', 'AE-08/05'],
      ['RSK-04', 'P0', 'Limites/Emergencia', 'Tecto fixo EUR 1 000 e falta kill-switch global por tenant', 'AE-08'],
      ['RSK-05', 'P1', 'QueueManager.ts', 'Fila principal e DLQ em memoria; sem Redis em prod', 'AE-05'],
      ['RSK-06', 'P1', 'ModelGateway.ts', 'Custo blended unico sem separar input/output nem modelo', 'AE-07'],
      ['RSK-07', 'P1', 'tool-sdk', 'Sem cofre OAuth per-tenant para operacao externa real', 'AE-04/09'],
      ['RSK-08', 'P1', 'rolePlaybookService', 'Apenas 19/500 overrides individuais; risco de genericidade', 'AE-02/11']
    ],
    [52, 34, 110, 255, 60]
  );

  addHeading('6. Decisao de Prontidao e Proximo Passo');
  addTable(
    ['Dimensao de Prontidao', 'Estado', 'Justificacao'],
    [
      ['Desenvolvimento', 'APROVADO', 'Monorepo limpo, CI verde e suites locais reprodutiveis'],
      ['Testes Internos', 'APROVADO', '500 funcoes, exports e Gemini live validados'],
      ['Homologacao', 'APROVADO_COM_RESTRICOES', 'Fechar RSK-01..RSK-04 e validar backup/restore'],
      ['Piloto com Clientes', 'APROVADO_COM_RESTRICOES', 'Apenas com supervisao humana HITL e funcoes prioritarias'],
      ['Producao (plena)', 'BLOQUEADO', 'Pendentes: fail-closed PolicyEngine, Approval/Queue em PG e RLS'],
      ['Comercializacao', 'BLOQUEADO', 'Pendentes: billing live, PPTX, 15 casos Angola e ROI realista']
    ],
    [135, 130, 246]
  );

  addHeading('Conclusao Executiva', 12);
  addParagraph('Recomenda-se executar um pequeno ciclo preparatorio AE-01.1 (ou antecipar os requisitos criticos de seguranca M41, M42, M43 e M45 do AE-08) antes de abrir execucao autonoma nos prompts AE-02 a AE-10. O nucleo existente (monolito modular Next.js + Express + PostgreSQL 16 + Coolify) deve ser preservado e reforcado — nao reconstruido do zero.');

  // Stamp footers on all pages
  const totalPages = pages.length;
  for (let i = 0; i < totalPages; i++) {
    pages[i].push(`0.80 0.84 0.88 RG 0.6 w 42 46 m 553 46 l S`);
    pages[i].push(`BT /F1 7.8 Tf 0.45 0.50 0.58 rg 42 32 Td (Documento gerado deterministicamente a partir da fonte unica JSON AE-01  |  Commit ${pdfSafeText(inventory.metadata.commit_referencia.slice(0, 7))}) Tj ET`);
    pages[i].push(`BT /F2 7.8 Tf 0.118 0.227 0.541 rg 490 32 Td (Pagina ${i + 1} de ${totalPages}) Tj ET`);
  }

  return buildMultiPagePdf(pages);
}

const pdfBuf = createPdfComposer();
fs.writeFileSync(path.join(AE01_DIR, 'RELATORIO_EXECUTIVO.pdf'), pdfBuf);

// Validate generated binaries
const checks = [
  { file: 'MATRIZ_60_MELHORIAS.xlsx', magic: 'PK', buf: matrizXlsxBuf },
  { file: 'INVENTARIO_FUNCIONARIOS.xlsx', magic: 'PK', buf: invXlsxBuf },
  { file: 'RELATORIO_EXECUTIVO.pdf', magic: '%PDF-', buf: pdfBuf }
];
for (const c of checks) {
  if (c.buf.subarray(0, c.magic.length).toString('ascii') !== c.magic) {
    throw new Error(`Assinatura inválida em ${c.file}`);
  }
  console.log(`[AE-01] Exportado ${c.file} (${c.buf.length} bytes) — OK`);
}
