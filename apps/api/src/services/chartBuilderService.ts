/**
 * Zero-dependency Chart Builder & PDF Unicode/Emoji Normalizer.
 * Generates:
 * 1. Vector bar charts inside PDF content streams.
 * 2. Real 640x320 RGB PNG bar charts (with built-in 5x7 bitmap font) for Word (.docx).
 * 3. Native OOXML DrawingML + Chart XML parts (<c:barChart>) for Excel (.xlsx).
 */

import { deflateSync } from 'node:zlib';

export interface ChartSeriesData {
  title: string;
  seriesName: string;
  labels: string[];
  values: number[];
  unit?: string;
}

function escapeXmlLocal(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function parseLocaleNum(raw: string): number | null {
  const cleaned = String(raw || '')
    .replace(/\*\*/g, '')
    .replace(/(AOA|Kz|EUR|USD|€|\$|%)/gi, '')
    .replace(/\s/g, '')
    .trim();
  if (!cleaned || !/^[-+]?\d[\d.,]*$/.test(cleaned)) return null;
  let norm = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    norm = cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned.replace(/,/g, '');
  } else if (cleaned.includes(',')) {
    norm = /,\d{1,2}$/.test(cleaned) ? cleaned.replace(',', '.') : cleaned.replace(/,/g, '');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    norm = cleaned.replace(/\./g, '');
  }
  const n = Number(norm);
  return Number.isFinite(n) ? n : null;
}

export function normalizeNonWinAnsiForPdf(raw: string): string {
  return String(raw || '')
    .replace(/[\u2713\u2714\u2705]/g, '[OK]')
    .replace(/[\u2717\u2718\u274C]/g, '[X]')
    .replace(/[\u26A0\uFE0F]/g, '[!]')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u2194/g, '<->')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2260/g, '!=')
    .replace(/\u00D7/g, 'x')
    .replace(/\u00F7/g, '/')
    .replace(/\u2248/g, '~')
    .replace(/\u221E/g, 'inf')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    // Remove emojis / surrogate pairs / symbols outside Latin-1 + bullet/euro
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF\u2022\u20AC]/g, '');
}

export function extractChartSeriesFromTable(
  headers: string[],
  rows: string[][],
  fallbackTitle = 'Comparativo de Valores'
): ChartSeriesData | null {
  if (!headers || headers.length < 2 || !rows || rows.length < 2) return null;

  const usableRows = rows.filter(r => {
    const first = String(r[0] || '').trim();
    return first && !/^(total|subtotal|soma)\b/i.test(first);
  }).slice(0, 8);
  if (usableRows.length < 2) return null;

  let bestCol = -1;
  let bestScore = 0;
  let bestValues: number[] = [];

  for (let c = 1; c < headers.length; c++) {
    const h = String(headers[c] || '');
    if (/^(id|n[ºo]|nif|data|date|ref|c[oó]d|conta|artigo)/i.test(h)) continue;
    const vals = usableRows.map(r => parseLocaleNum(r[c] || ''));
    const validPositive = vals.filter((v): v is number => v !== null && v > 0);
    if (validPositive.length >= 2) {
      const score = validPositive.length * 1000 + (validPositive.reduce((a, b) => a + b, 0) > 100 ? 500 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestCol = c;
        bestValues = vals.map(v => (v !== null && v > 0 ? v : 0));
      }
    }
  }

  if (bestCol < 0 || Math.max(...bestValues) <= 0) return null;

  return {
    title: `${fallbackTitle} (${String(headers[bestCol] || 'Valor').replace(/\*\*/g, '')})`.slice(0, 62),
    seriesName: String(headers[bestCol] || 'Valor').replace(/\*\*/g, '').slice(0, 40),
    labels: usableRows.map(r => String(r[0] || '').replace(/\*\*/g, '').trim().slice(0, 22)),
    values: bestValues
  };
}

function fmtShortNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return n % 1 === 0 ? String(n) : n.toFixed(2);
}

