import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { parseXlsOle2Buffer } from './xlsBiffParser.js';
import { extractLocalPdfText, runLocalPdfOrImageExtraction } from './localPdfOcrService.js';

export type DocumentKind = 'PDF' | 'EXCEL' | 'WORD' | 'CSV' | 'TEXT' | 'IMAGE' | 'LEGACY_XLS';

export interface ParsedDocumentResult {
  kind: DocumentKind;
  name: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  extractedText: string;
  summary: string;
  sheetCount?: number;
  rowCount?: number;
  numericTotals?: Record<string, number>;
  supportsInlineGemini: boolean;
  base64Data?: string;
}

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_ZIP_ENTRIES = 200;
const MAX_ZIP_UNCOMPRESSED = 20 * 1024 * 1024; // 20 MB guard against zip bombs
const MAX_SHEET_ROWS = 200;
const MAX_EXTRACTED_CHARS = 20_000;

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&');
}

function sanitizeFileName(raw: string): string {
  const base = raw.replace(/\\/g, '/').split('/').pop() || 'documento';
  return base.replace(/[\r\n\0<>:"|?*]/g, '_').trim().slice(0, 140) || 'documento';
}

function getExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
}

function detectMimeType(name: string, provided?: string): string {
  const ext = getExtension(name);
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (ext === 'xls') return 'application/vnd.ms-excel';
  if (ext === 'docx') return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (ext === 'csv') return 'text/csv';
  if (ext === 'tsv') return 'text/tab-separated-values';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'json') return 'application/json';
  if (ext === 'xml') return 'application/xml';
  if (ext === 'md') return 'text/markdown';
  if (provided && provided.trim()) return provided.trim().toLowerCase();
  return 'text/plain';
}

/**
 * Safe OOXML/ZIP reader using End of Central Directory (0x06054b50) + Central Directory (0x02014b50).
 * Supports compression methods 0 (stored) and 8 (deflate), rejects path traversal, and guards against zip bombs.
 */
export function extractZipEntries(buffer: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  if (buffer.length < 22) {
    throw new Error('Ficheiro ZIP/OOXML inválido (tamanho insuficiente).');
  }

  // Locate EOCD signature backwards (max comment length = 65535)
  const minPos = Math.max(0, buffer.length - 65_557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minPos; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Assinatura ZIP (EOCD) não encontrada no ficheiro.');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new Error(`Ficheiro OOXML excede o limite de segurança (${MAX_ZIP_ENTRIES} entradas).`);
  }

  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      break;
    }
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    const rawName = buffer.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    cursor += 46 + nameLen + extraLen + commentLen;

    const normalizedName = rawName.replace(/\\/g, '/');
    if (normalizedName.includes('..') || normalizedName.startsWith('/')) {
      throw new Error(`Entrada ZIP insegura rejeitada: ${normalizedName}`);
    }
    if (normalizedName.endsWith('/')) continue;

    if (localHeaderOffset + 30 > buffer.length || buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      continue;
    }
    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) continue;

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_ZIP_UNCOMPRESSED) {
      throw new Error('Ficheiro OOXML excede o limite de descompressão de segurança (20 MB).');
    }

    const slice = buffer.subarray(dataStart, dataEnd);
    let content: Buffer;
    if (method === 0) {
      content = Buffer.from(slice);
    } else if (method === 8) {
      content = inflateRawSync(slice, { maxOutputLength: MAX_ZIP_UNCOMPRESSED });
    } else {
      continue;
    }

    entries.set(normalizedName, content);
  }

  return entries;
}

function parseLocaleNumber(raw: string): number | null {
  const s = String(raw || '').trim().replace(/\s/g, '');
  if (!s || !/^[-+]?\d[\d.,]*$/.test(s)) return null;
  // Handle European format (1.234,56) vs US format (1,234.56)
  let normalized = s;
  if (s.includes(',') && s.includes('.')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      normalized = s.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = s.replace(/,/g, '');
    }
  } else if (s.includes(',')) {
    const parts = s.split(',');
    normalized = parts[1] && parts[1].length <= 2 ? s.replace(',', '.') : s.replace(/,/g, '');
  }
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

