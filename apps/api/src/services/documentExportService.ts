import { createHash } from 'node:crypto';
import { deflateRawSync, deflateSync, inflateSync } from 'node:zlib';
import {
  buildXlsxNativeChartParts,
  ChartSeriesData,
  extractChartSeriesFromTable,
  normalizeNonWinAnsiForPdf,
  renderPdfVectorBarChartOps,
  renderPngBarChartBuffer
} from './chartBuilderService.js';

export type ExportFormat = 'pdf' | 'xlsx' | 'docx' | 'pptx' | 'csv' | 'json' | 'txt';

export interface CompanyBrandingConfig {
  companyName: string;
  nif?: string;
  address?: string;
  city?: string;
  country?: string;
  phone?: string;
  email?: string;
  website?: string;
  primaryColor: string;
  footerText?: string;
  logoBase64?: string | null;
  logoMimeType?: string | null;
}

export interface DocumentTraceabilityInfo {
  executionMode: string;
  deterministicEngine?: string | null;
  modelProvider?: string | null;
  modelName?: string | null;
  knowledgeSources?: string[];
  verificationNote?: string;
}

export interface ExportableTaskInput {
  id: string;
  title?: string;
  roleKey?: string;
  displayName?: string;
  customName?: string | null;
  department?: string;
  output: string;
  completedAt?: string;
  preferredOutputFormat?: string;
  traceability?: DocumentTraceabilityInfo;
}

export interface ExportedFileResult {
  format: ExportFormat;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  sha256: string;
  sizeBytes: number;
}

type DocBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'bullet'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'table'; headers: string[]; rows: string[][] };

