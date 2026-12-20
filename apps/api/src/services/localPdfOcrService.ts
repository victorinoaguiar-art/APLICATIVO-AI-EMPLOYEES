/**
 * Zero-dependency Local PDF text stream extractor + Local Offline OCR engine.
 * - PDF text extraction: decodes FlateDecode & raw BT..ET content streams (Tj, TJ, ', "), WinAnsi octal escapes & UTF-16BE hex strings.
 * - Local OCR: tries `tesseract` if installed on PATH, otherwise falls back cleanly to Windows native WinRT OCR (`pt-PT`).
 */

import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { deflateSync, inflateSync } from 'node:zlib';

const execFileAsync = promisify(execFile);

const WIN_ANSI_EXT: Record<number, string> = {
  0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡',
  0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž', 0x91: '‘',
  0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜',
  0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ'
};

function decodeWinAnsiBytes(bytes: number[]): string {
  let out = '';
  for (const b of bytes) {
    if (b >= 0x80 && b <= 0x9f && WIN_ANSI_EXT[b]) {
      out += WIN_ANSI_EXT[b];
    } else {
      out += String.fromCharCode(b);
    }
  }
  return out;
}

function decodePdfLiteralString(raw: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\' && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next >= '0' && next <= '7') {
        let oct = next;
        let step = 1;
        while (step < 3 && i + 1 + step < raw.length && raw[i + 1 + step] >= '0' && raw[i + 1 + step] <= '7') {
          oct += raw[i + 1 + step];
          step++;
        }
        bytes.push(parseInt(oct, 8) & 0xff);
        i += step;
      } else if (next === 'n') {
        bytes.push(10); i++;
      } else if (next === 'r') {
        bytes.push(13); i++;
      } else if (next === 't') {
        bytes.push(9); i++;
      } else if (next === 'b') {
        bytes.push(8); i++;
      } else if (next === 'f') {
        bytes.push(12); i++;
      } else if (next === '\r' || next === '\n') {
        i++;
        if (next === '\r' && raw[i + 1] === '\n') i++;
      } else {
        bytes.push(next.charCodeAt(0) & 0xff);
        i++;
      }
    } else {
      bytes.push(ch.charCodeAt(0) & 0xff);
    }
  }
  return decodeWinAnsiBytes(bytes);
}

function decodePdfHexString(hexRaw: string): string {
  const clean = hexRaw.replace(/[^0-9a-fA-F]/g, '');
  if (!clean) return '';
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  const buf = Buffer.from(padded, 'hex');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < buf.length; i += 2) {
      out += String.fromCharCode((buf[i] << 8) | buf[i + 1]);
    }
    return out;
  }
  return decodeWinAnsiBytes(Array.from(buf));
}

function extractTextFromPdfContentStream(content: string): string {
  const chunks: string[] = [];
  const btRegex = /BT\b([\s\S]*?)ET\b/g;
  let bm: RegExpExecArray | null;
  while ((bm = btRegex.exec(content)) !== null) {
    const block = bm[1];
    // Extract literal strings (...) and hex strings <...> in order inside text block
    const lineParts: string[] = [];
    let i = 0;
    while (i < block.length) {
      const ch = block[i];
      if (ch === '(') {
        let depth = 1;
        let str = '';
        i++;
        while (i < block.length && depth > 0) {
          const c = block[i];
          if (c === '\\' && i + 1 < block.length) {
            str += c + block[i + 1];
            i += 2;
            continue;
          }
          if (c === '(') depth++;
          else if (c === ')') {
            depth--;
            if (depth === 0) { i++; break; }
          }
          str += c;
          i++;
        }
        lineParts.push(decodePdfLiteralString(str));
      } else if (ch === '<' && block[i + 1] !== '<') {
        const end = block.indexOf('>', i + 1);
        if (end < 0) break;
        lineParts.push(decodePdfHexString(block.slice(i + 1, end)));
        i = end + 1;
      } else {
        i++;
      }
    }
    const joined = lineParts.join(' ').replace(/\s+/g, ' ').trim();
    if (joined) chunks.push(joined);
  }
  return chunks.join('\n');
}

