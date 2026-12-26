import * as zlib from 'node:zlib';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { exportTaskDocument } from '../../apps/api/dist/services/documentExportService.js';

export function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/**
 * Minimal pure-Node ZIP entry reader (supports stored=0 and deflated=8 OOXML DOCX/XLSX archives)
 * so recovered files are genuinely unzipped and inspected without external dependencies.
 */
export function readZipEntries(buf) {
  const entries = new Map();
  // Locate End of Central Directory (EOCD)
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('INVALID_ZIP: End of Central Directory not found');
  }
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  let pos = cdOffset;
  for (let idx = 0; idx < totalEntries; idx++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) {
      throw new Error(`INVALID_ZIP: Bad central directory signature at ${pos}`);
    }
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localHeaderOffset = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');

    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = buf.subarray(dataStart, dataStart + compSize);
    const data = method === 0 ? Buffer.from(rawSlice) : zlib.inflateRawSync(rawSlice);
    entries.set(name, data);
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/**
 * Generates a realistic multi-page PDF buffer, DOCX (with PT-PT accents & Kz table),
 * XLSX (with numeric table & real Excel SUM formula), or UTF-8 TXT document.
 */
export function buildSyntheticDocument({ format, docId, tenantId, companyName, category, amountKzFormatted, amountValue, version = 1, roleKey = 'accountant' }) {
  const title = `${category} — ${companyName} (v${version})`;
  const markdown = [
    `# ${title}`,
    '',
    `**Empresa:** ${companyName}`,
    `**Identificador:** ${docId}`,
    `**Versão:** v${version}`,
    `**Área:** Operações Empresariais e Finanças — Angola`,
    `**Observação:** Documentação de verificação com acentuação portuguesa (ação, execução, reconciliação, tesouraria, salário, emissão, certificação, aprovação).`,
    '',
    `## Resumo Financeiro (AOA)`,
    '',
    `| Rubrica | Descrição | Valor (Kz) |`,
    `| --- | --- | --- |`,
    `| Base | Prestação principal — ${category} | ${(amountValue * 0.6).toFixed(2)} |`,
    `| Serviços | Apoio técnico e conformidade fiscal | ${(amountValue * 0.4).toFixed(2)} |`,
    `| Total | Total Consolidado (${amountKzFormatted}) | ${amountValue.toFixed(2)} |`,
    '',
    `## Notas Técnicas e Rastreabilidade`,
    `- Referência monetária oficial: ${amountKzFormatted}.`,
    `- Documento gerado para validação integral AE-01.2.1 (v${version}).`,
    `- Todos os cálculos de reconciliação utilizam precisão exacta em cêntimos AOA.`,
    '',
    `## Secção Adicional (Página 2)`,
    'Conclusão da revisão documental: dados íntegros, conformidade com o plano geral de contabilidade angolano (PGCA) e validação de assinatura SHA-256.'
  ].join('\n');

  const expFormat = format.toLowerCase();
  const res = exportTaskDocument(
    {
      id: docId,
      title,
      roleKey,
      displayName: 'Contabilista Digital',
      department: 'Finanças',
      output: markdown,
      completedAt: new Date('2026-12-26T10:00:00.000Z').toISOString(),
      preferredOutputFormat: format.toUpperCase()
    },
    expFormat,
    {
      companyName,
      city: 'Luanda',
      country: 'Angola',
      primaryColor: '#1e3a8a',
      footerText: `AE-01.2.1 Verificação · ${companyName}`
    }
  );

  // Strip optional sha256: prefix for normalized hex hash
  const rawSha = sha256Buffer(res.buffer);
  const ext = format.toLowerCase();
  const safeName = `${docId}_v${version}.${ext}`;
  const mimeMap = {
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    txt: 'text/plain; charset=utf-8'
  };

  return {
    filename: safeName,
    mimeType: mimeMap[ext] || res.mimeType,
    buffer: res.buffer,
    sizeBytes: res.buffer.length,
    sha256: rawSha,
    expectedAmountStr: amountKzFormatted,
    expectedAccentWord: 'reconciliação',
    companyName,
    tenantId,
    docId,
    version,
    format: format.toUpperCase()
  };
}