export function renderPdfVectorBarChartOps(
  chart: ChartSeriesData,
  opts: {
    x: number;
    yTop: number;
    width: number;
    brandRgb: string;
    encodeText: (s: string) => string;
  }
): { ops: string[]; height: number } {
  const rowH = 18;
  const headerH = 26;
  const footerPad = 12;
  const height = headerH + chart.labels.length * rowH + footerPad;
  const yBottom = opts.yTop - height;
  const maxVal = Math.max(...chart.values, 1);

  const labelW = 135;
  const valueW = 62;
  const barX = opts.x + labelW;
  const barMaxW = Math.max(80, opts.width - labelW - valueW - 14);

  const ops: string[] = [];
  ops.push(`0.97 0.98 0.99 rg ${opts.x.toFixed(2)} ${yBottom.toFixed(2)} ${opts.width.toFixed(2)} ${height.toFixed(2)} re f`);
  ops.push(`0.80 0.84 0.90 RG 0.6 w ${opts.x.toFixed(2)} ${yBottom.toFixed(2)} ${opts.width.toFixed(2)} ${height.toFixed(2)} re S`);
  ops.push(`${opts.brandRgb} rg BT /F2 9 Tf ${(opts.x + 10).toFixed(2)} ${(opts.yTop - 16).toFixed(2)} Td (${opts.encodeText(`Gráfico: ${chart.title}`)}) Tj ET`);

  // Gridlines (25%, 50%, 75%, 100%)
  for (const frac of [0.25, 0.5, 0.75, 1]) {
    const gx = barX + barMaxW * frac;
    ops.push(`0.88 0.91 0.95 RG 0.4 w ${gx.toFixed(2)} ${(yBottom + 8).toFixed(2)} m ${gx.toFixed(2)} ${(opts.yTop - headerH + 2).toFixed(2)} l S`);
  }

  for (let i = 0; i < chart.labels.length; i++) {
    const cy = opts.yTop - headerH - i * rowH - 12;
    const val = chart.values[i] || 0;
    const bw = Math.max(2, (val / maxVal) * barMaxW);
    ops.push(`0.18 0.22 0.30 rg BT /F1 7.2 Tf ${(opts.x + 8).toFixed(2)} ${(cy + 2).toFixed(2)} Td (${opts.encodeText(chart.labels[i].slice(0, 24))}) Tj ET`);
    ops.push(`${opts.brandRgb} rg ${barX.toFixed(2)} ${cy.toFixed(2)} ${bw.toFixed(2)} 10 re f`);
    ops.push(`0.20 0.25 0.34 rg BT /F2 7.0 Tf ${(barX + barMaxW + 6).toFixed(2)} ${(cy + 2).toFixed(2)} Td (${opts.encodeText(fmtShortNum(val))}) Tj ET`);
  }

  return { ops, height };
}

// Compact 5x7 uppercase ASCII bitmap font for PNG chart rasterization (and OCR test images)
const FONT_5X7: Record<string, number[]> = {
  ' ': [0, 0, 0, 0, 0, 0, 0],
  '-': [0, 0, 0, 31, 0, 0, 0],
  '.': [0, 0, 0, 0, 0, 12, 12],
  ':': [0, 12, 12, 0, 12, 12, 0],
  '/': [1, 2, 4, 8, 16, 0, 0],
  '(': [2, 4, 8, 8, 8, 4, 2],
  ')': [8, 4, 2, 2, 2, 4, 8],
  '%': [24, 25, 2, 4, 8, 19, 3],
  '0': [14, 17, 19, 21, 25, 17, 14],
  '1': [4, 12, 4, 4, 4, 4, 14],
  '2': [14, 17, 1, 2, 4, 8, 31],
  '3': [30, 1, 1, 14, 1, 1, 30],
  '4': [2, 6, 10, 18, 31, 2, 2],
  '5': [31, 16, 30, 1, 1, 17, 14],
  '6': [6, 8, 16, 30, 17, 17, 14],
  '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14],
  '9': [14, 17, 17, 15, 1, 2, 12],
  'A': [14, 17, 17, 31, 17, 17, 17],
  'B': [30, 17, 17, 30, 17, 17, 30],
  'C': [14, 17, 16, 16, 16, 17, 14],
  'D': [28, 18, 17, 17, 17, 18, 28],
  'E': [31, 16, 16, 30, 16, 16, 31],
  'F': [31, 16, 16, 30, 16, 16, 16],
  'G': [14, 17, 16, 23, 17, 17, 15],
  'H': [17, 17, 17, 31, 17, 17, 17],
  'I': [14, 4, 4, 4, 4, 4, 14],
  'J': [7, 2, 2, 2, 2, 18, 12],
  'K': [17, 18, 20, 24, 20, 18, 17],
  'L': [16, 16, 16, 16, 16, 16, 31],
  'M': [17, 27, 21, 21, 17, 17, 17],
  'N': [17, 25, 21, 19, 17, 17, 17],
  'O': [14, 17, 17, 17, 17, 17, 14],
  'P': [30, 17, 17, 30, 16, 16, 16],
  'Q': [14, 17, 17, 17, 21, 18, 13],
  'R': [30, 17, 17, 30, 20, 18, 17],
  'S': [15, 16, 16, 14, 1, 1, 30],
  'T': [31, 4, 4, 4, 4, 4, 4],
  'U': [17, 17, 17, 17, 17, 17, 14],
  'V': [17, 17, 17, 17, 17, 10, 4],
  'W': [17, 17, 17, 21, 21, 27, 17],
  'X': [17, 17, 10, 4, 10, 17, 17],
  'Y': [17, 17, 10, 4, 4, 4, 4],
  'Z': [31, 1, 2, 4, 8, 16, 31]
};