// ======================== CRC32 & ZIP BUILDER (OOXML) ========================

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZipArchive(entries: Array<{ name: string; data: Buffer | string }>): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const raw = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8');
    const compressed = deflateRawSync(raw);
    const crc = crc32(raw);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);
    localParts.push(local, compressed);

    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(compressed.length, 20);
    cd.writeUInt32LE(raw.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    nameBuf.copy(cd, 46);
    cdParts.push(cd);

    offset += local.length + compressed.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

// ======================== SHARED TEXT / COLOR HELPERS ========================

export function escapeXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function normalizeHexColor(raw?: string): string {
  const s = String(raw || '').trim().replace(/^#/, '');
  return /^[0-9a-fA-F]{6}$/.test(s) ? s.toUpperCase() : '1E3A8A';
}

function hexToRgbUnit(hex: string): [number, number, number] {
  const h = normalizeHexColor(hex);
  return [
    parseInt(h.slice(0, 2), 16) / 255,
    parseInt(h.slice(2, 4), 16) / 255,
    parseInt(h.slice(4, 6), 16) / 255
  ];
}

function stripInlineMarkdown(s: string): string {
  return s
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .trim();
}

function sanitizeFileSlug(raw: string): string {
  return String(raw || 'documento')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60)
    .toLowerCase() || 'documento';
}

export function formatDatePt(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function parseLocaleNumberStrict(raw: string): number | null {
  const s = String(raw || '').trim().replace(/\s/g, '').replace(/AOA|USD|EUR|Kz/gi, '');
  if (!s || !/^[-+]?\d[\d.,]*$/.test(s)) return null;
  let normalized = s;
  if (s.includes(',') && s.includes('.')) {
    normalized = s.lastIndexOf(',') > s.lastIndexOf('.')
      ? s.replace(/\./g, '').replace(',', '.')
      : s.replace(/,/g, '');
  } else if (s.includes(',')) {
    const parts = s.split(',');
    normalized = parts[1] && parts[1].length <= 2 ? s.replace(',', '.') : s.replace(/,/g, '');
  }
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

function parseMarkdownBlocks(rawText: string): DocBlock[] {
  const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: DocBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line || /^---+$/.test(line) || /^===+$/.test(line)) {
      i++;
      continue;
    }

    // Markdown table block
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?\s*[-:]+[\s|:-]*\|?\s*$/.test(lines[i + 1])) {
      const splitRow = (r: string) =>
        r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => stripInlineMarkdown(c));
      const headers = splitRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(splitRow(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Heading (#, ##, ###)
    const hMatch = line.match(/^(#{1,4})\s+(.*)$/);
    if (hMatch) {
      blocks.push({ type: 'heading', level: Math.min(3, hMatch[1].length), text: stripInlineMarkdown(hMatch[2]) });
      i++;
      continue;
    }

    // Bold standalone section heading (e.g. **1) Resumo Executivo**)
    const boldHeading = line.match(/^\*\*(\d+[).].*?)\*\*$/);
    if (boldHeading) {
      blocks.push({ type: 'heading', level: 2, text: boldHeading[1].trim() });
      i++;
      continue;
    }

    // Bullet item
    const bMatch = line.match(/^[-*•]\s+(.*)$/);
    if (bMatch) {
      blocks.push({ type: 'bullet', text: bMatch[1].trim() });
      i++;
      continue;
    }

    // Numbered list item
    const nMatch = line.match(/^(\d+)\.\s+(.*)$/);
    if (nMatch && !/^(Resumo Executivo|An[aá]lise T[eé]cnica|Riscos|Pr[oó]ximos Passos)/i.test(nMatch[2])) {
      blocks.push({ type: 'bullet', text: `${nMatch[1]}. ${nMatch[2].trim()}` });
      i++;
      continue;
    }

    // Paragraph
    blocks.push({ type: 'paragraph', text: line });
    i++;
  }

  return blocks;
}

export function buildContactLine(branding: CompanyBrandingConfig): string {
  return [
    branding.nif ? `NIF: ${branding.nif}` : '',
    [branding.address, branding.city, branding.country].filter(Boolean).join(', '),
    branding.phone ? `Tel: ${branding.phone}` : '',
    branding.email || '',
    branding.website || ''
  ].filter(Boolean).join('  |  ');
}

function decodeLogoBuffer(branding: CompanyBrandingConfig): { buffer: Buffer; ext: 'png' | 'jpg'; mime: string } | null {
  if (!branding.logoBase64) return null;
  try {
    const clean = branding.logoBase64.trim().replace(/^data:[^;]+;base64,/i, '');
    const buf = Buffer.from(clean, 'base64');
    if (buf.length < 8) return null;
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return { buffer: buf, ext: 'png', mime: 'image/png' };
    }
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return { buffer: buf, ext: 'jpg', mime: 'image/jpeg' };
    }
    return null;
  } catch {
    return null;
  }
}

// ======================== IMAGE DECODERS FOR PDF EMBEDDING ========================

interface PdfImageData {
  width: number;
  height: number;
  filter: '/DCTDecode' | '/FlateDecode';
  data: Buffer;
}

function parseJpegForPdf(buf: Buffer): PdfImageData | null {
  let offset = 2;
  while (offset + 9 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = buf[offset + 1];
    if (marker === 0xd8 || marker === 0xd9) {
      offset += 2;
      continue;
    }
    const len = buf.readUInt16BE(offset + 2);
    if (marker >= 0xc0 && marker <= 0xc3) {
      const height = buf.readUInt16BE(offset + 5);
      const width = buf.readUInt16BE(offset + 7);
      if (width > 0 && height > 0) {
        return { width, height, filter: '/DCTDecode', data: buf };
      }
      return null;
    }
    offset += 2 + len;
  }
  return null;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function parsePngForPdf(buf: Buffer): PdfImageData | null {
  try {
    let offset = 8;
    let width = 0;
    let height = 0;
    let bitDepth = 0;
    let colorType = 0;
    const idatChunks: Buffer[] = [];

    while (offset + 8 <= buf.length) {
      const len = buf.readUInt32BE(offset);
      const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
      const chunkData = buf.subarray(offset + 8, offset + 8 + len);
      offset += 12 + len;
      if (type === 'IHDR') {
        width = chunkData.readUInt32BE(0);
        height = chunkData.readUInt32BE(4);
        bitDepth = chunkData[8];
        colorType = chunkData[9];
        const interlace = chunkData[12];
        if (interlace !== 0 || bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
          return null;
        }
      } else if (type === 'IDAT') {
        idatChunks.push(chunkData);
      } else if (type === 'IEND') {
        break;
      }
    }

    if (!width || !height || idatChunks.length === 0) return null;
    const bpp = colorType === 6 ? 4 : 3;
    const stride = width * bpp;
    const inflated = inflateSync(Buffer.concat(idatChunks));
    if (inflated.length < height * (stride + 1)) return null;

    const recon = Buffer.alloc(height * stride);
    for (let y = 0; y < height; y++) {
      const filter = inflated[y * (stride + 1)];
      const rowStart = y * (stride + 1) + 1;
      const outStart = y * stride;
      const prevStart = (y - 1) * stride;
      for (let x = 0; x < stride; x++) {
        const raw = inflated[rowStart + x];
        const left = x >= bpp ? recon[outStart + x - bpp] : 0;
        const up = y > 0 ? recon[prevStart + x] : 0;
        const upLeft = y > 0 && x >= bpp ? recon[prevStart + x - bpp] : 0;
        let val = raw;
        if (filter === 1) val = (raw + left) & 0xff;
        else if (filter === 2) val = (raw + up) & 0xff;
        else if (filter === 3) val = (raw + Math.floor((left + up) / 2)) & 0xff;
        else if (filter === 4) val = (raw + paethPredictor(left, up, upLeft)) & 0xff;
        recon[outStart + x] = val;
      }
    }

    let rgb: Buffer;
    if (colorType === 6) {
      rgb = Buffer.alloc(width * height * 3);
      for (let i = 0, j = 0; i < width * height * 4; i += 4, j += 3) {
        const a = recon[i + 3] / 255;
        rgb[j] = Math.round(recon[i] * a + 255 * (1 - a));
        rgb[j + 1] = Math.round(recon[i + 1] * a + 255 * (1 - a));
        rgb[j + 2] = Math.round(recon[i + 2] * a + 255 * (1 - a));
      }
    } else {
      rgb = recon;
    }

    return {
      width,
      height,
      filter: '/FlateDecode',
      data: deflateSync(rgb)
    };
  } catch {
    return null;
  }
}

function getLogoForPdf(branding: CompanyBrandingConfig): PdfImageData | null {
  const logo = decodeLogoBuffer(branding);
  if (!logo) return null;
  return logo.ext === 'jpg' ? parseJpegForPdf(logo.buffer) : parsePngForPdf(logo.buffer);
}

// ======================== PDF GENERATOR (A4 MULTIPAGE + LETTERHEAD) ========================

const WIN_ANSI_EXTRA: Record<number, number> = {
  0x20ac: 0x80, // €
  0x2013: 0x96, // –
  0x2014: 0x97, // —
  0x2018: 0x91,
  0x2019: 0x92,
  0x201c: 0x93,
  0x201d: 0x94,
  0x2022: 0x95, // •
  0x2026: 0x85  // …
};

function encodePdfWinAnsi(text: string): string {
  const clean = normalizeNonWinAnsiForPdf(text)
    .replace(/[\u200B-\u200D\uFEFF]/g, '');
  let out = '';
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    if (code === 0x5c) {
      out += '\\\\';
    } else if (code === 0x28) {
      out += '\\(';
    } else if (code === 0x29) {
      out += '\\)';
    } else if (code >= 0x20 && code <= 0x7e) {
      out += clean[i];
    } else if (code >= 0xa0 && code <= 0xff) {
      out += `\\${code.toString(8).padStart(3, '0')}`;
    } else if (WIN_ANSI_EXTRA[code]) {
      out += `\\${WIN_ANSI_EXTRA[code].toString(8).padStart(3, '0')}`;
    } else {
      out += ' ';
    }
  }
  return out;
}

function wrapText(text: string, maxChars: number): string[] {
  const words = stripInlineMarkdown(text).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function buildPdfBuffer(
  task: ExportableTaskInput,
  branding: CompanyBrandingConfig,
  contentSha256: string
): Buffer {
  const PAGE_W = 595.28;
  const PAGE_H = 841.89;
  const MARGIN_X = 46;
  const CONTENT_W = PAGE_W - MARGIN_X * 2;
  const TOP_START_SUBSEQ = PAGE_H - 64;
  const BOTTOM_LIMIT = 56;

  const [pr, pg, pb] = hexToRgbUnit(branding.primaryColor);
  const brandRgb = `${pr.toFixed(3)} ${pg.toFixed(3)} ${pb.toFixed(3)}`;
  const logoImg = getLogoForPdf(branding);
  const contactLine = buildContactLine(branding);
  const blocks = parseMarkdownBlocks(task.output);
  const empLabel = task.customName
    ? `${task.customName} (${task.displayName || task.roleKey || ''})`
    : (task.displayName || task.roleKey || 'Funcionário de IA');

  const pageOps: string[][] = [];
  let ops: string[] = [];
  let y = PAGE_H - 42;

  const startNewPage = (firstPage: boolean) => {
    if (!firstPage) {
      pageOps.push(ops);
      ops = [];
    }
    // Top subtle brand stripe
    ops.push(`${brandRgb} rg 0 ${PAGE_H - 8} ${PAGE_W} 8 re f`);
    if (firstPage) {
      let textX = MARGIN_X;
      if (logoImg) {
        const maxLogoH = 44;
        const maxLogoW = 90;
        const ratio = Math.min(maxLogoW / logoImg.width, maxLogoH / logoImg.height);
        const lw = logoImg.width * ratio;
        const lh = logoImg.height * ratio;
        const ly = PAGE_H - 18 - lh;
        ops.push(`q ${lw.toFixed(2)} 0 0 ${lh.toFixed(2)} ${MARGIN_X.toFixed(2)} ${ly.toFixed(2)} cm /Im1 Do Q`);
        textX = MARGIN_X + lw + 12;
      } else {
        // Clean brand monogram box
        const monogram = sanitizeFileSlug(branding.companyName).slice(0, 2).toUpperCase() || 'AI';
        ops.push(`${brandRgb} rg ${MARGIN_X} ${PAGE_H - 58} 38 38 re f`);
        ops.push(`1 1 1 rg BT /F2 15 Tf ${MARGIN_X + 9} ${PAGE_H - 44} Td (${encodePdfWinAnsi(monogram)}) Tj ET`);
        textX = MARGIN_X + 50;
      }

      ops.push(`${brandRgb} rg BT /F2 15 Tf ${textX.toFixed(2)} ${PAGE_H - 34} Td (${encodePdfWinAnsi(branding.companyName)}) Tj ET`);
      if (contactLine) {
        ops.push(`0.35 0.39 0.45 rg BT /F1 7.6 Tf ${textX.toFixed(2)} ${PAGE_H - 48} Td (${encodePdfWinAnsi(contactLine.slice(0, 95))}) Tj ET`);
      }
      // Divider under letterhead
      ops.push(`${brandRgb} RG 1.2 w ${MARGIN_X} ${PAGE_H - 68} m ${PAGE_W - MARGIN_X} ${PAGE_H - 68} l S`);

      // Metadata card
      const cardY = PAGE_H - 134;
      ops.push(`0.96 0.97 0.99 rg ${MARGIN_X} ${cardY} ${CONTENT_W} 56 re f`);
      ops.push(`0.82 0.86 0.92 RG 0.6 w ${MARGIN_X} ${cardY} ${CONTENT_W} 56 re S`);

      const docTitle = String(task.title || 'Relatório Executivo').slice(0, 74);
      ops.push(`0.07 0.10 0.18 rg BT /F2 11.5 Tf ${MARGIN_X + 10} ${cardY + 38} Td (${encodePdfWinAnsi(docTitle)}) Tj ET`);
      ops.push(`0.28 0.33 0.41 rg BT /F1 8.5 Tf ${MARGIN_X + 10} ${cardY + 22} Td (${encodePdfWinAnsi(`Funcionário: ${empLabel}  |  Depto: ${task.department || 'Geral'}`)}) Tj ET`);
      ops.push(`0.28 0.33 0.41 rg BT /F1 8.5 Tf ${MARGIN_X + 10} ${cardY + 9} Td (${encodePdfWinAnsi(`Data: ${formatDatePt(task.completedAt)}  |  Ref.: ${task.id}`)}) Tj ET`);
      y = cardY - 18;
    } else {
      // Running mini header on subsequent pages
      ops.push(`0.40 0.45 0.52 rg BT /F2 8.2 Tf ${MARGIN_X} ${PAGE_H - 28} Td (${encodePdfWinAnsi(branding.companyName)}) Tj ET`);
      ops.push(`0.55 0.60 0.67 rg BT /F1 7.6 Tf ${MARGIN_X + 260} ${PAGE_H - 28} Td (${encodePdfWinAnsi(String(task.title || task.id).slice(0, 48))}) Tj ET`);
      ops.push(`0.82 0.86 0.92 RG 0.5 w ${MARGIN_X} ${PAGE_H - 36} m ${PAGE_W - MARGIN_X} ${PAGE_H - 36} l S`);
      y = TOP_START_SUBSEQ;
    }
  };

  const ensureSpace = (needed: number) => {
    if (y - needed < BOTTOM_LIMIT) {
      startNewPage(false);
    }
  };

  startNewPage(true);

  let chartRendered = false;
  for (const block of blocks) {
    if (block.type === 'heading') {
      ensureSpace(26);
      y -= 6;
      const fontSize = block.level === 1 ? 12.5 : block.level === 2 ? 11 : 10;
      const lines = wrapText(block.text, 78);
      for (const ln of lines) {
        ensureSpace(16);
        ops.push(`${brandRgb} rg BT /F2 ${fontSize} Tf ${MARGIN_X} ${y.toFixed(2)} Td (${encodePdfWinAnsi(ln)}) Tj ET`);
        y -= fontSize + 5;
      }
      if (block.level <= 2) {
        ops.push(`0.85 0.88 0.93 RG 0.5 w ${MARGIN_X} ${(y + 2).toFixed(2)} m ${PAGE_W - MARGIN_X} ${(y + 2).toFixed(2)} l S`);
        y -= 4;
      }
    } else if (block.type === 'bullet') {
      const lines = wrapText(block.text, 88);
      for (let li = 0; li < lines.length; li++) {
        ensureSpace(14);
        const prefix = li === 0 ? '•  ' : '    ';
        ops.push(`0.14 0.17 0.24 rg BT /F1 9.2 Tf ${MARGIN_X + 8} ${y.toFixed(2)} Td (${encodePdfWinAnsi(prefix + lines[li])}) Tj ET`);
        y -= 13;
      }
      y -= 2;
    } else if (block.type === 'table') {
      const colCount = Math.max(1, block.headers.length);
      const colW = CONTENT_W / colCount;
      const maxCellChars = Math.max(10, Math.floor(colW / 4.7));
      ensureSpace(34);
      // Table header row
      ops.push(`${brandRgb} rg ${MARGIN_X} ${(y - 16).toFixed(2)} ${CONTENT_W} 18 re f`);
      for (let c = 0; c < colCount; c++) {
        const txt = String(block.headers[c] || '').slice(0, maxCellChars);
        ops.push(`1 1 1 rg BT /F2 7.8 Tf ${(MARGIN_X + c * colW + 4).toFixed(2)} ${(y - 11).toFixed(2)} Td (${encodePdfWinAnsi(txt)}) Tj ET`);
      }
      y -= 18;

      for (let r = 0; r < block.rows.length; r++) {
        ensureSpace(18);
        if (r % 2 === 1) {
          ops.push(`0.96 0.97 0.99 rg ${MARGIN_X} ${(y - 14).toFixed(2)} ${CONTENT_W} 15 re f`);
        }
        ops.push(`0.82 0.86 0.92 RG 0.4 w ${MARGIN_X} ${(y - 14).toFixed(2)} ${CONTENT_W} 15 re S`);
        for (let c = 0; c < colCount; c++) {
          const txt = String(block.rows[r][c] || '').slice(0, maxCellChars);
          ops.push(`0.14 0.17 0.24 rg BT /F1 7.6 Tf ${(MARGIN_X + c * colW + 4).toFixed(2)} ${(y - 10).toFixed(2)} Td (${encodePdfWinAnsi(txt)}) Tj ET`);
        }
        y -= 15;
      }
      y -= 8;
      if (!chartRendered) {
        const chartData = extractChartSeriesFromTable(block.headers, block.rows, String(task.title || 'Análise Visual'));
        if (chartData) {
          const chartEstHeight = 26 + chartData.labels.length * 18 + 12;
          ensureSpace(chartEstHeight + 12);
          const rendered = renderPdfVectorBarChartOps(chartData, {
            x: MARGIN_X,
            yTop: y,
            width: CONTENT_W,
            brandRgb,
            encodeText: encodePdfWinAnsi
          });
          ops.push(...rendered.ops);
          y -= rendered.height + 12;
          chartRendered = true;
        }
      }
    } else {
      const lines = wrapText(block.text, 94);
      for (const ln of lines) {
        ensureSpace(14);
        ops.push(`0.14 0.17 0.24 rg BT /F1 9.2 Tf ${MARGIN_X} ${y.toFixed(2)} Td (${encodePdfWinAnsi(ln)}) Tj ET`);
        y -= 13;
      }
      y -= 4;
    }
  }

  // Big-4 Traceability & Integrity Seal block
  if (task.traceability) {
    const tr = task.traceability;
    const sealLines: string[] = [
      `Modo de Execucao: ${tr.executionMode}` + (tr.deterministicEngine ? ` | Motor Deterministico: ${tr.deterministicEngine}` : ''),
      `Motor / Modelo: ${tr.modelProvider || 'INTERNAL'}${tr.modelName ? ` (${tr.modelName})` : ''} | Ref: ${task.id}`
    ];
    if (tr.knowledgeSources && tr.knowledgeSources.length > 0) {
      sealLines.push(`Fontes KNO-01 citadas: ${tr.knowledgeSources.slice(0, 4).join('; ')}`);
    }
    if (tr.verificationNote) {
      sealLines.push(tr.verificationNote);
    }
    const wrappedSeal = sealLines.flatMap(l => wrapText(l, 96)).slice(0, 6);
    const sealBoxH = 26 + wrappedSeal.length * 10.5;
    ensureSpace(sealBoxH + 14);
    y -= 6;
    ops.push(`0.95 0.97 0.99 rg ${MARGIN_X} ${(y - sealBoxH).toFixed(2)} ${CONTENT_W} ${sealBoxH} re f`);
    ops.push(`${brandRgb} rg ${MARGIN_X} ${(y - sealBoxH).toFixed(2)} 4 ${sealBoxH} re f`);
    ops.push(`0.80 0.85 0.92 RG 0.5 w ${MARGIN_X} ${(y - sealBoxH).toFixed(2)} ${CONTENT_W} ${sealBoxH} re S`);
    ops.push(`${brandRgb} rg BT /F2 8.2 Tf ${MARGIN_X + 12} ${(y - 13).toFixed(2)} Td (${encodePdfWinAnsi('SELO DE RASTREABILIDADE E INTEGRIDADE')}) Tj ET`);
    let sy = y - 24;
    for (const sl of wrappedSeal) {
      ops.push(`0.25 0.30 0.38 rg BT /F1 7.2 Tf ${MARGIN_X + 12} ${sy.toFixed(2)} Td (${encodePdfWinAnsi(sl)}) Tj ET`);
      sy -= 10.5;
    }
    y -= sealBoxH + 8;
  }

  pageOps.push(ops);

  // Add footer to every page with exact "Página X de N"
  const totalPages = pageOps.length;
  const footerText = String(branding.footerText || 'Documento emitido digitalmente pela Plataforma de Funcionários de IA').slice(0, 74);
  const hashLabel = `SHA-256: ${contentSha256.slice(0, 22)}...`;
  for (let p = 0; p < totalPages; p++) {
    const fOps = pageOps[p];
    fOps.push(`0.82 0.86 0.92 RG 0.5 w ${MARGIN_X} 40 m ${PAGE_W - MARGIN_X} 40 l S`);
    fOps.push(`0.42 0.47 0.54 rg BT /F1 7.2 Tf ${MARGIN_X} 28 Td (${encodePdfWinAnsi(footerText)}) Tj ET`);
    fOps.push(`0.42 0.47 0.54 rg BT /F1 7.0 Tf ${MARGIN_X} 18 Td (${encodePdfWinAnsi(hashLabel)}) Tj ET`);
    fOps.push(`0.35 0.40 0.48 rg BT /F2 7.4 Tf ${PAGE_W - MARGIN_X - 58} 23 Td (${encodePdfWinAnsi(`Página ${p + 1} de ${totalPages}`)}) Tj ET`);
  }

  // Assemble PDF objects
  const objects: Array<string | Buffer> = [];
  const addObj = (body: string | Buffer): number => {
    objects.push(body);
    return objects.length;
  };

  const catalogId = addObj(''); // 1
  const pagesId = addObj('');   // 2
  const fontF1Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fontF2Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  let imageObjId = 0;
  if (logoImg) {
    const imgHeader =
      `<< /Type /XObject /Subtype /Image /Width ${logoImg.width} /Height ${logoImg.height} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter ${logoImg.filter} /Length ${logoImg.data.length} >>\nstream\n`;
    imageObjId = addObj(Buffer.concat([Buffer.from(imgHeader, 'ascii'), logoImg.data, Buffer.from('\nendstream', 'ascii')]));
  }

  const pageIds: number[] = [];
  for (const pOps of pageOps) {
    const streamData = Buffer.from(pOps.join('\n'), 'ascii');
    const contentId = addObj(
      Buffer.concat([
        Buffer.from(`<< /Length ${streamData.length} >>\nstream\n`, 'ascii'),
        streamData,
        Buffer.from('\nendstream', 'ascii')
      ])
    );
    const xObjRef = imageObjId ? ` /XObject << /Im1 ${imageObjId} 0 R >>` : '';
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
      `/Resources << /Font << /F1 ${fontF1Id} 0 R /F2 ${fontF2Id} 0 R >>${xObjRef} >> ` +
      `/Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary')];
  let byteOffset = chunks[0].length;
  const offsets: number[] = [0];

  for (let i = 0; i < objects.length; i++) {
    offsets.push(byteOffset);
    const head = Buffer.from(`${i + 1} 0 obj\n`, 'ascii');
    const body = Buffer.isBuffer(objects[i]) ? (objects[i] as Buffer) : Buffer.from(objects[i] as string, 'ascii');
    const tail = Buffer.from('\nendobj\n', 'ascii');
    chunks.push(head, body, tail);
    byteOffset += head.length + body.length + tail.length;
  }

  const xrefOffset = byteOffset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(Buffer.from(xref, 'ascii'));

  return Buffer.concat(chunks);
}

// ======================== WORD (.DOCX) GENERATOR (HEADER + FOOTER + LOGO) ========================

function renderWordRuns(raw: string, defaultColor = '1F2937', defaultSize = 20): string {
  const parts = String(raw || '').split(/(\*\*[^*]+\*\*)/g);
  return parts
    .filter(Boolean)
    .map(part => {
      const isBold = part.startsWith('**') && part.endsWith('**') && part.length > 4;
      const text = stripInlineMarkdown(isBold ? part.slice(2, -2) : part);
      return `<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>${isBold ? '<w:b/>' : ''}<w:color w:val="${defaultColor}"/><w:sz w:val="${defaultSize}"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
    })
    .join('');
}

function buildDocxBuffer(
  task: ExportableTaskInput,
  branding: CompanyBrandingConfig,
  contentSha256: string
): Buffer {
  const brandHex = normalizeHexColor(branding.primaryColor);
  const logo = decodeLogoBuffer(branding);
  const contactLine = buildContactLine(branding);
  const empLabel = task.customName
    ? `${task.customName} (${task.displayName || task.roleKey || ''})`
    : (task.displayName || task.roleKey || 'Funcionário de IA');
  const blocks = parseMarkdownBlocks(task.output);

  const logoDrawingXml = logo
    ? `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="914400" cy="457200"/><wp:docPr id="1" name="Logo"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="logo.${logo.ext}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdLogo" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="914400" cy="457200"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
    : '';

  const headerXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<w:tbl><w:tblPr><w:tblW w:w="9638" w:type="dxa"/><w:tblBorders>' +
    `<w:top w:val="none"/><w:left w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/><w:bottom w:val="single" w:sz="12" w:space="0" w:color="${brandHex}"/>` +
    '</w:tblBorders></w:tblPr><w:tr>' +
    (logo
      ? `<w:tc><w:tcPr><w:tcW w:w="1800" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr><w:p>${logoDrawingXml}</w:p></w:tc>`
      : '') +
    `<w:tc><w:tcPr><w:tcW w:w="${logo ? 7838 : 9638}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:after="40"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:b/><w:color w:val="${brandHex}"/><w:sz w:val="28"/></w:rPr><w:t>${escapeXml(branding.companyName)}</w:t></w:r></w:p>` +
    (contactLine
      ? `<w:p><w:pPr><w:spacing w:after="80"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:color w:val="64748B"/><w:sz w:val="15"/></w:rPr><w:t>${escapeXml(contactLine)}</w:t></w:r></w:p>`
      : '') +
    '</w:tc></w:tr></w:tbl><w:p/></w:hdr>';

  const footerXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="6" w:space="4" w:color="CBD5E1"/></w:pBdr><w:spacing w:after="20"/></w:pPr>' +
    `<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:color w:val="64748B"/><w:sz w:val="15"/></w:rPr><w:t xml:space="preserve">${escapeXml(branding.footerText || 'Documento emitido digitalmente pela Plataforma de Funcionários de IA')}  |  SHA-256: ${escapeXml(contentSha256.slice(0, 18))}...  |  Página </w:t></w:r>` +
    '<w:fldSimple w:instr="PAGE"/><w:r><w:rPr><w:color w:val="64748B"/><w:sz w:val="15"/></w:rPr><w:t xml:space="preserve"> de </w:t></w:r><w:fldSimple w:instr="NUMPAGES"/>' +
    '</w:p></w:ftr>';

  const metaTableXml =
    '<w:tbl><w:tblPr><w:tblW w:w="9638" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/><w:tblBorders>' +
    '<w:top w:val="single" w:sz="4" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/>' +
    '<w:left w:val="single" w:sz="4" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:color="CBD5E1"/>' +
    '<w:insideH w:val="single" w:sz="4" w:color="E2E8F0"/><w:insideV w:val="none"/>' +
    '</w:tblBorders></w:tblPr>' +
    `<w:tr><w:tc><w:p><w:pPr><w:spacing w:before="60" w:after="60"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="${brandHex}"/><w:sz w:val="24"/></w:rPr><w:t>${escapeXml(task.title || 'Relatório Executivo')}</w:t></w:r></w:p></w:tc></w:tr>` +
    `<w:tr><w:tc><w:p><w:pPr><w:spacing w:before="40" w:after="40"/></w:pPr><w:r><w:rPr><w:color w:val="334155"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">Funcionário: ${escapeXml(empLabel)}  |  Departamento: ${escapeXml(task.department || 'Geral')}</w:t></w:r></w:p></w:tc></w:tr>` +
    `<w:tr><w:tc><w:p><w:pPr><w:spacing w:before="40" w:after="60"/></w:pPr><w:r><w:rPr><w:color w:val="475569"/><w:sz w:val="17"/></w:rPr><w:t xml:space="preserve">Data: ${escapeXml(formatDatePt(task.completedAt))}  |  Referência: ${escapeXml(task.id)}</w:t></w:r></w:p></w:tc></w:tr>` +
    '</w:tbl><w:p/>';

  let chartSeries: ChartSeriesData | null = null;
  for (const block of blocks) {
    if (block.type === 'table') {
      chartSeries = extractChartSeriesFromTable(block.headers, block.rows, String(task.title || 'Comparativo'));
      if (chartSeries) break;
    }
  }
  const chartPng = chartSeries ? renderPngBarChartBuffer(chartSeries, brandHex) : null;

  const bodyParts: string[] = [metaTableXml];
  let chartInserted = false;
  let chartRendered = false;
  for (const block of blocks) {
    if (block.type === 'heading') {
      const sz = block.level === 1 ? 26 : block.level === 2 ? 23 : 21;
      bodyParts.push(
        `<w:p><w:pPr><w:spacing w:before="180" w:after="80"/>${block.level <= 2 ? `<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="2" w:color="CBD5E1"/></w:pBdr>` : ''}</w:pPr>` +
        `<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:b/><w:color w:val="${brandHex}"/><w:sz w:val="${sz}"/></w:rPr><w:t>${escapeXml(block.text)}</w:t></w:r></w:p>`
      );
    } else if (block.type === 'bullet') {
      bodyParts.push(
        `<w:p><w:pPr><w:ind w:left="360"/><w:spacing w:after="60"/></w:pPr>` +
        `<w:r><w:rPr><w:color w:val="${brandHex}"/><w:b/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">•  </w:t></w:r>` +
        `${renderWordRuns(block.text, '1F2937', 20)}</w:p>`
      );
    } else if (block.type === 'table') {
      const colCount = Math.max(1, block.headers.length);
      const colW = Math.floor(9638 / colCount);
      let tbl =
        '<w:tbl><w:tblPr><w:tblW w:w="9638" w:type="dxa"/><w:tblBorders>' +
        '<w:top w:val="single" w:sz="4" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/>' +
        '<w:left w:val="single" w:sz="4" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:color="CBD5E1"/>' +
        '<w:insideH w:val="single" w:sz="4" w:color="E2E8F0"/><w:insideV w:val="single" w:sz="4" w:color="E2E8F0"/>' +
        '</w:tblBorders></w:tblPr><w:tr>';
      for (const h of block.headers) {
        tbl += `<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${brandHex}"/></w:tcPr><w:p><w:pPr><w:spacing w:before="50" w:after="50"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="FFFFFF"/><w:sz w:val="18"/></w:rPr><w:t>${escapeXml(h)}</w:t></w:r></w:p></w:tc>`;
      }
      tbl += '</w:tr>';
      for (let ri = 0; ri < block.rows.length; ri++) {
        tbl += '<w:tr>';
        const fill = ri % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
        for (let ci = 0; ci < colCount; ci++) {
          tbl += `<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${fill}"/></w:tcPr><w:p><w:pPr><w:spacing w:before="40" w:after="40"/></w:pPr><w:r><w:rPr><w:color w:val="1F2937"/><w:sz w:val="17"/></w:rPr><w:t>${escapeXml(block.rows[ri][ci] || '')}</w:t></w:r></w:p></w:tc>`;
        }
        tbl += '</w:tr>';
      }
      tbl += '</w:tbl><w:p/>';
      bodyParts.push(tbl);
      if (chartPng && chartSeries && !chartInserted) {
        chartInserted = true;
        bodyParts.push(
          '<w:p><w:pPr><w:spacing w:before="100" w:after="40"/></w:pPr>' +
          '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">' +
          '<wp:extent cx="5486400" cy="2400000"/><wp:docPr id="2" name="Grafico"/>' +
          '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
          '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
          '<pic:nvPicPr><pic:cNvPr id="1" name="chart1.png"/><pic:cNvPicPr/></pic:nvPicPr>' +
          '<pic:blipFill><a:blip r:embed="rIdChart1" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
          '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="5486400" cy="2400000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
          '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>' +
          `<w:p><w:pPr><w:spacing w:after="100"/></w:pPr><w:r><w:rPr><w:i/><w:color w:val="64748B"/><w:sz w:val="16"/></w:rPr><w:t>${escapeXml(`Gráfico: ${chartSeries.title}`)}</w:t></w:r></w:p>`
        );
      }
    } else {
      bodyParts.push(`<w:p><w:pPr><w:spacing w:after="90"/></w:pPr>${renderWordRuns(block.text, '1F2937', 20)}</w:p>`);
    }
  }

  // Big-4 Traceability & Integrity Seal table for Word (.docx)
  if (task.traceability) {
    const tr = task.traceability;
    const sourcesLabel = tr.knowledgeSources && tr.knowledgeSources.length > 0
      ? tr.knowledgeSources.slice(0, 5).join('; ')
      : 'Sem fontes externas KNO-01 citadas';
    const noteLine = tr.verificationNote || 'Entrega auditada e selada com hash SHA-256 na Plataforma de Funcionários de IA.';
    bodyParts.push(
      '<w:tbl><w:tblPr><w:tblW w:w="9638" w:type="dxa"/><w:tblBorders>' +
      '<w:top w:val="single" w:sz="4" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/>' +
      `<w:left w:val="single" w:sz="24" w:color="${brandHex}"/><w:right w:val="single" w:sz="4" w:color="CBD5E1"/>` +
      '</w:tblBorders></w:tblPr><w:tr><w:tc><w:tcPr><w:tcW w:w="9638" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/></w:tcPr>' +
      `<w:p><w:pPr><w:spacing w:before="80" w:after="40"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="${brandHex}"/><w:sz w:val="18"/></w:rPr><w:t>SELO DE RASTREABILIDADE E INTEGRIDADE</w:t></w:r></w:p>` +
      `<w:p><w:pPr><w:spacing w:after="20"/></w:pPr><w:r><w:rPr><w:color w:val="334155"/><w:sz w:val="16"/></w:rPr><w:t>${escapeXml(`Modo: ${tr.executionMode}${tr.deterministicEngine ? ` | Motor Determinístico: ${tr.deterministicEngine}` : ''}`)}</w:t></w:r></w:p>` +
      `<w:p><w:pPr><w:spacing w:after="20"/></w:pPr><w:r><w:rPr><w:color w:val="334155"/><w:sz w:val="16"/></w:rPr><w:t>${escapeXml(`Provedor/Modelo: ${tr.modelProvider || 'INTERNAL'}${tr.modelName ? ` (${tr.modelName})` : ''} | Ref: ${task.id}`)}</w:t></w:r></w:p>` +
      `<w:p><w:pPr><w:spacing w:after="20"/></w:pPr><w:r><w:rPr><w:color w:val="334155"/><w:sz w:val="16"/></w:rPr><w:t>${escapeXml(`Fontes KNO-01: ${sourcesLabel}`)}</w:t></w:r></w:p>` +
      `<w:p><w:pPr><w:spacing w:after="80"/></w:pPr><w:r><w:rPr><w:i/><w:color w:val="475569"/><w:sz w:val="15"/></w:rPr><w:t>${escapeXml(noteLine)}</w:t></w:r></w:p>` +
      '</w:tc></w:tr></w:tbl><w:p/>'
    );
  }

  const documentXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<w:body>${bodyParts.join('')}` +
    '<w:sectPr>' +
    '<w:headerReference w:type="default" r:id="rIdHeader"/>' +
    '<w:footerReference w:type="default" r:id="rIdFooter"/>' +
    '<w:pgSz w:w="11906" w:h="16838"/>' +
    '<w:pgMar w:top="1440" w:right="1134" w:bottom="1134" w:left="1134" w:header="480" w:footer="480" w:gutter="0"/>' +
    '</w:sectPr></w:body></w:document>';

  const docRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' +
    '<Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' +
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    (chartPng ? '<Relationship Id="rIdChart1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/chart1.png"/>' : '') +
    '</Relationships>';

  const hasPng = (logo && logo.ext === 'png') || Boolean(chartPng);
  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    (hasPng ? '<Default Extension="png" ContentType="image/png"/>' : '') +
    (logo && logo.ext === 'jpg' ? '<Default Extension="jpg" ContentType="image/jpeg"/>' : '') +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' +
    '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
    '</Types>';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="20"/></w:rPr></w:rPrDefault></w:docDefaults>' +
    '</w:styles>';

  const zipEntries: Array<{ name: string; data: Buffer | string }> = [
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: rootRelsXml },
    { name: 'word/_rels/document.xml.rels', data: docRelsXml },
    { name: 'word/styles.xml', data: stylesXml },
    { name: 'word/header1.xml', data: headerXml },
    { name: 'word/footer1.xml', data: footerXml },
    { name: 'word/document.xml', data: documentXml }
  ];

  if (logo) {
    zipEntries.push({
      name: `word/media/logo.${logo.ext}`,
      data: logo.buffer
    });
    zipEntries.push({
      name: 'word/_rels/header1.xml.rels',
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        `<Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.${logo.ext}"/>` +
        '</Relationships>'
    });
  }
  if (chartPng) {
    zipEntries.push({
      name: 'word/media/chart1.png',
      data: chartPng
    });
  }

  return buildZipArchive(zipEntries);
}