function computeDeterministicTotals(rows: string[][]): Record<string, number> {
  if (rows.length < 2) return {};
  const headers = rows[0].map(h => String(h || '').trim());
  const totals: Record<string, number> = {};
  const sums = new Map<string, number>();
  const numericCounts = new Map<string, number>();

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < headers.length; c++) {
      const colName = headers[c] || `col_${c + 1}`;
      // Skip likely ID/year/date/NIF/code columns
      if (/^(id|n[ºo]|nif|data|date|ref|refer[eê]ncia|conta|c[oó]digo|code|ano|year|m[eê]s|month)$/i.test(colName)) {
        continue;
      }
      const val = parseLocaleNumber(row[c] ?? '');
      if (val !== null) {
        sums.set(colName, (sums.get(colName) || 0) + val);
        numericCounts.set(colName, (numericCounts.get(colName) || 0) + 1);
      }
    }
  }

  for (const [col, count] of numericCounts.entries()) {
    if (count >= 1) {
      totals[col] = Number((sums.get(col) || 0).toFixed(2));
    }
  }
  return totals;
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '').toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

function extractXmlTextRuns(xml: string): string {
  const parts: string[] = [];
  const regex = /<[^>]*:t(?:\s[^>]*)?>([\s\S]*?)<\/[^>]*:t>|<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    parts.push(decodeXmlEntities(match[1] ?? match[2] ?? ''));
  }
  return parts.join('');
}

function parseXlsxBuffer(buffer: Buffer): {
  extractedText: string;
  sheetCount: number;
  rowCount: number;
  numericTotals: Record<string, number>;
} {
  const entries = extractZipEntries(buffer);

  // 1. Parse sharedStrings.xml
  const sharedStrings: string[] = [];
  const ssBuf = entries.get('xl/sharedStrings.xml');
  if (ssBuf) {
    const ssXml = ssBuf.toString('utf8');
    const siMatches = ssXml.match(/<si(?:\s[^>]*)?>[\s\S]*?<\/si>/g) || [];
    for (const si of siMatches) {
      sharedStrings.push(extractXmlTextRuns(si));
    }
  }

  // 2. Parse sheet names from workbook.xml
  const sheetNames: string[] = [];
  const wbBuf = entries.get('xl/workbook.xml');
  if (wbBuf) {
    const wbXml = wbBuf.toString('utf8');
    const sRegex = /<sheet\s+[^>]*name="([^"]*)"[^>]*>/g;
    let m: RegExpExecArray | null;
    while ((m = sRegex.exec(wbXml)) !== null) {
      sheetNames.push(decodeXmlEntities(m[1]));
    }
  }

  // 3. Collect worksheets in order
  const sheetKeys = Array.from(entries.keys())
    .filter(k => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = Number(a.match(/sheet(\d+)/i)?.[1] || 0);
      const nb = Number(b.match(/sheet(\d+)/i)?.[1] || 0);
      return na - nb;
    });

  if (sheetKeys.length === 0) {
    throw new Error('Nenhuma folha encontrada no ficheiro Excel (.xlsx).');
  }

  const outSections: string[] = [];
  const allTotals: Record<string, number> = {};
  let totalRows = 0;

  for (let sIdx = 0; sIdx < sheetKeys.length; sIdx++) {
    const key = sheetKeys[sIdx];
    const sheetName = sheetNames[sIdx] || `Folha${sIdx + 1}`;
    const xml = entries.get(key)!.toString('utf8');
    const rowMatches = xml.match(/<row(?:\s[^>]*)?>[\s\S]*?<\/row>/g) || [];

    const rows: string[][] = [];
    for (let r = 0; r < Math.min(rowMatches.length, MAX_SHEET_ROWS); r++) {
      const rowXml = rowMatches[r];
      const cells: string[] = [];
      const cRegex = /<c\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      let cm: RegExpExecArray | null;
      while ((cm = cRegex.exec(rowXml)) !== null) {
        const attrs = cm[1] || '';
        const inner = cm[2] || '';
        const refMatch = attrs.match(/\br="([A-Z]+\d+)"/i);
        const typeMatch = attrs.match(/\bt="([^"]+)"/i);
        const cellType = typeMatch ? typeMatch[1] : '';
        const targetCol = refMatch ? colRefToIndex(refMatch[1]) : cells.length;

        let val = '';
        if (cellType === 'inlineStr') {
          val = extractXmlTextRuns(inner);
        } else {
          const vMatch = inner.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/);
          const rawV = vMatch ? decodeXmlEntities(vMatch[1].trim()) : '';
          if (cellType === 's') {
            const idx = Number(rawV);
            val = Number.isInteger(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : rawV;
          } else if (cellType === 'b') {
            val = rawV === '1' ? 'TRUE' : 'FALSE';
          } else {
            val = rawV;
          }
        }

        while (cells.length < targetCol) cells.push('');
        cells[targetCol] = val.replace(/\r?\n/g, ' ').trim();
      }
      if (cells.some(c => c !== '')) {
        rows.push(cells);
      }
    }

    totalRows += rows.length;
    const sheetTotals = computeDeterministicTotals(rows);
    const totalKeys = Object.keys(sheetTotals);
    for (const tk of totalKeys) {
      allTotals[sheetKeys.length > 1 ? `${sheetName}.${tk}` : tk] = sheetTotals[tk];
    }

    const lines = [
      `### Folha: ${sheetName} (${rows.length} linhas)`,
      ...rows.map(row => row.join(' | ')),
      ...(rowMatches.length > MAX_SHEET_ROWS ? [`...(truncado após ${MAX_SHEET_ROWS} linhas)`] : [])
    ];
    if (totalKeys.length > 0) {
      lines.push(
        `TOTAIS DETERMINÍSTICOS (${sheetName}): ${totalKeys.map(k => `${k}=${sheetTotals[k].toLocaleString('pt-AO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`).join(' ; ')}`
      );
    }
    outSections.push(lines.join('\n'));
  }

  let extractedText = outSections.join('\n\n');
  if (extractedText.length > MAX_EXTRACTED_CHARS) {
    extractedText = `${extractedText.slice(0, MAX_EXTRACTED_CHARS)}\n...(truncado)`;
  }

  return {
    extractedText,
    sheetCount: sheetKeys.length,
    rowCount: totalRows,
    numericTotals: allTotals
  };
}