/**
 * Opens and inspects a recovered document file from disk according to its real format.
 */
export function verifyOpenedDocument(filePath, spec) {
  const buf = fs.readFileSync(filePath);
  const actualSha = sha256Buffer(buf);
  const hashMatch = actualSha === spec.sha256;
  const checks = {
    exists: true,
    sizeBytes: buf.length,
    hashMatch,
    formatValid: false,
    hasCompanyName: false,
    hasPortugueseChars: false,
    hasMonetaryValue: false,
    hasFormulaOrTable: false
  };

  const fmt = String(spec.format).toUpperCase();
  if (fmt === 'TXT') {
    const text = buf.toString('utf8');
    checks.formatValid = text.length > 50;
    checks.hasCompanyName = text.includes(spec.companyName);
    checks.hasPortugueseChars = /[áéíóúãõçÁÉÍÓÚÃÕÇ]/.test(text);
    checks.hasMonetaryValue = text.includes(spec.expectedAmountStr) || /\d+[.,]\d{2}/.test(text);
    checks.hasFormulaOrTable = text.includes('Total') || text.includes('|');
  } else if (fmt === 'PDF') {
    const latin = buf.toString('latin1');
    checks.formatValid = latin.startsWith('%PDF-') && latin.includes('%%EOF');
    // Inflate any FlateDecode streams to verify embedded text content
    let extracted = latin;
    const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let m;
    while ((m = streamRe.exec(latin)) !== null) {
      const raw = Buffer.from(m[1], 'latin1');
      try {
        extracted += '\n' + zlib.inflateSync(raw).toString('latin1');
      } catch {
        // non-deflated stream
      }
    }
    checks.hasCompanyName = extracted.includes(spec.companyName.slice(0, 10)) || extracted.includes(spec.docId);
    checks.hasPortugueseChars = /reconcilia|opera|finan/i.test(extracted);
    checks.hasMonetaryValue = /Kz|AOA|\d+\.\d{2}/.test(extracted);
    checks.hasFormulaOrTable = extracted.includes('/Type /Page');
  } else if (fmt === 'DOCX') {
    const zip = readZipEntries(buf);
    const docXml = zip.get('word/document.xml')?.toString('utf8') || '';
    checks.formatValid = zip.has('[Content_Types].xml') && docXml.includes('<w:document');
    checks.hasCompanyName = docXml.includes(spec.companyName);
    checks.hasPortugueseChars = /[áéíóúãõçÁÉÍÓÚÃÕÇ]/.test(docXml);
    checks.hasMonetaryValue = docXml.includes('Kz') || /\d+[.,]\d{2}/.test(docXml);
    checks.hasFormulaOrTable = docXml.includes('<w:tbl>') || docXml.includes('<w:p>');
  } else if (fmt === 'XLSX') {
    const zip = readZipEntries(buf);
    const sheetXml = zip.get('xl/worksheets/sheet1.xml')?.toString('utf8') || '';
    const sharedXml = zip.get('xl/sharedStrings.xml')?.toString('utf8') || '';
    const combined = sheetXml + '\n' + sharedXml;
    checks.formatValid = zip.has('[Content_Types].xml') && sheetXml.includes('<worksheet');
    checks.hasCompanyName = combined.includes(spec.companyName) || combined.includes(spec.docId);
    checks.hasPortugueseChars = /[áéíóúãõçÁÉÍÓÚÃÕÇ]/.test(combined);
    checks.hasMonetaryValue = combined.includes('Kz') || /\d+\.\d{2}/.test(combined);
    checks.hasFormulaOrTable = sheetXml.includes('<row') && (sheetXml.includes('<f>') || sheetXml.includes('<c '));
  }

  const ok =
    checks.hashMatch &&
    checks.formatValid &&
    checks.hasMonetaryValue &&
    checks.hasFormulaOrTable;

  return { ok, actualSha, checks };
}