// ======================== EXCEL (.XLSX) GENERATOR (BRANDED + FORMULAS) ========================

function colIdxToLetter(idx: number): string {
  let n = idx + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function buildXlsxBuffer(
  task: ExportableTaskInput,
  branding: CompanyBrandingConfig,
  contentSha256: string
): Buffer {
  const brandHex = normalizeHexColor(branding.primaryColor);
  const contactLine = buildContactLine(branding);
  const empLabel = task.customName
    ? `${task.customName} (${task.displayName || task.roleKey || ''})`
    : (task.displayName || task.roleKey || 'Funcionário de IA');
  const blocks = parseMarkdownBlocks(task.output);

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

  const strCell = (ref: string, val: string, style = 0) =>
    `<c r="${ref}" t="s" s="${style}"><v>${sIdx(val)}</v></c>`;
  const numCell = (ref: string, val: number, style = 3) =>
    `<c r="${ref}" s="${style}"><v>${val}</v></c>`;
  const formulaCell = (ref: string, formula: string, style = 4) =>
    `<c r="${ref}" s="${style}"><f>${escapeXml(formula)}</f></c>`;

  // Sheet 1: Relatorio_Executivo
  const s1Rows: string[] = [];
  let r1 = 1;
  s1Rows.push(`<row r="${r1}" ht="26" customHeight="1">${strCell(`A${r1}`, branding.companyName, 1)}${strCell(`B${r1}`, String(task.title || 'Relatório Executivo'), 1)}</row>`);
  r1++;
  if (contactLine) {
    s1Rows.push(`<row r="${r1}">${strCell(`A${r1}`, 'Identificação / Papel Timbrado', 2)}${strCell(`B${r1}`, contactLine, 0)}</row>`);
    r1++;
  }
  s1Rows.push(`<row r="${r1}">${strCell(`A${r1}`, 'Funcionário de IA', 2)}${strCell(`B${r1}`, empLabel, 0)}</row>`); r1++;
  s1Rows.push(`<row r="${r1}">${strCell(`A${r1}`, 'Departamento', 2)}${strCell(`B${r1}`, task.department || 'Geral', 0)}</row>`); r1++;
  s1Rows.push(`<row r="${r1}">${strCell(`A${r1}`, 'Data de Emissão', 2)}${strCell(`B${r1}`, formatDatePt(task.completedAt), 0)}</row>`); r1++;
  s1Rows.push(`<row r="${r1}">${strCell(`A${r1}`, 'Referência Tarefa', 2)}${strCell(`B${r1}`, task.id, 0)}</row>`); r1++;
  s1Rows.push(`<row r="${r1}">${strCell(`A${r1}`, 'Recibo SHA-256', 2)}${strCell(`B${r1}`, contentSha256, 0)}</row>`); r1++;
  r1++;
  s1Rows.push(`<row r="${r1}">${strCell(`A${r1}`, 'Secção', 1)}${strCell(`B${r1}`, 'Conteúdo Executivo', 1)}</row>`);
  r1++;

  let activeSection = 'Geral';
  let chartRendered = false;
  for (const block of blocks) {
    if (block.type === 'heading') {
      activeSection = block.text;
      s1Rows.push(`<row r="${r1}">${strCell(`A${r1}`, activeSection, 2)}${strCell(`B${r1}`, '', 2)}</row>`);
      r1++;
    } else if (block.type === 'bullet' || block.type === 'paragraph') {
      s1Rows.push(`<row r="${r1}">${strCell(`A${r1}`, activeSection, 0)}${strCell(`B${r1}`, stripInlineMarkdown(block.text), 0)}</row>`);
      r1++;
    } else if (block.type === 'table') {
      s1Rows.push(`<row r="${r1}">${strCell(`A${r1}`, `${activeSection} (Tabela)`, 2)}${strCell(`B${r1}`, block.headers.join(' | '), 2)}</row>`);
      r1++;
      for (const row of block.rows) {
        s1Rows.push(`<row r="${r1}">${strCell(`A${r1}`, activeSection, 0)}${strCell(`B${r1}`, row.join(' | '), 0)}</row>`);
        r1++;
      }
    }
  }

  const sheet1Xml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    '<cols><col min="1" max="1" width="32" customWidth="1"/><col min="2" max="2" width="110" customWidth="1"/></cols>' +
    `<sheetData>${s1Rows.join('')}</sheetData>` +
    '<autoFilter ref="A1:B1"/>' +
    '<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>' +
    '</worksheet>';

  // Sheet 2: Tabelas_e_Dados (with real numeric cells & SUM formulas!)
  const tables = blocks.filter((b): b is Extract<DocBlock, { type: 'table' }> => b.type === 'table');
  const s2Rows: string[] = [];
  let r2 = 1;
  s2Rows.push(`<row r="${r2}" ht="24" customHeight="1">${strCell(`A${r2}`, `${branding.companyName} — Dados e Tabelas`, 1)}</row>`);
  r2 += 2;

  let chartRangeSpec: { title: string; labelRange: string; valueRange: string; fromRow: number } | null = null;
  if (tables.length > 0) {
    for (let ti = 0; ti < tables.length; ti++) {
      const tbl = tables[ti];
      const hCells = tbl.headers.map((h, ci) => strCell(`${colIdxToLetter(ci)}${r2}`, h, 1)).join('');
      s2Rows.push(`<row r="${r2}">${hCells}</row>`);
      r2++;

      const dataStart = r2;
      const numericCols = new Set<number>();

      for (const row of tbl.rows) {
        const cXml = tbl.headers.map((h, ci) => {
          const ref = `${colIdxToLetter(ci)}${r2}`;
          const rawVal = row[ci] || '';
          const skipNum = /^(id|n[ºo]|nif|data|date|ref|refer[eê]ncia|conta|c[oó]digo)/i.test(h);
          const num = skipNum ? null : parseLocaleNumberStrict(rawVal);
          if (num !== null) {
            numericCols.add(ci);
            return numCell(ref, num, 3);
          }
          return strCell(ref, rawVal, 0);
        }).join('');
        s2Rows.push(`<row r="${r2}">${cXml}</row>`);
        r2++;
      }
      const dataEnd = r2 - 1;
      if (!chartRangeSpec && numericCols.size > 0 && dataEnd >= dataStart + 1) {
        const firstNumCol = Array.from(numericCols).find(c => c > 0);
        if (firstNumCol !== undefined) {
          const colL = colIdxToLetter(firstNumCol);
          chartRangeSpec = {
            title: String(tbl.headers[firstNumCol] || 'Valores').slice(0, 48),
            labelRange: `$A$${dataStart}:$A$${Math.min(dataEnd, dataStart + 11)}`,
            valueRange: `$${colL}$${dataStart}:$${colL}$${Math.min(dataEnd, dataStart + 11)}`,
            fromRow: dataEnd + 3
          };
        }
      }
      if (numericCols.size > 0 && dataEnd >= dataStart) {
        const totalCells = tbl.headers.map((_h, ci) => {
          const colL = colIdxToLetter(ci);
          const ref = `${colL}${r2}`;
          if (ci === 0 && !numericCols.has(0)) return strCell(ref, 'TOTAL', 2);
          if (numericCols.has(ci)) return formulaCell(ref, `SUM(${colL}${dataStart}:${colL}${dataEnd})`, 4);
          return strCell(ref, '', 2);
        }).join('');
        s2Rows.push(`<row r="${r2}">${totalCells}</row>`);
        r2++;
      }
      r2++;
    }
  } else {
    s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, 'Ordem', 1)}${strCell(`B${r2}`, 'Item Extraído', 1)}${strCell(`C${r2}`, 'Valor Detectado', 1)}</row>`);
    r2++;
    const items = blocks.filter(b => b.type === 'bullet' || b.type === 'paragraph');
    const dataStart = r2;
    let idx = 1;
    let hasNum = false;
    for (const item of items) {
      const txt = stripInlineMarkdown(item.text);
      const valMatch = txt.match(/(\d{1,3}(?:\.\d{3})+(?:,\d{2})?|\d+,\d{2})/);
      const num = valMatch ? parseLocaleNumberStrict(valMatch[1]) : null;
      if (num !== null) hasNum = true;
      s2Rows.push(
        `<row r="${r2}">${numCell(`A${r2}`, idx, 0)}${strCell(`B${r2}`, txt, 0)}${num !== null ? numCell(`C${r2}`, num, 3) : strCell(`C${r2}`, '', 0)}</row>`
      );
      idx++;
      r2++;
    }
    if (hasNum && r2 > dataStart) {
      s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, '', 2)}${strCell(`B${r2}`, 'TOTAL (Valores extraídos)', 2)}${formulaCell(`C${r2}`, `SUM(C${dataStart}:C${r2 - 1})`, 4)}</row>`);
      r2++;
    }
  }

  if (task.traceability) {
    const tr = task.traceability;
    r2 += 1;
    s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, 'SELO DE RASTREABILIDADE', 1)}${strCell(`B${r2}`, 'Detalhe', 1)}</row>`);
    r2++;
    s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, 'Modo de Execução', 2)}${strCell(`B${r2}`, `${tr.executionMode}${tr.deterministicEngine ? ` (${tr.deterministicEngine})` : ''}`, 0)}</row>`);
    r2++;
    s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, 'Provedor / Modelo', 2)}${strCell(`B${r2}`, `${tr.modelProvider || 'INTERNAL'}${tr.modelName ? ` — ${tr.modelName}` : ''}`, 0)}</row>`);
    r2++;
    s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, 'Fontes KNO-01', 2)}${strCell(`B${r2}`, tr.knowledgeSources && tr.knowledgeSources.length > 0 ? tr.knowledgeSources.join('; ') : 'Sem fontes externas KNO-01', 0)}</row>`);
    r2++;
    s2Rows.push(`<row r="${r2}">${strCell(`A${r2}`, 'SHA-256 Conteúdo', 2)}${strCell(`B${r2}`, contentSha256, 0)}</row>`);
    r2++;
  }

  const xlsxChart = chartRangeSpec
    ? buildXlsxNativeChartParts({
        title: chartRangeSpec.title,
        sheetName: 'Tabelas_e_Dados',
        labelRange: chartRangeSpec.labelRange,
        valueRange: chartRangeSpec.valueRange,
        fromCol: 0,
        fromRow: Math.max(chartRangeSpec.fromRow, r2 + 1),
        toCol: 6,
        toRow: Math.max(chartRangeSpec.fromRow, r2 + 1) + 15,
        brandHex
      })
    : null;

  const sheet2Xml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    '<cols><col min="1" max="1" width="24" customWidth="1"/><col min="2" max="2" width="46" customWidth="1"/><col min="3" max="8" width="22" customWidth="1"/></cols>' +
    `<sheetData>${s2Rows.join('')}</sheetData>` +
    `<autoFilter ref="A3:C${Math.max(3, r2 - 1)}"/>` +
    '<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>' +
    `${xlsxChart ? '<drawing r:id="rId1"/>' : ''}</worksheet>`;

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="3">' +
    '<font><sz val="10"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' +
    '</fonts>' +
    '<fills count="4">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    `<fill><patternFill patternType="solid"><fgColor rgb="FF${brandHex}"/></patternFill></fill>` +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="2">' +
    '<border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>' +
    '</borders>' +
    '<cellXfs count="5">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="1"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="0" fontId="2" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="4" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1"/>' +
    '<xf numFmtId="4" fontId="2" fillId="3" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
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
    '<sheet name="Relatorio_Executivo" sheetId="1" r:id="rId1"/>' +
    '<sheet name="Tabelas_e_Dados" sheetId="2" r:id="rId2"/>' +
    '</sheets></workbook>';

  const workbookRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>' +
    '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>' +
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
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
    (xlsxChart
      ? '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' +
        '<Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>'
      : '') +
    '</Types>';

  const xlsxEntries: Array<{ name: string; data: Buffer | string }> = [
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: rootRelsXml },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml },
    { name: 'xl/workbook.xml', data: workbookXml },
    { name: 'xl/styles.xml', data: stylesXml },
    { name: 'xl/sharedStrings.xml', data: sharedStringsXml },
    { name: 'xl/worksheets/sheet1.xml', data: sheet1Xml },
    { name: 'xl/worksheets/sheet2.xml', data: sheet2Xml }
  ];
  if (xlsxChart) {
    xlsxEntries.push(
      { name: 'xl/worksheets/_rels/sheet2.xml.rels', data: xlsxChart.sheetRelsXml },
      { name: 'xl/drawings/drawing1.xml', data: xlsxChart.drawingXml },
      { name: 'xl/drawings/_rels/drawing1.xml.rels', data: xlsxChart.drawingRelsXml },
      { name: 'xl/charts/chart1.xml', data: xlsxChart.chartXml }
    );
  }
  return buildZipArchive(xlsxEntries);
}