function parseDocxBuffer(buffer: Buffer): { extractedText: string; rowCount: number } {
  const entries = extractZipEntries(buffer);
  const docBuf = entries.get('word/document.xml');
  if (!docBuf) {
    throw new Error('Conteúdo word/document.xml não encontrado no ficheiro Word (.docx).');
  }
  const xml = docBuf.toString('utf8');

  const lines: string[] = [];
  let rowCount = 0;

  // Tokenize top-level tables and paragraphs sequentially
  const blockRegex = /<w:tbl(?:\s[^>]*)?>[\s\S]*?<\/w:tbl>|<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;
  let bm: RegExpExecArray | null;
  while ((bm = blockRegex.exec(xml)) !== null) {
    const block = bm[0];
    if (block.startsWith('<w:tbl')) {
      const trs = block.match(/<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g) || [];
      for (const tr of trs) {
        const tcs = tr.match(/<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g) || [];
        const cells = tcs.map(tc => extractXmlTextRuns(tc).replace(/\s+/g, ' ').trim());
        if (cells.some(Boolean)) {
          lines.push(`| ${cells.join(' | ')} |`);
          rowCount++;
        }
      }
    } else {
      const text = extractXmlTextRuns(block).trim();
      if (text) {
        lines.push(text);
      }
    }
  }

  let extractedText = lines.join('\n');
  if (extractedText.length > MAX_EXTRACTED_CHARS) {
    extractedText = `${extractedText.slice(0, MAX_EXTRACTED_CHARS)}\n...(truncado)`;
  }

  return { extractedText, rowCount };
}

function parseCsvRows(text: string, delimiter: string): string[][] {
  return text
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
    .slice(0, MAX_SHEET_ROWS)
    .map(line => line.split(delimiter).map(c => c.trim().replace(/^"|"$/g, '')));
}

function hasMagic(buffer: Buffer, bytes: number[]): boolean {
  if (buffer.length < bytes.length) return false;
  return bytes.every((b, i) => buffer[i] === b);
}