const PNG_CRC = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  PNG_CRC[i] = c >>> 0;
}
function pngCrc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = PNG_CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function makePngChunk(type: string, data: Buffer): Buffer {
  const t = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(pngCrc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function asciiUpper(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

export function renderBitmapTextToRgb(
  rgb: Buffer,
  w: number,
  h: number,
  text: string,
  startX: number,
  startY: number,
  scale: number,
  color: [number, number, number]
): void {
  const str = asciiUpper(text);
  let cx = startX;
  for (const ch of str) {
    const glyph = FONT_5X7[ch] || FONT_5X7[' '];
    for (let gy = 0; gy < 7; gy++) {
      const rowBits = glyph[gy];
      for (let gx = 0; gx < 5; gx++) {
        if ((rowBits & (1 << (4 - gx))) !== 0) {
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) {
              const px = cx + gx * scale + sx;
              const py = startY + gy * scale + sy;
              if (px >= 0 && px < w && py >= 0 && py < h) {
                const idx = (py * w + px) * 3;
                rgb[idx] = color[0];
                rgb[idx + 1] = color[1];
                rgb[idx + 2] = color[2];
              }
            }
          }
        }
      }
    }
    cx += 6 * scale;
  }
}

export function encodeRgbToPng(w: number, h: number, rgb: Buffer): Buffer {
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0;
    rgb.copy(raw, y * (1 + w * 3) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', deflateSync(raw)),
    makePngChunk('IEND', Buffer.alloc(0))
  ]);
}