// ======================== TXT GENERATOR ========================

function buildTxtBuffer(
  task: ExportableTaskInput,
  branding: CompanyBrandingConfig,
  contentSha256: string
): Buffer {
  const empLabel = task.customName
    ? `${task.customName} (${task.displayName || task.roleKey || ''})`
    : (task.displayName || task.roleKey || 'Funcionário de IA');
  const lines = [
    '====================================================================',
    branding.companyName.toUpperCase(),
    buildContactLine(branding),
    '====================================================================',
    `Tarefa:       ${task.title || 'Relatório Executivo'}`,
    `Funcionário:  ${empLabel}`,
    `Departamento: ${task.department || 'Geral'}`,
    `Data:         ${formatDatePt(task.completedAt)}`,
    `Referência:   ${task.id}`,
    `SHA-256:      ${contentSha256}`,
    '--------------------------------------------------------------------',
    '',
    String(task.output || ''),
    '',
    ...(task.traceability
      ? [
          '--- SELO DE RASTREABILIDADE E INTEGRIDADE ---',
          `Modo:         ${task.traceability.executionMode}${task.traceability.deterministicEngine ? ` | Motor Determinístico: ${task.traceability.deterministicEngine}` : ''}`,
          `Modelo:       ${task.traceability.modelProvider || 'INTERNAL'}${task.traceability.modelName ? ` (${task.traceability.modelName})` : ''}`,
          `Fontes KNO-01: ${task.traceability.knowledgeSources && task.traceability.knowledgeSources.length > 0 ? task.traceability.knowledgeSources.join('; ') : 'Sem fontes externas KNO-01'}`,
          task.traceability.verificationNote || 'Integridade garantida por SHA-256.',
          ''
        ]
      : []),
    '--------------------------------------------------------------------',
    branding.footerText || 'Documento emitido digitalmente pela Plataforma de Funcionários de IA'
  ].filter((l, i) => !(i === 2 && !l));

  return Buffer.from(lines.join('\n'), 'utf8');
}