function parsePdfStreams(buffer: Buffer): Array<{ dict: string; rawData: Buffer }> {
  const out: Array<{ dict: string; rawData: Buffer }> = [];
  const streamToken = Buffer.from('stream', 'ascii');
  const endToken = Buffer.from('endstream', 'ascii');
  let pos = 0;

  while (pos < buffer.length && out.length < 400) {
    const sIdx = buffer.indexOf(streamToken, pos);
    if (sIdx < 0) break;
    // Skip matches that are part of "endstream"
    if (sIdx >= 3 && buffer.subarray(sIdx - 3, sIdx).toString('ascii') === 'end') {
      pos = sIdx + 6;
      continue;
    }
    const dictStart = Math.max(0, sIdx - 600);
    const dictSlice = buffer.subarray(dictStart, sIdx).toString('latin1');
    const lastDictOpen = dictSlice.lastIndexOf('<<');
    const dict = lastDictOpen >= 0 ? dictSlice.slice(lastDictOpen) : dictSlice;

    let dataStart = sIdx + 6;
    if (buffer[dataStart] === 0x0d && buffer[dataStart + 1] === 0x0a) dataStart += 2;
    else if (buffer[dataStart] === 0x0a || buffer[dataStart] === 0x0d) dataStart += 1;

    const eIdx = buffer.indexOf(endToken, dataStart);
    if (eIdx < 0) break;
    let dataEnd = eIdx;
    while (dataEnd > dataStart && (buffer[dataEnd - 1] === 0x0a || buffer[dataEnd - 1] === 0x0d)) {
      dataEnd--;
    }

    out.push({ dict, rawData: buffer.subarray(dataStart, dataEnd) });
    pos = eIdx + 9;
  }

  return out;
}

export function extractLocalPdfText(buffer: Buffer): {
  text: string;
  pageCount: number;
  hasEmbeddedImages: boolean;
  isLikelyScanned: boolean;
} {
  const rawAscii = buffer.toString('latin1');
  const pageMatches = rawAscii.match(/\/Type\s*\/Page\b(?!s)/g);
  const pageCount = Math.max(1, pageMatches ? pageMatches.length : 1);
  const hasEmbeddedImages = /\/Subtype\s*\/Image\b/.test(rawAscii);

  const streams = parsePdfStreams(buffer);
  const textParts: string[] = [];
  let totalChars = 0;

  for (const st of streams) {
    if (/\/Subtype\s*\/Image\b/.test(st.dict) || /\/DCTDecode\b/.test(st.dict)) {
      continue;
    }
    let decoded = st.rawData;
    if (/\/FlateDecode\b/.test(st.dict)) {
      try {
        decoded = inflateSync(st.rawData, { maxOutputLength: 4 * 1024 * 1024 });
      } catch {
        continue;
      }
    }
    const str = decoded.toString('latin1');
    if (str.includes('BT') && str.includes('ET')) {
      const extracted = extractTextFromPdfContentStream(str);
      if (extracted) {
        textParts.push(extracted);
        totalChars += extracted.length;
        if (totalChars > 24_000) break;
      }
    }
  }

  const text = textParts.join('\n').trim();
  const compactLen = text.replace(/\s+/g, '').length;
  return {
    text,
    pageCount,
    hasEmbeddedImages,
    isLikelyScanned: compactLen < 40 && hasEmbeddedImages
  };
}

// CRC32 helper for raw RGB/Gray -> PNG conversion
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const t = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([t, data, crc]);
}