export function renderPngBarChartBuffer(chart: ChartSeriesData, brandHex = '1E3A8A'): Buffer {
  const w = 640;
  const h = Math.max(220, 76 + chart.labels.length * 32);
  const rgb = Buffer.alloc(w * h * 3);
  // Fill clean light background (#F8FAFC)
  for (let i = 0; i < w * h; i++) {
    rgb[i * 3] = 248; rgb[i * 3 + 1] = 250; rgb[i * 3 + 2] = 252;
  }

  const hex = brandHex.replace(/^#/, '');
  const br = parseInt(hex.slice(0, 2), 16) || 30;
  const bg = parseInt(hex.slice(2, 4), 16) || 58;
  const bb = parseInt(hex.slice(4, 6), 16) || 138;

  const fillRect = (rx: number, ry: number, rw: number, rh: number, c: [number, number, number]) => {
    const x0 = Math.max(0, Math.round(rx));
    const y0 = Math.max(0, Math.round(ry));
    const x1 = Math.min(w, Math.round(rx + rw));
    const y1 = Math.min(h, Math.round(ry + rh));
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const idx = (y * w + x) * 3;
        rgb[idx] = c[0]; rgb[idx + 1] = c[1]; rgb[idx + 2] = c[2];
      }
    }
  };

  // Outer border & top accent bar
  fillRect(0, 0, w, 5, [br, bg, bb]);
  fillRect(0, h - 1, w, 1, [203, 213, 225]);
  fillRect(0, 0, 1, h, [203, 213, 225]);
  fillRect(w - 1, 0, 1, h, [203, 213, 225]);

  renderBitmapTextToRgb(rgb, w, h, chart.title.slice(0, 48), 18, 18, 2, [br, bg, bb]);

  const maxVal = Math.max(...chart.values, 1);
  const barStartX = 185;
  const barMaxW = 355;

  // Vertical gridlines
  for (const frac of [0.25, 0.5, 0.75, 1]) {
    fillRect(barStartX + barMaxW * frac, 48, 1, h - 66, [226, 232, 240]);
  }

  for (let i = 0; i < chart.labels.length; i++) {
    const y = 56 + i * 32;
    const val = chart.values[i] || 0;
    const bw = Math.max(4, (val / maxVal) * barMaxW);
    renderBitmapTextToRgb(rgb, w, h, chart.labels[i].slice(0, 22), 18, y + 4, 1, [30, 41, 59]);
    fillRect(barStartX, y, bw, 18, [br, bg, bb]);
    renderBitmapTextToRgb(rgb, w, h, fmtShortNum(val), barStartX + barMaxW + 10, y + 4, 1, [51, 65, 85]);
  }

  return encodeRgbToPng(w, h, rgb);
}

export function buildXlsxNativeChartParts(opts: {
  title: string;
  sheetName: string;
  labelRange: string;
  valueRange: string;
  fromCol?: number;
  fromRow?: number;
  toCol?: number;
  toRow?: number;
  brandHex?: string;
}): { chartXml: string; drawingXml: string; drawingRelsXml: string; sheetRelsXml: string } {
  const brand = (opts.brandHex || '1E3A8A').replace(/^#/, '').toUpperCase();
  const fc = opts.fromCol ?? 0;
  const fr = opts.fromRow ?? 16;
  const tc = opts.toCol ?? 8;
  const tr = opts.toRow ?? 32;
  const escapedSheet = escapeXmlLocal(opts.sheetName);

  const chartXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<c:lang val="pt-PT"/>' +
    '<c:chart>' +
    `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="pt-PT" sz="1200" b="1"/><a:t>${escapeXmlLocal(opts.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` +
    '<c:plotArea><c:layout/>' +
    '<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>' +
    '<c:ser><c:idx val="0"/><c:order val="0"/>' +
    `<c:tx><c:v>${escapeXmlLocal(opts.title)}</c:v></c:tx>` +
    `<c:spPr><a:solidFill><a:srgbClr val="${brand}"/></a:solidFill></c:spPr>` +
    `<c:cat><c:strRef><c:f>${escapedSheet}!${opts.labelRange}</c:f></c:strRef></c:cat>` +
    `<c:val><c:numRef><c:f>${escapedSheet}!${opts.valueRange}</c:f></c:numRef></c:val>` +
    '</c:ser>' +
    '<c:axId val="111"/><c:axId val="222"/>' +
    '</c:barChart>' +
    '<c:catAx><c:axId val="111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:tickLblPos val="nextTo"/><c:crossAx val="222"/><c:crosses val="autoZero"/></c:catAx>' +
    '<c:valAx><c:axId val="222"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines/><c:tickLblPos val="nextTo"/><c:crossAx val="111"/><c:crosses val="autoZero"/></c:valAx>' +
    '</c:plotArea>' +
    '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>' +
    '<c:plotVisOnly val="1"/>' +
    '</c:chart></c:chartSpace>';

  const drawingXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<xdr:twoCellAnchor>' +
    `<xdr:from><xdr:col>${fc}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${fr}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
    `<xdr:to><xdr:col>${tc}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${tr}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>` +
    '<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="Grafico1"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>' +
    '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>' +
    '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart r:id="rId1"/></a:graphicData></a:graphic>' +
    '</xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>';

  const drawingRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart1.xml"/>' +
    '</Relationships>';

  const sheetRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>' +
    '</Relationships>';

  return { chartXml, drawingXml, drawingRelsXml, sheetRelsXml };
}