// ======================== PPTX / CSV / JSON BUILDERS (AE-C01 §11) ========================

function buildPptxBuffer(task: ExportableTaskInput, branding: CompanyBrandingConfig, contentSha256: string): Buffer {
  const blocks = parseMarkdownBlocks(task.output || '');
  const title = task.title || task.displayName || task.id;
  const bullets: string[] = [];
  for (const b of blocks) {
    if (b.type === 'heading' || b.type === 'bullet' || b.type === 'paragraph') {
      const clean = b.text.replace(/\s+/g, ' ').trim();
      if (clean) bullets.push(clean.slice(0, 140));
    } else if (b.type === 'table') {
      bullets.push(`${b.headers.join(' | ')} (${b.rows.length} linha(s))`);
    }
  }
  const chunked: string[][] = [];
  for (let i = 0; i < Math.max(1, bullets.length); i += 5) {
    chunked.push(bullets.slice(i, i + 5));
  }
  const slidesCount = Math.min(8, Math.max(1, chunked.length));

  const slideXml = (idx: number, items: string[]) => {
    const bodyTexts = items.map((line, li) =>
      `<a:p><a:r><a:rPr lang="pt-PT" sz="1600"/><a:t>${escapeXml(`${li + 1}. ${line}`)}</a:t></a:r></a:p>`
    ).join('');
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
      'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
      '<p:cSld><p:spTree>' +
      '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
      '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' +
      '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>' +
      '<p:spPr><a:xfrm><a:off x="457200" y="274638"/><a:ext cx="8229600" cy="900000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>' +
      `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="pt-PT" sz="2400" b="1"/><a:t>${escapeXml(`${title} (${idx}/${slidesCount})`)}</a:t></a:r></a:p></p:txBody></p:sp>` +
      '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Content"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>' +
      '<p:spPr><a:xfrm><a:off x="457200" y="1350000"/><a:ext cx="8229600" cy="4500000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>' +
      `<p:txBody><a:bodyPr/><a:lstStyle/>${bodyTexts || '<a:p><a:r><a:t>Sem conteúdo adicional.</a:t></a:r></a:p>'}` +
      `<a:p><a:r><a:rPr lang="pt-PT" sz="1000"/><a:t>${escapeXml(`${branding.companyName} | ${contentSha256}`)}</a:t></a:r></a:p>` +
      '</p:txBody></p:sp>' +
      '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'
    );
  };

  const entries: Array<{ name: string; data: Buffer | string }> = [];
  const sldIds: string[] = [];
  const sldRels: string[] = [];
  const overrides: string[] = [];

  for (let i = 1; i <= slidesCount; i++) {
    entries.push({ name: `ppt/slides/slide${i}.xml`, data: slideXml(i, chunked[i - 1] || []) });
    sldIds.push(`<p:sldId id="${255 + i}" r:id="rId${i}"/>`);
    sldRels.push(`<Relationship Id="rId${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i}.xml"/>`);
    overrides.push(`<Override PartName="/ppt/slides/slide${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`);
  }

  entries.push(
    {
      name: '[Content_Types].xml',
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>' +
        overrides.join('') +
        '</Types>'
    },
    {
      name: '_rels/.rels',
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>' +
        '</Relationships>'
    },
    {
      name: 'ppt/presentation.xml',
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
        'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
        `<p:sldIdLst>${sldIds.join('')}</p:sldIdLst>` +
        '<p:sldSz cx="9144000" cy="6858000" type="screen4x3"/>' +
        '<p:notesSz cx="6858000" cy="9144000"/>' +
        '</p:presentation>'
    },
    {
      name: 'ppt/_rels/presentation.xml.rels',
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sldRels.join('') +
        '</Relationships>'
    }
  );

  return buildZipArchive(entries);
}