function encodeRawPixelsToPng(width: number, height: number, pixels: Buffer, channels: 1 | 3): Buffer {
  const stride = width * channels;
  const raw = Buffer.alloc(height * (1 + stride));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + stride)] = 0;
    pixels.copy(raw, y * (1 + stride) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = channels === 3 ? 2 : 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

export function extractEmbeddedPdfImages(buffer: Buffer, maxImages = 3): Array<{ ext: 'jpg' | 'png'; buffer: Buffer }> {
  const streams = parsePdfStreams(buffer);
  const images: Array<{ ext: 'jpg' | 'png'; buffer: Buffer }> = [];

  for (const st of streams) {
    if (images.length >= maxImages) break;
    if (!/\/Subtype\s*\/Image\b/.test(st.dict)) continue;

    if (/\/DCTDecode\b/.test(st.dict) && st.rawData.length > 200) {
      images.push({ ext: 'jpg', buffer: Buffer.from(st.rawData) });
      continue;
    }

    const wMatch = st.dict.match(/\/Width\s+(\d+)/);
    const hMatch = st.dict.match(/\/Height\s+(\d+)/);
    const width = wMatch ? Number(wMatch[1]) : 0;
    const height = hMatch ? Number(hMatch[1]) : 0;
    if (width < 40 || height < 20 || width > 4000 || height > 4000) continue;

    const isRgb = /\/DeviceRGB\b/.test(st.dict);
    const isGray = /\/DeviceGray\b/.test(st.dict);
    if (!isRgb && !isGray) continue;

    let pixels = st.rawData;
    if (/\/FlateDecode\b/.test(st.dict)) {
      try {
        pixels = inflateSync(st.rawData, { maxOutputLength: 16 * 1024 * 1024 });
      } catch {
        continue;
      }
    }
    const channels: 1 | 3 = isRgb ? 3 : 1;
    if (pixels.length < width * height * channels) continue;
    images.push({ ext: 'png', buffer: encodeRawPixelsToPng(width, height, pixels.subarray(0, width * height * channels), channels) });
  }

  return images;
}

export async function runLocalImageOcr(
  imageBuffer: Buffer,
  ext: 'png' | 'jpg' | 'webp'
): Promise<{ text: string; engine: string }> {
  const tmpFile = path.join(os.tmpdir(), `aie_ocr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`);
  try {
    await fs.writeFile(tmpFile, imageBuffer);

    // Strategy 1: Tesseract CLI (if installed)
    try {
      const { stdout } = await execFileAsync('tesseract', [tmpFile, 'stdout', '-l', 'por+eng'], {
        timeout: 15_000,
        maxBuffer: 2 * 1024 * 1024
      });
      const txt = String(stdout || '').trim();
      if (txt) return { text: txt, engine: 'TESSERACT_OCR' };
    } catch {
      // Tesseract not installed — fall through to Windows WinRT OCR
    }

    // Strategy 2: Windows native WinRT OCR (pt-PT)
    if (process.platform === 'win32') {
      const escapedPath = tmpFile.replace(/'/g, "''");
      const psScript = `
        $ErrorActionPreference = 'Stop'
        Add-Type -AssemblyName System.Runtime.WindowsRuntime
        [void][Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
        [void][Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
        [void][Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType=WindowsRuntime]
        [void][Windows.Globalization.Language, Windows.Globalization, ContentType=WindowsRuntime]
        $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
        Function Await($WinRtTask, $ResultType) {
          $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
          $netTask = $asTask.Invoke($null, @($WinRtTask))
          $netTask.Wait(-1) | Out-Null
          $netTask.Result
        }
        $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync('${escapedPath}')) ([Windows.Storage.StorageFile])
        $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
        $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
        $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
        $lang = [Windows.Globalization.Language]::new('pt-PT')
        $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
        if (-not $engine) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
        if ($engine) {
          $res = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
          [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
          Write-Output $res.Text
        }
      `.trim();

      try {
        const { stdout } = await execFileAsync(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-Command', psScript],
          { timeout: 20_000, maxBuffer: 2 * 1024 * 1024 }
        );
        const txt = String(stdout || '').trim();
        if (txt) return { text: txt, engine: 'WINDOWS_WINRT_OCR_PT' };
      } catch {
        // gracefully return NONE
      }
    }

    return { text: '', engine: 'NONE' };
  } finally {
    await fs.unlink(tmpFile).catch(() => undefined);
  }
}

export async function runLocalPdfOrImageExtraction(
  buffer: Buffer,
  kind: 'PDF' | 'IMAGE',
  ext: string
): Promise<{ text: string; method: 'PDF_TEXT_STREAM' | 'LOCAL_OCR' | 'NONE'; engine?: string; pageCount?: number }> {
  if (kind === 'IMAGE') {
    const safeExt: 'png' | 'jpg' | 'webp' = ext === 'jpg' || ext === 'jpeg' ? 'jpg' : ext === 'webp' ? 'webp' : 'png';
    const ocr = await runLocalImageOcr(buffer, safeExt);
    if (ocr.text) {
      return { text: ocr.text, method: 'LOCAL_OCR', engine: ocr.engine };
    }
    return { text: '', method: 'NONE', engine: ocr.engine };
  }

  const pdfText = extractLocalPdfText(buffer);
  if (pdfText.text.replace(/\s+/g, '').length >= 40) {
    return { text: pdfText.text, method: 'PDF_TEXT_STREAM', pageCount: pdfText.pageCount };
  }

  // Likely scanned PDF -> extract embedded images and run local OCR
  if (pdfText.hasEmbeddedImages) {
    const imgs = extractEmbeddedPdfImages(buffer, 3);
    const ocrParts: string[] = [];
    let engine = 'NONE';
    for (const img of imgs) {
      const r = await runLocalImageOcr(img.buffer, img.ext);
      if (r.text) {
        ocrParts.push(r.text);
        engine = r.engine;
      }
    }
    const merged = ocrParts.join('\n\n').trim();
    if (merged) {
      return { text: merged, method: 'LOCAL_OCR', engine, pageCount: pdfText.pageCount };
    }
  }

  return { text: pdfText.text, method: pdfText.text ? 'PDF_TEXT_STREAM' : 'NONE', pageCount: pdfText.pageCount };
}