export function parseUploadedDocument(input: {
  name: string;
  mimeType?: string;
  base64Data?: string;
  content?: string;
}): ParsedDocumentResult {
  const safeName = sanitizeFileName(input.name || 'documento');
  const ext = getExtension(safeName);
  const mimeType = detectMimeType(safeName, input.mimeType);

  let rawBuffer: Buffer;
  let cleanBase64 = '';
  if (typeof input.base64Data === 'string' && input.base64Data.trim()) {
    cleanBase64 = input.base64Data.trim().replace(/^data:[^;]+;base64,/i, '');
    rawBuffer = Buffer.from(cleanBase64, 'base64');
  } else if (typeof input.content === 'string') {
    rawBuffer = Buffer.from(input.content, 'utf8');
  } else {
    throw new Error('Conteúdo ou base64Data do documento é obrigatório.');
  }

  if (rawBuffer.length === 0) {
    throw new Error('O ficheiro carregado está vazio.');
  }
  if (rawBuffer.length > MAX_FILE_BYTES) {
    throw new Error('O ficheiro excede o limite máximo de 10 MB.');
  }

  const sizeBytes = rawBuffer.length;
  const sizeKb = Math.max(1, Math.round(sizeBytes / 1024));
  const sha256 = `sha256:${createHash('sha256').update(rawBuffer).digest('hex')}`;

  // 1. PDF
  if (ext === 'pdf' || mimeType === 'application/pdf') {
    if (!hasMagic(rawBuffer, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
      throw new Error('Ficheiro PDF inválido (assinatura %PDF- ausente).');
    }
    const localPdf = extractLocalPdfText(rawBuffer);
    const hasLocalText = localPdf.text.replace(/\s+/g, '').length >= 20;
    const clippedText = hasLocalText
      ? (localPdf.text.length > MAX_EXTRACTED_CHARS
          ? `${localPdf.text.slice(0, MAX_EXTRACTED_CHARS)}\n...(truncado)`
          : localPdf.text)
      : `[PDF binário "${safeName}" (${sizeKb} KB, ${sha256.slice(0, 18)}...) anexado nativamente via motor multimodal Gemini para leitura integral de tabelas, valores e texto.]`;
    return {
      kind: 'PDF',
      name: safeName,
      mimeType: 'application/pdf',
      sizeBytes,
      sha256,
      extractedText: clippedText,
      summary: hasLocalText
        ? `PDF (${localPdf.pageCount} págs · ${clippedText.length} chars · texto local)`
        : `PDF multimodal (${localPdf.pageCount} págs · ${sizeKb} KB${localPdf.isLikelyScanned ? ' · digitalizado' : ''})`,
      supportsInlineGemini: true,
      base64Data: cleanBase64 || rawBuffer.toString('base64')
    };
  }

  // 2. Images (PNG, JPEG, WEBP)
  if (['png', 'jpg', 'jpeg', 'webp'].includes(ext) || mimeType.startsWith('image/')) {
    const isPng = hasMagic(rawBuffer, [0x89, 0x50, 0x4e, 0x47]);
    const isJpg = hasMagic(rawBuffer, [0xff, 0xd8, 0xff]);
    const isWebp = hasMagic(rawBuffer, [0x52, 0x49, 0x46, 0x46]);
    if (!isPng && !isJpg && !isWebp) {
      throw new Error('Ficheiro de imagem inválido ou formato não suportado (use PNG, JPG ou WEBP).');
    }
    const finalMime = isPng ? 'image/png' : isJpg ? 'image/jpeg' : 'image/webp';
    return {
      kind: 'IMAGE',
      name: safeName,
      mimeType: finalMime,
      sizeBytes,
      sha256,
      extractedText: `[Imagem "${safeName}" (${finalMime}, ${sizeKb} KB, ${sha256.slice(0, 18)}...) anexada nativamente via motor multimodal Gemini para leitura visual e OCR.]`,
      summary: `Imagem OCR (${sizeKb} KB)`,
      supportsInlineGemini: true,
      base64Data: cleanBase64 || rawBuffer.toString('base64')
    };
  }

  // 3. Modern Excel (.xlsx)
  if (ext === 'xlsx' || mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
    const parsed = parseXlsxBuffer(rawBuffer);
    const totalCount = Object.keys(parsed.numericTotals).length;
    return {
      kind: 'EXCEL',
      name: safeName,
      mimeType,
      sizeBytes,
      sha256,
      extractedText: parsed.extractedText,
      summary: `${parsed.sheetCount} folha(s) · ${parsed.rowCount} linhas${totalCount > 0 ? ` · ${totalCount} totais` : ''}`,
      sheetCount: parsed.sheetCount,
      rowCount: parsed.rowCount,
      numericTotals: parsed.numericTotals,
      supportsInlineGemini: false
    };
  }

  // 4. Legacy Excel (.xls OLE2 / BIFF8 binary parser)
  if (ext === 'xls' || mimeType === 'application/vnd.ms-excel') {
    const isOle2 = hasMagic(rawBuffer, [0xd0, 0xcf, 0x11, 0xe0]);
    if (isOle2) {
      try {
        const parsedXls = parseXlsOle2Buffer(rawBuffer, MAX_SHEET_ROWS);
        if (parsedXls.sheets.length > 0) {
          const outSections: string[] = [];
          const allTotals: Record<string, number> = {};
          let totalRows = 0;
          for (const sh of parsedXls.sheets) {
            totalRows += sh.rows.length;
            const shTotals = computeDeterministicTotals(sh.rows);
            const tKeys = Object.keys(shTotals);
            for (const tk of tKeys) {
              allTotals[parsedXls.sheets.length > 1 ? `${sh.name}.${tk}` : tk] = shTotals[tk];
            }
            const lines = [
              `### Folha: ${sh.name} (${sh.rows.length} linhas)`,
              ...sh.rows.map(r => r.join(' | '))
            ];
            if (tKeys.length > 0) {
              lines.push(
                `TOTAIS DETERMINÍSTICOS (${sh.name}): ${tKeys.map(k => `${k}=${shTotals[k].toLocaleString('pt-AO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`).join(' ; ')}`
              );
            }
            outSections.push(lines.join('\n'));
          }
          let extractedText = outSections.join('\n\n');
          if (extractedText.length > MAX_EXTRACTED_CHARS) {
            extractedText = `${extractedText.slice(0, MAX_EXTRACTED_CHARS)}\n...(truncado)`;
          }
          const totalCount = Object.keys(allTotals).length;
          return {
            kind: 'EXCEL',
            name: safeName,
            mimeType,
            sizeBytes,
            sha256,
            extractedText,
            summary: `Excel (.xls) · ${parsedXls.sheets.length} folha(s) · ${totalRows} linhas${totalCount > 0 ? ` · ${totalCount} totais` : ''}`,
            sheetCount: parsedXls.sheets.length,
            rowCount: totalRows,
            numericTotals: allTotals,
            supportsInlineGemini: false
          };
        }
      } catch {
        // Falls back cleanly below if encrypted/corrupt
      }
    }
    const warning = isOle2
      ? 'Ficheiro Excel legado (.xls / OLE2) protegido ou sem folhas legíveis. Converta para .xlsx ou .csv se necessário.'
      : 'Ficheiro .xls inválido ou em formato não reconhecido. Guarde como .xlsx ou .csv.';
    return {
      kind: 'LEGACY_XLS',
      name: safeName,
      mimeType,
      sizeBytes,
      sha256,
      extractedText: `[AVISO] ${warning}`,
      summary: 'Excel legado (.xls) — converter p/ .xlsx',
      supportsInlineGemini: false
    };
  }

  // 5. Modern Word (.docx)
  if (ext === 'docx' || mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const parsed = parseDocxBuffer(rawBuffer);
    return {
      kind: 'WORD',
      name: safeName,
      mimeType,
      sizeBytes,
      sha256,
      extractedText: parsed.extractedText,
      summary: `Word (${parsed.extractedText.length} chars${parsed.rowCount > 0 ? ` · ${parsed.rowCount} linhas de tabela` : ''})`,
      rowCount: parsed.rowCount || undefined,
      supportsInlineGemini: false
    };
  }

  // 6. CSV / TSV
  if (ext === 'csv' || ext === 'tsv' || mimeType === 'text/csv' || mimeType === 'text/tab-separated-values') {
    const rawText = rawBuffer.toString('utf8').replace(/^\uFEFF/, '');
    const delimiter = ext === 'tsv' || mimeType === 'text/tab-separated-values'
      ? '\t'
      : (rawText.split(/\r?\n/)[0]?.includes(';') && !rawText.split(/\r?\n/)[0]?.includes(',') ? ';' : ',');
    const rows = parseCsvRows(rawText, delimiter);
    const numericTotals = computeDeterministicTotals(rows);
    const totalKeys = Object.keys(numericTotals);
    let extractedText = rawText.trim();
    if (totalKeys.length > 0) {
      extractedText += `\n\nTOTAIS DETERMINÍSTICOS: ${totalKeys.map(k => `${k}=${numericTotals[k].toLocaleString('pt-AO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`).join(' ; ')}`;
    }
    if (extractedText.length > MAX_EXTRACTED_CHARS) {
      extractedText = `${extractedText.slice(0, MAX_EXTRACTED_CHARS)}\n...(truncado)`;
    }
    return {
      kind: 'CSV',
      name: safeName,
      mimeType,
      sizeBytes,
      sha256,
      extractedText,
      summary: `CSV · ${rows.length} linhas${totalKeys.length > 0 ? ` · ${totalKeys.length} totais` : ''}`,
      sheetCount: 1,
      rowCount: rows.length,
      numericTotals,
      supportsInlineGemini: false
    };
  }

  // 7. Plain text / MD / JSON / XML / LOG
  let text = rawBuffer.toString('utf8').replace(/^\uFEFF/, '').trim();
  if (text.length > MAX_EXTRACTED_CHARS) {
    text = `${text.slice(0, MAX_EXTRACTED_CHARS)}\n...(truncado)`;
  }
  return {
    kind: 'TEXT',
    name: safeName,
    mimeType,
    sizeBytes,
    sha256,
    extractedText: text,
    summary: `Texto (${sizeKb} KB · ${text.length} chars)`,
    supportsInlineGemini: false
  };
}

/**
 * Async wrapper that runs local PDF text stream extraction AND falls back to local OCR
 * (Tesseract or Windows WinRT pt-PT OCR) for scanned PDFs (> 4 MB or offline) and images.
 */
export async function parseUploadedDocumentWithOcr(input: {
  name: string;
  mimeType?: string;
  base64Data?: string;
  content?: string;
}): Promise<ParsedDocumentResult> {
  const base = parseUploadedDocument(input);
  if (base.kind !== 'PDF' && base.kind !== 'IMAGE') {
    return base;
  }
  const hasRealPdfText =
    base.kind === 'PDF' &&
    !base.extractedText.startsWith('[PDF binário') &&
    base.extractedText.replace(/\s+/g, '').length >= 40;
  if (hasRealPdfText) {
    return base;
  }
  if (!input.base64Data) {
    return base;
  }
  try {
    const cleanB64 = input.base64Data.trim().replace(/^data:[^;]+;base64,/i, '');
    const rawBuffer = Buffer.from(cleanB64, 'base64');
    const ext = getExtension(base.name);
    const local = await runLocalPdfOrImageExtraction(rawBuffer, base.kind, ext);
    if (local.text && local.text.trim().length >= 3) {
      const clipped = local.text.length > MAX_EXTRACTED_CHARS
        ? `${local.text.slice(0, MAX_EXTRACTED_CHARS)}\n...(truncado)`
        : local.text;
      const engineTag = local.engine ? ` · ${local.engine}` : '';
      return {
        ...base,
        extractedText: clipped,
        summary: base.kind === 'PDF'
          ? `PDF (${local.pageCount || 1} págs · ${clipped.length} chars · ${local.method === 'LOCAL_OCR' ? 'OCR local' : 'texto local'}${engineTag})`
          : `Imagem · OCR local (${clipped.length} chars${engineTag})`
      };
    }
  } catch {
    // keep base multimodal metadata gracefully
  }
  return base;
}