function buildCsvBuffer(task: ExportableTaskInput, branding: CompanyBrandingConfig): Buffer {
  const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const blocks = parseMarkdownBlocks(task.output || '');
  const lines: string[] = [];
  const tableBlock = blocks.find(b => b.type === 'table');
  if (tableBlock && tableBlock.type === 'table') {
    lines.push(tableBlock.headers.map(esc).join(';'));
    for (const row of tableBlock.rows) {
      lines.push(row.map(esc).join(';'));
    }
  } else {
    lines.push(['Tipo', 'Conteudo', 'Empresa', 'Moeda'].map(esc).join(';'));
    for (const b of blocks) {
      if (b.type === 'heading' || b.type === 'bullet' || b.type === 'paragraph') {
        lines.push([b.type, b.text, branding.companyName, 'AOA'].map(esc).join(';'));
      }
    }
  }
  return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf8');
}

function buildJsonBuffer(task: ExportableTaskInput, branding: CompanyBrandingConfig, contentSha256: string): Buffer {
  const payload = {
    schemaVersion: '1.0.0',
    id: task.id,
    title: task.title || task.id,
    roleKey: task.roleKey || null,
    displayName: task.displayName || null,
    department: task.department || null,
    company: branding.companyName,
    country: branding.country || 'Angola',
    currency: 'AOA',
    timezone: 'Africa/Luanda',
    completedAt: task.completedAt || new Date().toISOString(),
    contentSha256,
    traceability: task.traceability || null,
    blocks: parseMarkdownBlocks(task.output || ''),
    rawMarkdown: task.output || ''
  };
  return Buffer.from(JSON.stringify(payload, null, 2), 'utf8');
}

// ======================== PUBLIC DISPATCHER ========================

export function exportTaskDocument(
  task: ExportableTaskInput,
  rawFormat: string,
  branding: CompanyBrandingConfig
): ExportedFileResult {
  const fmt = String(rawFormat || 'pdf').trim().toLowerCase();
  const format: ExportFormat =
    fmt === 'xlsx' || fmt === 'excel' ? 'xlsx' :
    fmt === 'docx' || fmt === 'word' ? 'docx' :
    fmt === 'pptx' || fmt === 'ppt' || fmt === 'powerpoint' ? 'pptx' :
    fmt === 'csv' ? 'csv' :
    fmt === 'json' ? 'json' :
    fmt === 'txt' || fmt === 'text' ? 'txt' : 'pdf';

  const contentSha256 = `sha256:${createHash('sha256').update(String(task.output || ''), 'utf8').digest('hex')}`;
  const slug = sanitizeFileSlug(task.title || task.id);

  let buffer: Buffer;
  let mimeType: string;
  let fileName: string;

  if (format === 'pdf') {
    buffer = buildPdfBuffer(task, branding, contentSha256);
    mimeType = 'application/pdf';
    fileName = `${slug}.pdf`;
  } else if (format === 'docx') {
    buffer = buildDocxBuffer(task, branding, contentSha256);
    mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    fileName = `${slug}.docx`;
  } else if (format === 'xlsx') {
    buffer = buildXlsxBuffer(task, branding, contentSha256);
    mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    fileName = `${slug}.xlsx`;
  } else if (format === 'pptx') {
    buffer = buildPptxBuffer(task, branding, contentSha256);
    mimeType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    fileName = `${slug}.pptx`;
  } else if (format === 'csv') {
    buffer = buildCsvBuffer(task, branding);
    mimeType = 'text/csv; charset=utf-8';
    fileName = `${slug}.csv`;
  } else if (format === 'json') {
    buffer = buildJsonBuffer(task, branding, contentSha256);
    mimeType = 'application/json; charset=utf-8';
    fileName = `${slug}.json`;
  } else {
    buffer = buildTxtBuffer(task, branding, contentSha256);
    mimeType = 'text/plain; charset=utf-8';
    fileName = `${slug}.txt`;
  }

  const fileSha256 = `sha256:${createHash('sha256').update(buffer).digest('hex')}`;
  return {
    format,
    fileName,
    mimeType,
    buffer,
    sha256: fileSha256,
    sizeBytes: buffer.length
  };
}

export interface WorkbookSheetSpec {
  name: string;
  headers: string[];
  rows: Array<Array<string | number | boolean | null | undefined>>;
  columnWidths?: number[];
  /** Optional formula summary row placed directly below the data rows */
  summaryFormulaRow?: Array<{ type: 'text' | 'formula'; value: string }>;
}

/**
 * Pure-Node multi-sheet corporate XLSX writer with real numeric cells (`t="n"`),
 * live Excel formulas (`<f>...</f>`), autoFilter, frozen header pane, readable
 * column widths, landscape print setup, and UTF-8 Portuguese diacritics preserved.
 */
export function buildStructuredWorkbookXlsx(sheets: WorkbookSheetSpec[]): Buffer {
  const shared: string[] = [];
  const sharedIdx = new Map<string, number>();
  const addStr = (val: string): number => {
    const clean = String(val ?? '');
    if (sharedIdx.has(clean)) return sharedIdx.get(clean)!;
    const idx = shared.length;
    shared.push(clean);
    sharedIdx.set(clean, idx);
    return idx;
  };
  const colLetter = (n: number): string => {
    let s = '';
    let x = n + 1;
    while (x > 0) {
      const m = (x - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      x = Math.floor((x - 1) / 26);
    }
    return s;
  };

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="3">' +
    '<font><sz val="10"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' +
    '</fonts>' +
    '<fills count="4">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="2"><border/><border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="4">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1"/>' +
    '<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1"/>' +
    '<xf numFmtId="4" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1"/>' +
    '</cellXfs>' +
    '</styleSheet>';

  const entries: Array<{ name: string; data: Buffer | string }> = [];
  const wbSheetsXml: string[] = [];
  const wbRelsXml: string[] = [];
  const contentTypeOverrides: string[] = [];

  sheets.forEach((sh, si) => {
    const sheetNum = si + 1;
    const safeName = sh.name.replace(/[:\\/?*\[\]]/g, '').slice(0, 31) || `Folha${sheetNum}`;
    const lastCol = colLetter(Math.max(0, sh.headers.length - 1));
    const colCount = Math.max(1, sh.headers.length);

    const colsXml = Array.from({ length: colCount }, (_, ci) => {
      const explicitW = sh.columnWidths?.[ci];
      let w = explicitW ?? Math.max(14, String(sh.headers[ci] || '').length + 6);
      if (!explicitW) {
        for (let r = 0; r < Math.min(sh.rows.length, 40); r++) {
          const len = String(sh.rows[r]?.[ci] ?? '').length;
          if (len + 4 > w) w = Math.min(54, len + 4);
        }
      }
      return `<col min="${ci + 1}" max="${ci + 1}" width="${w}" customWidth="1"/>`;
    }).join('');

    const rowsXml: string[] = [];
    const headerCells = sh.headers.map((h, ci) => `<c r="${colLetter(ci)}1" t="s" s="1"><v>${addStr(h)}</v></c>`).join('');
    rowsXml.push(`<row r="1" ht="22" customHeight="1">${headerCells}</row>`);

    sh.rows.forEach((row, ri) => {
      const rNum = ri + 2;
      const cells = sh.headers.map((_h, ci) => {
        const ref = `${colLetter(ci)}${rNum}`;
        const v = row[ci];
        if (typeof v === 'number' && Number.isFinite(v)) {
          return `<c r="${ref}" t="n" s="3"><v>${v}</v></c>`;
        }
        if (typeof v === 'boolean') {
          return `<c r="${ref}" t="s" s="0"><v>${addStr(v ? 'SIM' : 'NÃO')}</v></c>`;
        }
        return `<c r="${ref}" t="s" s="0"><v>${addStr(v === null || v === undefined ? '' : String(v))}</v></c>`;
      }).join('');
      rowsXml.push(`<row r="${rNum}">${cells}</row>`);
    });

    const dataEndRow = sh.rows.length + 1;
    if (sh.summaryFormulaRow && sh.summaryFormulaRow.length > 0) {
      const sumRowNum = dataEndRow + 1;
      const sCells = sh.summaryFormulaRow.map((spec, ci) => {
        const ref = `${colLetter(ci)}${sumRowNum}`;
        if (spec.type === 'formula') {
          return `<c r="${ref}" s="2"><f>${escapeXml(spec.value)}</f></c>`;
        }
        return `<c r="${ref}" t="s" s="2"><v>${addStr(spec.value)}</v></c>`;
      }).join('');
      rowsXml.push(`<row r="${sumRowNum}" ht="20" customHeight="1">${sCells}</row>`);
    }

    const sheetXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      `<cols>${colsXml}</cols>` +
      `<sheetData>${rowsXml.join('')}</sheetData>` +
      `<autoFilter ref="A1:${lastCol}${Math.max(1, dataEndRow)}"/>` +
      '<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>' +
      '</worksheet>';

    entries.push({ name: `xl/worksheets/sheet${sheetNum}.xml`, data: sheetXml });
    wbSheetsXml.push(`<sheet name="${escapeXml(safeName)}" sheetId="${sheetNum}" r:id="rId${sheetNum}"/>`);
    wbRelsXml.push(`<Relationship Id="rId${sheetNum}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${sheetNum}.xml"/>`);
    contentTypeOverrides.push(`<Override PartName="/xl/worksheets/sheet${sheetNum}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
  });

  const sharedStringsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${shared.length}" uniqueCount="${shared.length}">` +
    shared.map(s => `<si><t xml:space="preserve">${escapeXml(s)}</t></si>`).join('') +
    '</sst>';

  const stylesRelId = sheets.length + 1;
  const sstRelId = sheets.length + 2;

  entries.push(
    {
      name: '[Content_Types].xml',
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
        contentTypeOverrides.join('') +
        '</Types>'
    },
    {
      name: '_rels/.rels',
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>'
    },
    {
      name: 'xl/workbook.xml',
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        `<sheets>${wbSheetsXml.join('')}</sheets></workbook>`
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        wbRelsXml.join('') +
        `<Relationship Id="rId${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        `<Relationship Id="rId${sstRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>` +
        '</Relationships>'
    },
    { name: 'xl/styles.xml', data: stylesXml },
    { name: 'xl/sharedStrings.xml', data: sharedStringsXml }
  );

  return buildZipArchive(entries);
}
